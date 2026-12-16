package com.homescan.capture.ar

import com.google.ar.core.Frame
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.NotYetAvailableException
import com.homescan.capture.quality.FrameMetrics
import com.homescan.capture.quality.ImageMetrics
import com.homescan.capture.quality.LiveCaptureStats
import com.homescan.capture.quality.QualityThresholds
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan2
import kotlin.math.sqrt

enum class GuidanceLevel { OK, WARNING, ERROR }

data class Guidance(val message: String, val level: GuidanceLevel)

/**
 * Watches every ARCore frame, produces live guidance for the agent, and (while recording)
 * accumulates the counters used for the room's quality score. GL thread only.
 */
class CaptureAnalyzer {

    // Accumulated while recording.
    private var frameCount = 0
    private var trackingFrames = 0
    private var fastMotionFrames = 0
    private var sampledFrames = 0
    private var sharpSamples = 0
    private var darkSamples = 0
    private val sectors = BooleanArray(QualityThresholds.COVERAGE_SECTORS)
    private var firstTimestampNs = 0L
    private var lastTimestampNs = 0L

    // Live signals (also used before recording starts).
    private var prevPoseT: FloatArray? = null
    private var prevPoseQ: FloatArray? = null
    private var prevPoseTs = 0L
    private var linearSpeedEma = 0.0
    private var angularSpeedEma = 0.0
    private var lastMetrics: FrameMetrics? = null
    private var lastFeatureCount = Int.MAX_VALUE
    private var frameIndex = 0L
    private var lastTracking = TrackingState.PAUSED
    private var lastFailure = TrackingFailureReason.NONE

    private val t = FloatArray(3)
    private val q = FloatArray(4)
    private val z = FloatArray(3)

    /** True when the latest frame is good enough to count as captured (tracking, steady, sharp, lit). */
    var frameIsGood: Boolean = false
        private set

    val coveredSectors: List<Boolean> get() = sectors.toList()

    val elapsedSec: Float
        get() = if (firstTimestampNs == 0L) 0f else (lastTimestampNs - firstTimestampNs) / 1e9f

    fun reset() {
        frameCount = 0; trackingFrames = 0; fastMotionFrames = 0
        sampledFrames = 0; sharpSamples = 0; darkSamples = 0
        sectors.fill(false)
        firstTimestampNs = 0L; lastTimestampNs = 0L
    }

    fun onFrame(frame: Frame, recording: Boolean) {
        frameIndex++
        val camera = frame.camera
        lastTracking = camera.trackingState
        lastFailure = camera.trackingFailureReason
        val tracking = lastTracking == TrackingState.TRACKING
        val ts = frame.timestamp

        // Motion speed from consecutive tracked poses.
        if (tracking) {
            val pose = camera.pose
            pose.getTranslation(t, 0)
            pose.getRotationQuaternion(q, 0)
            val pt = prevPoseT
            val pq = prevPoseQ
            if (pt != null && pq != null && ts > prevPoseTs) {
                val dt = (ts - prevPoseTs) / 1e9
                val dx = t[0] - pt[0]; val dy = t[1] - pt[1]; val dz = t[2] - pt[2]
                val lin = sqrt((dx * dx + dy * dy + dz * dz).toDouble()) / dt
                val dot = abs(q[0] * pq[0] + q[1] * pq[1] + q[2] * pq[2] + q[3] * pq[3]).coerceAtMost(1f)
                val ang = Math.toDegrees(2.0 * acos(dot.toDouble())) / dt
                linearSpeedEma = 0.8 * linearSpeedEma + 0.2 * lin
                angularSpeedEma = 0.8 * angularSpeedEma + 0.2 * ang
            }
            prevPoseT = t.copyOf()
            prevPoseQ = q.copyOf()
            prevPoseTs = ts
        } else {
            prevPoseT = null
            prevPoseQ = null
            linearSpeedEma = 0.0
            angularSpeedEma = 0.0
        }
        val tooFast = linearSpeedEma > QualityThresholds.MAX_LINEAR_SPEED ||
            angularSpeedEma > QualityThresholds.MAX_ANGULAR_SPEED

        // Feature points (blank-wall detection), every 5th frame.
        if (frameIndex % 5 == 0L) {
            frame.acquirePointCloud().use { cloud -> lastFeatureCount = cloud.points.remaining() / 4 }
        }

        // Sharpness and brightness from the CPU image, about 5 times a second.
        var sampledNow = false
        if (frameIndex % 6 == 0L) {
            try {
                frame.acquireCameraImage().use { image ->
                    val y = image.planes[0]
                    lastMetrics = ImageMetrics.fromYPlane(y.buffer, image.width, image.height, y.rowStride, y.pixelStride)
                    sampledNow = true
                }
            } catch (_: NotYetAvailableException) {
                // Image not ready for this frame; try again later.
            }
        }

        frameIsGood = tracking && !tooFast && lastMetrics?.isSharp != false && lastMetrics?.isDark != true

        if (!recording) return

        if (firstTimestampNs == 0L) firstTimestampNs = ts
        lastTimestampNs = ts
        frameCount++
        if (tracking) trackingFrames++
        if (tracking && tooFast) fastMotionFrames++
        if (sampledNow) {
            val m = lastMetrics!!
            sampledFrames++
            if (m.isSharp) sharpSamples++
            if (m.isDark) darkSamples++
        }

        // Coverage: which 30° headings around the room were seen while tracking, steady and sharp.
        if (tracking && !tooFast && lastMetrics?.isSharp != false) {
            camera.pose.getZAxis(z, 0)
            // The camera looks along -Z; heading is measured in the horizontal (XZ) plane.
            val heading = Math.toDegrees(atan2(-z[0].toDouble(), -z[2].toDouble()))
            val normalized = (heading + 360.0) % 360.0
            val sector = (normalized / (360.0 / QualityThresholds.COVERAGE_SECTORS)).toInt()
                .coerceIn(0, QualityThresholds.COVERAGE_SECTORS - 1)
            sectors[sector] = true
        }
    }

    fun guidance(recording: Boolean): Guidance {
        if (lastTracking != TrackingState.TRACKING) {
            val msg = when (lastFailure) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "Too dark to track. Turn on the lights."
                TrackingFailureReason.EXCESSIVE_MOTION -> "Moving too fast. Hold still for a moment."
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "Point at furniture, doors or edges, not a blank wall."
                TrackingFailureReason.CAMERA_UNAVAILABLE -> "Camera unavailable. Close other camera apps."
                else -> "Move the phone slowly from side to side to start tracking."
            }
            return Guidance(msg, GuidanceLevel.ERROR)
        }
        val m = lastMetrics
        if (m != null && m.isDark) return Guidance("Too dark. Turn on lights or open curtains.", GuidanceLevel.WARNING)
        if (linearSpeedEma > QualityThresholds.MAX_LINEAR_SPEED) return Guidance("Walk slower.", GuidanceLevel.WARNING)
        if (angularSpeedEma > QualityThresholds.MAX_ANGULAR_SPEED) return Guidance("Turn slower.", GuidanceLevel.WARNING)
        if (m != null && !m.isSharp) return Guidance("Image is blurry. Hold the phone steady.", GuidanceLevel.WARNING)
        if (lastFeatureCount < QualityThresholds.MIN_FEATURE_POINTS) {
            return Guidance("Blank area. Include furniture, corners or doors in view.", GuidanceLevel.WARNING)
        }
        if (!recording) return Guidance("Tracking OK. Tap record and walk the room slowly.", GuidanceLevel.OK)
        val covered = sectors.count { it }
        return if (covered < QualityThresholds.COVERAGE_SECTORS * 3 / 4) {
            Guidance("Good. Point at areas that are not green yet.", GuidanceLevel.OK)
        } else {
            Guidance("Great coverage. Fill any gaps that are not green, then stop.", GuidanceLevel.OK)
        }
    }

    fun snapshot(): LiveCaptureStats = LiveCaptureStats(
        durationSec = elapsedSec,
        frameCount = frameCount,
        trackingFrames = trackingFrames,
        fastMotionFrames = fastMotionFrames,
        sampledFrames = sampledFrames,
        sharpSamples = sharpSamples,
        darkSamples = darkSamples,
        coveredSectors = sectors.count { it },
    )
}
