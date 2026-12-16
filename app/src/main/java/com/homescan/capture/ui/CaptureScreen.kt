package com.homescan.capture.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.opengl.GLSurfaceView
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.homescan.capture.ar.CaptureController
import com.homescan.capture.ar.CapturePhase
import com.homescan.capture.ar.CaptureUiState
import com.homescan.capture.ar.GuidanceLevel
import com.homescan.capture.data.CaptureSource
import com.homescan.capture.data.JobRepository
import com.homescan.capture.data.QualityReport
import com.homescan.capture.data.RoomStatus
import com.homescan.capture.ui.theme.StatusColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

@Composable
fun CaptureScreen(
    jobId: String,
    roomId: String,
    repository: JobRepository,
    onDone: () -> Unit,
) {
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val room = remember(jobId, roomId) { repository.get(jobId)?.rooms?.firstOrNull { it.id == roomId } }
    if (room == null) {
        LaunchedEffect(Unit) { onDone() }
        return
    }

    val controller = remember(jobId, roomId) {
        CaptureController(activity, repository.roomDir(jobId, roomId), jobId, roomId, room.name)
    }
    val state by controller.state.collectAsState()
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf(false) }

    // Forward lifecycle events to ARCore and the GL view.
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, controller) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> controller.onResume()
                Lifecycle.Event.ON_PAUSE -> controller.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) controller.onPause()
            controller.onDestroy()
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) controller.onPermissionGranted()
    }
    LaunchedEffect(state.phase) {
        if (state.phase == CapturePhase.NEEDS_PERMISSION) permissionLauncher.launch(Manifest.permission.CAMERA)
    }

    BackHandler(enabled = state.phase == CapturePhase.RECORDING) { controller.stopRecording() }

    fun keep(report: QualityReport) {
        if (saving) return
        saving = true
        scope.launch {
            val kept = withContext(Dispatchers.IO) { controller.keepResult() }
            if (kept == null) {
                saving = false
                Toast.makeText(context, "Nothing to save.", Toast.LENGTH_SHORT).show()
                return@launch
            }
            repository.updateRoom(jobId, roomId) {
                it.copy(
                    status = if (report.passed) RoomStatus.CAPTURED else RoomStatus.NEEDS_RESCAN,
                    quality = report,
                    source = CaptureSource.LIVE_AR,
                    capturedAt = System.currentTimeMillis(),
                    attempts = it.attempts + 1,
                )
            }
            onDone()
        }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                GLSurfaceView(ctx).also {
                    it.keepScreenOn = true
                    controller.attach(it)
                }
            },
        )

        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(16.dp)) {
            TopRow(roomName = room.name, state = state, onClose = {
                if (state.phase == CapturePhase.RECORDING) controller.stopRecording() else onDone()
            })
            Spacer(Modifier.height(12.dp))
            if (state.phase in setOf(CapturePhase.READY, CapturePhase.RECORDING, CapturePhase.STARTING)) {
                GuidanceBanner(state)
            }
            Spacer(Modifier.weight(1f))
            when (state.phase) {
                CapturePhase.READY, CapturePhase.RECORDING -> RecordControls(state, controller)
                CapturePhase.FINISHING -> CenterMessage("Checking scan quality…", busy = true)
                CapturePhase.REVIEW -> state.report?.let { report ->
                    ReviewCard(
                        report = report,
                        saving = saving,
                        onKeep = { keep(report) },
                        onRetry = controller::discardResult,
                    )
                }
                CapturePhase.NEEDS_PERMISSION -> PermissionCard(onRequest = {
                    permissionLauncher.launch(Manifest.permission.CAMERA)
                })
                CapturePhase.ERROR -> ErrorCard(state.error ?: "Something went wrong.", onBack = onDone)
                CapturePhase.STARTING -> CenterMessage("Starting camera…", busy = true)
            }
        }
    }
}

@Composable
private fun TopRow(roomName: String, state: CaptureUiState, onClose: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(
            onClick = onClose,
            modifier = Modifier.background(Color.Black.copy(alpha = 0.5f), CircleShape),
        ) {
            Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
        }
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f)) {
            Text(roomName, color = Color.White, style = MaterialTheme.typography.titleLarge)
            if (state.phase == CapturePhase.RECORDING) {
                Text("● REC ${formatTime(state.elapsedSec)}", color = Color(0xFFFF5252), fontWeight = FontWeight.Bold)
                Text(
                    "Green = covered, yellow = keep scanning · about ${state.paintedAreaM2.roundToInt()} m²",
                    color = Color.White,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
        }
        if (state.phase == CapturePhase.RECORDING) CoverageRing(state.coveredSectors)
    }
}

@Composable
private fun GuidanceBanner(state: CaptureUiState) {
    val color = when (state.guidance.level) {
        GuidanceLevel.OK -> StatusColors.good
        GuidanceLevel.WARNING -> StatusColors.warning
        GuidanceLevel.ERROR -> StatusColors.bad
    }
    Text(
        state.guidance.message,
        color = Color.White,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier
            .fillMaxWidth()
            .background(color.copy(alpha = 0.85f), RoundedCornerShape(12.dp))
            .padding(horizontal = 16.dp, vertical = 12.dp),
    )
}

/** 12 segments, one per 30° heading; filled when that direction has been covered. */
@Composable
private fun CoverageRing(sectors: List<Boolean>) {
    val covered = sectors.count { it }
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(64.dp)) {
        Canvas(Modifier.size(64.dp)) {
            val n = if (sectors.isEmpty()) 12 else sectors.size
            val sweep = 360f / n
            val stroke = 8.dp.toPx()
            for (i in 0 until n) {
                drawArc(
                    color = if (sectors.getOrElse(i) { false }) StatusColors.good else Color.White.copy(alpha = 0.35f),
                    startAngle = -90f + i * sweep + 2f,
                    sweepAngle = sweep - 4f,
                    useCenter = false,
                    topLeft = Offset(stroke / 2, stroke / 2),
                    size = Size(size.width - stroke, size.height - stroke),
                    style = Stroke(width = stroke),
                )
            }
        }
        val pct = if (sectors.isEmpty()) 0 else (covered * 100f / sectors.size).roundToInt()
        Text("$pct%", color = Color.White, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
private fun RecordControls(state: CaptureUiState, controller: CaptureController) {
    val recording = state.phase == CapturePhase.RECORDING
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            if (recording) "Sweep slowly until walls and floor turn green, then tap to stop" else "Hold the phone upright at chest height",
            color = Color.White,
            style = MaterialTheme.typography.bodyMedium,
        )
        Spacer(Modifier.height(12.dp))
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(84.dp)
                .border(4.dp, Color.White, CircleShape)
                .padding(8.dp)
                .background(Color(0xFFE53935), if (recording) RoundedCornerShape(12.dp) else CircleShape)
                .clickable { if (recording) controller.stopRecording() else controller.startRecording() },
        ) {}
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun ReviewCard(report: QualityReport, saving: Boolean, onKeep: () -> Unit, onRetry: () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val color = if (report.passed) StatusColors.good else StatusColors.warning
            Text("Quality ${report.score}/100", style = MaterialTheme.typography.headlineSmall, color = color)
            Text(
                if (report.passed) "Good scan. Save it, then open \"View 3D preview\" on the room to look around it."
                else "This scan may produce a poor 3D model. Scanning again is recommended.",
                style = MaterialTheme.typography.bodyMedium,
            )
            report.issues.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
            Text(
                "${formatTime(report.durationSec)} · coverage ${((report.coverage ?: 0f) * 100).roundToInt()}% · " +
                    "sharp frames ${(report.sharpRatio * 100).roundToInt()}%",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(4.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(onClick = onRetry, enabled = !saving, modifier = Modifier.weight(1f)) { Text("Scan again") }
                Button(onClick = onKeep, enabled = !saving, modifier = Modifier.weight(1f)) {
                    Text(if (report.passed) "Save" else "Save anyway")
                }
            }
        }
    }
}

@Composable
private fun PermissionCard(onRequest: () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Camera access needed", style = MaterialTheme.typography.titleMedium)
            Text("HomeScan uses the camera to record the room for the 3D tour.")
            Button(onClick = onRequest) { Text("Allow camera") }
        }
    }
}

@Composable
private fun ErrorCard(message: String, onBack: () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Live scan unavailable", style = MaterialTheme.typography.titleMedium)
            Text(message)
            Button(onClick = onBack) { Text("Back to rooms") }
        }
    }
}

@Composable
private fun CenterMessage(text: String, busy: Boolean) {
    Column(Modifier.fillMaxWidth().padding(bottom = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        if (busy) CircularProgressIndicator(color = Color.White)
        Spacer(Modifier.height(12.dp))
        Text(text, color = Color.White)
    }
}

private fun formatTime(sec: Float): String {
    val s = sec.toInt()
    return "%d:%02d".format(s / 60, s % 60)
}

private fun Context.findActivity(): Activity {
    var ctx = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    error("CaptureScreen must be hosted in an Activity")
}
