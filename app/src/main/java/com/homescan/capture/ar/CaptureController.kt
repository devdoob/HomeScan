package com.homescan.capture.ar

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.net.Uri
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Build
import android.util.Log
import android.view.Surface
import androidx.core.content.ContextCompat
import com.google.ar.core.ArCoreApk
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.RecordingConfig
import com.google.ar.core.RecordingStatus
import com.google.ar.core.Session
import com.google.ar.core.exceptions.CameraNotAvailableException
import com.google.ar.core.exceptions.SessionPausedException
import com.google.ar.core.exceptions.UnavailableApkTooOldException
import com.google.ar.core.exceptions.UnavailableArcoreNotInstalledException
import com.google.ar.core.exceptions.UnavailableDeviceNotCompatibleException
import com.google.ar.core.exceptions.UnavailableSdkTooOldException
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException
import com.homescan.capture.data.CameraIntrinsics
import com.homescan.capture.data.CaptureMeta
import com.homescan.capture.data.QualityReport
import com.homescan.capture.quality.QualityScorer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.io.File
import java.util.EnumSet
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

enum class CapturePhase { NEEDS_PERMISSION, STARTING, READY, RECORDING, FINISHING, REVIEW, ERROR }

data class CaptureUiState(
    val phase: CapturePhase = CapturePhase.STARTING,
    val guidance: Guidance = Guidance("Starting camera…", GuidanceLevel.WARNING),
    val elapsedSec: Float = 0f,
    val coveredSectors: List<Boolean> = emptyList(),
    /** Rough area of surfaces painted green so far, in square metres. */
    val paintedAreaM2: Float = 0f,
    val report: QualityReport? = null,
    val error: String? = null,
)

/**
 * Owns the ARCore session for one room capture: camera preview, MP4 recording through the ARCore
 * Recording API, the per-frame pose log and live guidance.
 *
 * Files are written to [workDir] while recording. [keepResult] moves them into [roomDir], replacing
 * any earlier capture, so a failed or abandoned rescan never destroys a good capture.
 */
class CaptureController(
    private val activity: Activity,
    private val roomDir: File,
    private val jobId: String,
    private val roomId: String,
    private val roomName: String,
) : GLSurfaceView.Renderer {

    private val workDir = File(roomDir.parentFile, "$roomId.recording")
    private val videoFile get() = File(workDir, VIDEO_FILE)
    private val posesFile get() = File(workDir, POSES_FILE)

    private val _state = MutableStateFlow(CaptureUiState())
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    private var session: Session? = null
    private var surfaceView: GLSurfaceView? = null
    private var installRequested = false
    private var resumed = false

    // GL-thread state.
    private val background = BackgroundRenderer()
    private val analyzer = CaptureAnalyzer()
    private val painter = CoveragePainter()
    @Volatile private var depthSupported = false
    @Volatile private var noticeUntilNs = 0L
    private var textureNameSet = false
    private var viewportWidth = 0
    private var viewportHeight = 0
    private var viewportChanged = false
    private var recording = false
    private var poseLogger: PoseLogger? = null
    private var intrinsics: CameraIntrinsics? = null
    private var frameCounter = 0L

    fun attach(view: GLSurfaceView) {
        surfaceView = view
        view.preserveEGLContextOnPause = true
        view.setEGLContextClientVersion(2)
        view.setEGLConfigChooser(8, 8, 8, 8, 16, 0)
        view.setRenderer(this)
        view.renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        view.setWillNotDraw(false)
    }

    // ---- Lifecycle (main thread) ----

    fun onResume() {
        resumed = true
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            _state.update { it.copy(phase = CapturePhase.NEEDS_PERMISSION) }
            return
        }
        if (session == null && !createSession()) return
        try {
            session?.resume()
        } catch (e: CameraNotAvailableException) {
            fail("Camera is not available. Close other camera apps and try again.")
            session = null
            return
        }
        surfaceView?.onResume()
        if (_state.value.phase == CapturePhase.STARTING || _state.value.phase == CapturePhase.NEEDS_PERMISSION) {
            _state.update { it.copy(phase = CapturePhase.READY) }
        }
    }

    fun onPause() {
        resumed = false
        val wasRecording = _state.value.phase == CapturePhase.RECORDING
        surfaceView?.onPause()
        if (wasRecording) {
            // GL thread is paused now; finish the abandoned recording here.
            stopRecordingInternal()
            discardWorkFiles()
            _state.update {
                it.copy(
                    phase = CapturePhase.READY,
                    elapsedSec = 0f,
                    guidance = notice("Recording stopped because the app was closed. Record this room again.", GuidanceLevel.ERROR),
                )
            }
        }
        session?.pause()
    }

    fun onDestroy() {
        if (_state.value.phase != CapturePhase.REVIEW) discardWorkFiles()
        session?.close()
        session = null
    }

    /** Call after the camera permission was granted. */
    fun onPermissionGranted() {
        _state.update { it.copy(phase = CapturePhase.STARTING) }
        if (resumed) onResume()
    }

    private fun createSession(): Boolean {
        try {
            when (ArCoreApk.getInstance().requestInstall(activity, !installRequested)) {
                ArCoreApk.InstallStatus.INSTALL_REQUESTED -> {
                    installRequested = true
                    return false // onResume runs again after the Play Store install.
                }
                ArCoreApk.InstallStatus.INSTALLED -> Unit
            }
            val s = Session(activity)
            chooseCameraConfig(s)
            val config = Config(s).apply {
                // Fixed focus keeps intrinsics stable across the recording (better for reconstruction).
                focusMode = Config.FocusMode.FIXED
                updateMode = Config.UpdateMode.BLOCKING
                lightEstimationMode = Config.LightEstimationMode.DISABLED
                // The green coverage overlay needs surface positions: depth when the phone
                // supports it, otherwise detected planes (walls, floor) and feature points.
                depthSupported = s.isDepthModeSupported(Config.DepthMode.AUTOMATIC)
                depthMode = if (depthSupported) Config.DepthMode.AUTOMATIC else Config.DepthMode.DISABLED
                planeFindingMode = if (depthSupported) Config.PlaneFindingMode.DISABLED
                else Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
            }
            s.configure(config)
            session = s
            return true
        } catch (e: UnavailableDeviceNotCompatibleException) {
            fail("This phone does not support ARCore. Use \"Import video\" for this room instead.")
        } catch (e: UnavailableUserDeclinedInstallationException) {
            fail("Google Play Services for AR is needed for live scanning.")
        } catch (e: UnavailableArcoreNotInstalledException) {
            fail("Please install Google Play Services for AR from the Play Store.")
        } catch (e: UnavailableApkTooOldException) {
            fail("Please update Google Play Services for AR.")
        } catch (e: UnavailableSdkTooOldException) {
            fail("This app needs an update to use ARCore on this phone.")
        } catch (e: Exception) {
            Log.e(TAG, "Session creation failed", e)
            fail("Could not start AR: ${e.message}")
        }
        return false
    }

    /** Prefer 30 fps on the back camera with the largest GPU texture (that is what gets recorded). */
    private fun chooseCameraConfig(s: Session) {
        val filter = CameraConfigFilter(s)
            .setFacingDirection(CameraConfig.FacingDirection.BACK)
            .setTargetFps(EnumSet.of(CameraConfig.TargetFps.TARGET_FPS_30))
        val best = s.getSupportedCameraConfigs(filter)
            .maxByOrNull { it.textureSize.width * it.textureSize.height }
        if (best != null) s.cameraConfig = best
    }

    // ---- Recording commands (main thread → GL thread) ----

    fun startRecording() {
        if (_state.value.phase != CapturePhase.READY) return
        // The job folder may not exist yet; usableSpace is 0 for a missing path.
        val jobDir = roomDir.parentFile
        jobDir?.mkdirs()
        val free = jobDir?.usableSpace ?: 0L
        if (free < MIN_FREE_BYTES) {
            _state.update { it.copy(guidance = notice("Not enough free storage on this phone to record.", GuidanceLevel.ERROR)) }
            return
        }
        discardWorkFiles()
        workDir.mkdirs()
        _state.update { it.copy(phase = CapturePhase.RECORDING, elapsedSec = 0f, report = null) }
        surfaceView?.queueEvent {
            val s = session ?: return@queueEvent
            try {
                val rc = RecordingConfig(s)
                    .setMp4DatasetUri(Uri.fromFile(videoFile))
                    .setAutoStopOnPause(true)
                s.startRecording(rc)
                analyzer.reset()
                painter.reset()
                poseLogger = PoseLogger(posesFile)
                intrinsics = null
                recording = true
            } catch (e: Exception) {
                Log.e(TAG, "startRecording failed", e)
                recording = false
                discardWorkFiles()
                _state.update {
                    it.copy(phase = CapturePhase.READY, guidance = notice("Could not start recording: ${e.message}", GuidanceLevel.ERROR))
                }
            }
        }
    }

    fun stopRecording() {
        if (_state.value.phase != CapturePhase.RECORDING) return
        _state.update { it.copy(phase = CapturePhase.FINISHING) }
        surfaceView?.queueEvent { finishRecordingOnGlThread() }
    }

    /** Keep the reviewed capture: move files into the room folder. Returns the report to save. */
    fun keepResult(): QualityReport? {
        val report = _state.value.report ?: return null
        roomDir.deleteRecursively()
        if (!workDir.renameTo(roomDir)) {
            roomDir.mkdirs()
            workDir.listFiles()?.forEach { it.copyTo(File(roomDir, it.name), overwrite = true) }
            workDir.deleteRecursively()
        }
        return report
    }

    /** Throw away the reviewed capture and go back to the live preview. */
    fun discardResult() {
        discardWorkFiles()
        _state.update {
            it.copy(phase = CapturePhase.READY, report = null, elapsedSec = 0f, coveredSectors = emptyList(), paintedAreaM2 = 0f)
        }
    }

    // ---- GL thread ----

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        background.createOnGlThread()
        painter.createOnGlThread()
        textureNameSet = false
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewportWidth = width
        viewportHeight = height
        viewportChanged = true
        painter.onSurfaceChanged(width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val s = session ?: return
        if (!textureNameSet) {
            s.setCameraTextureName(background.textureId)
            textureNameSet = true
        }
        if (viewportChanged) {
            s.setDisplayGeometry(displayRotation(), viewportWidth, viewportHeight)
            viewportChanged = false
        }

        val frame = try {
            s.update()
        } catch (_: SessionPausedException) {
            return
        } catch (e: CameraNotAvailableException) {
            fail("Camera became unavailable.")
            return
        }
        background.draw(frame)

        analyzer.onFrame(frame, recording)
        if (recording) {
            // Paint surfaces green only from good frames, so areas swept too fast stay unpainted.
            if (analyzer.frameIsGood) painter.update(frame, depthSupported, viewportWidth, viewportHeight)
            painter.draw(frame.camera, viewportWidth, viewportHeight)
            poseLogger?.log(frame)
            if (intrinsics == null && frame.camera.trackingState == com.google.ar.core.TrackingState.TRACKING) {
                intrinsics = frame.camera.textureIntrinsics.let { ci ->
                    val dims = ci.imageDimensions
                    val f = ci.focalLength
                    val c = ci.principalPoint
                    CameraIntrinsics(dims[0], dims[1], f[0], f[1], c[0], c[1])
                }
            }
            if (analyzer.elapsedSec >= MAX_RECORDING_SEC || s.recordingStatus == RecordingStatus.IO_ERROR) {
                finishRecordingOnGlThread()
                return
            }
        }

        // Publish UI state about 10 times a second.
        if (frameCounter++ % 3 == 0L) {
            val rec = recording
            _state.update {
                it.copy(
                    guidance = if (System.nanoTime() < noticeUntilNs) it.guidance else analyzer.guidance(rec),
                    elapsedSec = if (rec) analyzer.elapsedSec else it.elapsedSec,
                    coveredSectors = if (rec) analyzer.coveredSectors else it.coveredSectors,
                    paintedAreaM2 = if (rec) painter.paintedAreaM2 else it.paintedAreaM2,
                )
            }
        }
    }

    private fun finishRecordingOnGlThread() {
        if (!recording) return
        val ioError = session?.recordingStatus == RecordingStatus.IO_ERROR
        stopRecordingInternal()
        if (ioError || !videoFile.exists()) {
            discardWorkFiles()
            _state.update {
                it.copy(phase = CapturePhase.READY, guidance = notice("Recording failed (storage error). Try again.", GuidanceLevel.ERROR))
            }
            return
        }
        val report = QualityScorer.scoreLive(analyzer.snapshot())
        val coverageSaved = try {
            painter.writePly(File(workDir, COVERAGE_FILE))
            true
        } catch (e: Exception) {
            Log.w(TAG, "Saving coverage map failed", e)
            false
        }
        CaptureMeta.write(
            workDir,
            CaptureMeta(
                source = CaptureMeta.SOURCE_LIVE_AR,
                jobId = jobId,
                roomId = roomId,
                roomName = roomName,
                videoFile = VIDEO_FILE,
                posesFile = POSES_FILE,
                coverageFile = if (coverageSaved) COVERAGE_FILE else null,
                durationSec = report.durationSec,
                videoWidth = intrinsics?.imageWidth,
                videoHeight = intrinsics?.imageHeight,
                fps = 30f,
                intrinsics = intrinsics,
                metricScale = true,
                qualityScore = report.score,
            )
        )
        _state.update { it.copy(phase = CapturePhase.REVIEW, report = report, coveredSectors = analyzer.coveredSectors) }
    }

    /** Stops ARCore recording and closes the pose log. Safe to call from GL thread or after it paused. */
    private fun stopRecordingInternal() {
        recording = false
        try {
            session?.stopRecording()
        } catch (e: Exception) {
            Log.w(TAG, "stopRecording failed", e)
        }
        try {
            poseLogger?.close()
        } catch (e: Exception) {
            Log.w(TAG, "Closing pose log failed", e)
        }
        poseLogger = null
    }

    private fun discardWorkFiles() {
        workDir.deleteRecursively()
    }

    /** A message that stays on screen for a few seconds instead of being replaced by live guidance. */
    private fun notice(message: String, level: GuidanceLevel): Guidance {
        noticeUntilNs = System.nanoTime() + 6_000_000_000L
        return Guidance(message, level)
    }

    private fun fail(message: String) {
        _state.update { it.copy(phase = CapturePhase.ERROR, error = message) }
    }

    @Suppress("DEPRECATION")
    private fun displayRotation(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display?.rotation ?: Surface.ROTATION_0
        else activity.windowManager.defaultDisplay.rotation

    companion object {
        private const val TAG = "CaptureController"
        const val VIDEO_FILE = "capture.mp4"
        const val POSES_FILE = "poses.jsonl"
        const val COVERAGE_FILE = "coverage.ply"
        /** Hard cap per room so one recording cannot fill the phone. */
        const val MAX_RECORDING_SEC = 300f
        /** Refuse to start recording below this much free space. */
        const val MIN_FREE_BYTES = 500L * 1024 * 1024
    }
}
