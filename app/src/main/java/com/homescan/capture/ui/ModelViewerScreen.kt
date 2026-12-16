package com.homescan.capture.ui

import android.opengl.GLSurfaceView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.homescan.capture.ar.CaptureController
import com.homescan.capture.data.JobRepository
import com.homescan.capture.viewer.PointCloud
import com.homescan.capture.viewer.PointCloudRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/** Rough 3D preview of one scanned room, built on the phone: drag to rotate, pinch to zoom. */
@Composable
fun ModelViewerScreen(jobId: String, roomId: String, repository: JobRepository, onBack: () -> Unit) {
    val roomName = remember(jobId, roomId) {
        repository.get(jobId)?.rooms?.firstOrNull { it.id == roomId }?.name ?: "Room"
    }
    val renderer = remember { PointCloudRenderer() }
    var pointCount by remember { mutableStateOf<Int?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(jobId, roomId) {
        val file = File(repository.roomDir(jobId, roomId), CaptureController.COVERAGE_FILE)
        try {
            val cloud = withContext(Dispatchers.IO) { PointCloud.load(file) }
            renderer.setCloud(cloud)
            pointCount = cloud.count
            if (cloud.count == 0) error = "This scan has no 3D points. Scan the room again and wait for surfaces to turn green."
        } catch (e: Exception) {
            error = "Could not open the 3D preview: ${e.message}"
        }
    }

    Box(Modifier.fillMaxSize().background(Color(0xFF12141A))) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                GLSurfaceView(ctx).apply {
                    setEGLContextClientVersion(2)
                    setEGLConfigChooser(8, 8, 8, 8, 16, 0)
                    setRenderer(renderer)
                    renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
                }
            },
        )
        // Touch layer above the GL view.
        Box(
            Modifier.fillMaxSize().pointerInput(Unit) {
                detectTransformGestures { _, pan, zoom, _ -> renderer.onGesture(pan.x, pan.y, zoom) }
            }
        )
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack, modifier = Modifier.background(Color.Black.copy(alpha = 0.5f), CircleShape)) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Spacer(Modifier.size(12.dp))
                Column {
                    Text(roomName, color = Color.White, style = MaterialTheme.typography.titleLarge)
                    Text(
                        pointCount?.let { "3D preview · $it points" } ?: "Loading…",
                        color = Color.White.copy(alpha = 0.7f),
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            if (error != null) {
                Text(error!!, color = Color.White, modifier = Modifier.align(Alignment.CenterHorizontally))
                Spacer(Modifier.weight(1f))
            } else if (pointCount == null) {
                CircularProgressIndicator(color = Color.White, modifier = Modifier.align(Alignment.CenterHorizontally))
                Spacer(Modifier.weight(1f))
            }
            Text(
                "Drag to rotate · pinch to zoom in and out. Rough preview made on the phone.",
                color = Color.White.copy(alpha = 0.8f),
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
        }
    }
}
