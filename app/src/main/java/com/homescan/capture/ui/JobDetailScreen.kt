package com.homescan.capture.ui

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material.icons.filled.ViewInAr
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.homescan.capture.ar.CaptureController
import com.homescan.capture.data.CaptureSource
import com.homescan.capture.data.JobRepository
import com.homescan.capture.data.RoomScan
import com.homescan.capture.data.RoomStatus
import com.homescan.capture.data.ScanJob
import com.homescan.capture.data.SettingsStore
import com.homescan.capture.data.UploadState
import com.homescan.capture.importer.VideoImporter
import com.homescan.capture.ui.theme.StatusColors
import com.homescan.capture.upload.UploadScheduler
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val ROOM_PRESETS = listOf(
    "Living room", "Bedroom", "Kitchen", "Bathroom", "Dining", "Lounge", "Hallway", "Balcony", "Roof", "Garage",
)

private data class ImportState(val roomId: String, val label: String, val fraction: Float)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobDetailScreen(
    jobId: String,
    repository: JobRepository,
    settings: SettingsStore,
    onBack: () -> Unit,
    onCaptureRoom: (String) -> Unit,
    onViewModel: (String) -> Unit,
) {
    val job by remember(jobId) { repository.job(jobId) }.collectAsState(initial = repository.get(jobId))
    val currentSettings by settings.settings.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var showAddRoom by rememberSaveable { mutableStateOf(false) }
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    var pendingImportRoomId by rememberSaveable { mutableStateOf<String?>(null) }
    var importState by remember { mutableStateOf<ImportState?>(null) }

    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val roomId = pendingImportRoomId
        pendingImportRoomId = null
        val current = repository.get(jobId)
        val room = current?.rooms?.firstOrNull { it.id == roomId }
        if (uri == null || room == null) return@rememberLauncherForActivityResult
        scope.launch {
            importState = ImportState(room.id, "Copying video…", 0f)
            try {
                val report = VideoImporter.import(
                    context = context,
                    uri = uri,
                    roomDir = repository.roomDir(jobId, room.id),
                    jobId = jobId,
                    roomId = room.id,
                    roomName = room.name,
                ) { p ->
                    importState = when (p) {
                        is VideoImporter.Progress.Copying -> ImportState(room.id, "Copying video…", p.fraction)
                        is VideoImporter.Progress.Analysing -> ImportState(room.id, "Checking quality…", p.fraction)
                    }
                }
                repository.updateRoom(jobId, room.id) {
                    it.copy(
                        status = if (report.passed) RoomStatus.CAPTURED else RoomStatus.NEEDS_RESCAN,
                        quality = report,
                        source = CaptureSource.IMPORTED_VIDEO,
                        capturedAt = System.currentTimeMillis(),
                        attempts = it.attempts + 1,
                    )
                }
            } catch (e: CancellationException) {
                // Screen closed mid-import: the importer already removed the partial files.
                withContext(NonCancellable) {
                    repository.updateRoom(jobId, room.id) {
                        it.copy(status = RoomStatus.PENDING, quality = null, source = null)
                    }
                }
                throw e
            } catch (e: Exception) {
                repository.updateRoom(jobId, room.id) {
                    it.copy(status = RoomStatus.PENDING, quality = null, source = null)
                }
                Toast.makeText(context, "Import failed: ${e.message}", Toast.LENGTH_LONG).show()
            } finally {
                importState = null
            }
        }
    }

    val j = job
    if (j == null) {
        // Job was deleted (or never existed): leave the screen.
        LaunchedEffect(jobId) { onBack() }
        return
    }
    val locked = j.uploadState in setOf(UploadState.QUEUED, UploadState.UPLOADING, UploadState.UPLOADED)
    val busy = importState != null

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(j.title) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { confirmDelete = true }, enabled = !busy) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete job")
                    }
                },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Column {
                    if (j.address.isNotBlank()) Text(j.address, style = MaterialTheme.typography.bodyLarge)
                    Text(
                        "Add every room, then scan each one live, or import an existing video of it.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            items(j.rooms, key = { it.id }) { room ->
                RoomCard(
                    room = room,
                    locked = locked || busy,
                    importState = importState?.takeIf { it.roomId == room.id },
                    has3dPreview = remember(room.id, room.capturedAt) {
                        File(repository.roomDir(jobId, room.id), CaptureController.COVERAGE_FILE).exists()
                    },
                    onView3d = { onViewModel(room.id) },
                    onScan = { onCaptureRoom(room.id) },
                    onImport = {
                        pendingImportRoomId = room.id
                        pickVideo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                    },
                    onAccept = {
                        scope.launch { repository.updateRoom(jobId, room.id) { it.copy(status = RoomStatus.CAPTURED) } }
                    },
                    onRemove = { scope.launch { repository.removeRoom(jobId, room.id) } },
                )
            }
            if (!locked) {
                item {
                    OutlinedButton(onClick = { showAddRoom = true }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Add room")
                    }
                }
            }
            item {
                UploadSection(
                    job = j,
                    enabled = !busy,
                    allowMobileData = currentSettings.allowMobileData,
                    onUpload = {
                        scope.launch {
                            repository.updateJob(jobId) { it.copy(uploadState = UploadState.QUEUED, uploadError = null) }
                            UploadScheduler.enqueue(context, jobId, currentSettings.allowMobileData)
                        }
                    },
                    onCancel = {
                        scope.launch {
                            UploadScheduler.cancel(context, jobId)
                            repository.updateJob(jobId) { it.copy(uploadState = UploadState.NOT_STARTED) }
                        }
                    },
                )
            }
        }
    }

    if (showAddRoom) {
        AddRoomDialog(
            existing = j.rooms.map { it.name },
            onDismiss = { showAddRoom = false },
            onAdd = { name ->
                showAddRoom = false
                scope.launch { repository.addRoom(jobId, name) }
            },
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete this job?") },
            text = { Text("All room videos for \"${j.title}\" will be deleted from this phone. This cannot be undone.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    scope.launch {
                        UploadScheduler.cancel(context, jobId)
                        repository.deleteJob(jobId)
                    }
                }) { Text("Delete", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RoomCard(
    room: RoomScan,
    locked: Boolean,
    importState: ImportState?,
    has3dPreview: Boolean,
    onView3d: () -> Unit,
    onScan: () -> Unit,
    onImport: () -> Unit,
    onAccept: () -> Unit,
    onRemove: () -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(room.name, style = MaterialTheme.typography.titleMedium)
                    StatusLine(room)
                }
                if (!locked) {
                    IconButton(onClick = onRemove) { Icon(Icons.Default.Delete, contentDescription = "Remove room") }
                }
            }

            room.quality?.issues?.forEach { issue ->
                Text("• $issue", style = MaterialTheme.typography.bodyMedium)
            }
            if (room.source == CaptureSource.IMPORTED_VIDEO) {
                Text(
                    "Imported video: no AR data, so processing is slower and the model has no measurements.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (has3dPreview && importState == null) {
                OutlinedButton(onClick = onView3d) {
                    Icon(Icons.Default.ViewInAr, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("View 3D preview")
                }
            }

            if (importState != null) {
                Text(importState.label, style = MaterialTheme.typography.labelLarge)
                LinearProgressIndicator(progress = { importState.fraction }, modifier = Modifier.fillMaxWidth())
            } else if (!locked) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val scanLabel = if (room.status == RoomStatus.PENDING) "Scan live" else "Rescan live"
                    Button(onClick = onScan) {
                        Icon(Icons.Default.ViewInAr, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(scanLabel)
                    }
                    FilledTonalButton(onClick = onImport) {
                        Icon(Icons.Default.VideoLibrary, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(if (room.status == RoomStatus.PENDING) "Import video" else "Replace with video")
                    }
                    if (room.status == RoomStatus.NEEDS_RESCAN) {
                        TextButton(onClick = onAccept) { Text("Use anyway") }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusLine(room: RoomScan) {
    val (text, color) = when (room.status) {
        RoomStatus.PENDING -> "Not scanned yet" to MaterialTheme.colorScheme.onSurfaceVariant
        RoomStatus.CAPTURED -> "Captured · quality ${room.quality?.score ?: "–"}/100" to StatusColors.good
        RoomStatus.NEEDS_RESCAN -> "Needs rescan · quality ${room.quality?.score ?: "–"}/100" to StatusColors.warning
    }
    Text(text, style = MaterialTheme.typography.labelLarge, color = color)
}

@Composable
private fun UploadSection(
    job: ScanJob,
    enabled: Boolean,
    allowMobileData: Boolean,
    onUpload: () -> Unit,
    onCancel: () -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Upload", style = MaterialTheme.typography.titleMedium)
            Text(uploadLabel(job), style = MaterialTheme.typography.bodyMedium, color = uploadColor(job))
            job.uploadError?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            val total = job.totalUploadBytes
            if (job.uploadState == UploadState.UPLOADING && total > 0) {
                LinearProgressIndicator(
                    progress = { (job.uploadedBytes.toFloat() / total).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("${formatBytes(job.uploadedBytes)} of ${formatBytes(total)}", style = MaterialTheme.typography.bodySmall)
            }
            when (job.uploadState) {
                UploadState.NOT_STARTED, UploadState.FAILED -> {
                    Button(onClick = onUpload, enabled = enabled && job.readyToUpload, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.CloudUpload, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(if (job.uploadState == UploadState.FAILED) "Retry upload" else "Upload scan")
                    }
                    if (!job.readyToUpload) {
                        Text(
                            "Capture every room (or tap \"Use anyway\") before uploading.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else if (!allowMobileData) {
                        Text(
                            "Uploads start when the phone is on Wi-Fi. You can change this in Settings.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                UploadState.QUEUED, UploadState.UPLOADING -> {
                    OutlinedButton(onClick = onCancel, modifier = Modifier.fillMaxWidth()) { Text("Pause upload") }
                }
                UploadState.UPLOADED -> Unit
            }
            Spacer(Modifier.height(4.dp))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AddRoomDialog(existing: List<String>, onDismiss: () -> Unit, onAdd: (String) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add room") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ROOM_PRESETS.forEach { preset ->
                        AssistChip(onClick = { name = uniqueName(preset, existing) }, label = { Text(preset) })
                    }
                }
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Room name") },
                    singleLine = true,
                )
            }
        },
        confirmButton = { TextButton(onClick = { onAdd(name) }, enabled = name.isNotBlank()) { Text("Add") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/** "Bedroom" → "Bedroom 2" when a Bedroom already exists. */
private fun uniqueName(base: String, existing: List<String>): String {
    if (base !in existing) return base
    var n = 2
    while ("$base $n" in existing) n++
    return "$base $n"
}

internal fun uploadLabel(job: ScanJob): String = when (job.uploadState) {
    UploadState.NOT_STARTED -> if (job.readyToUpload) "Ready to upload" else "Not uploaded"
    UploadState.QUEUED -> "Waiting for network"
    UploadState.UPLOADING -> "Uploading"
    UploadState.UPLOADED -> "Uploaded · 3D model processing on server"
    UploadState.FAILED -> "Upload failed"
}

@Composable
private fun uploadColor(job: ScanJob): Color = when (job.uploadState) {
    UploadState.UPLOADED -> StatusColors.good
    UploadState.FAILED -> MaterialTheme.colorScheme.error
    else -> MaterialTheme.colorScheme.onSurfaceVariant
}

internal fun formatBytes(bytes: Long): String = when {
    bytes >= 1L shl 30 -> "%.1f GB".format(bytes / (1L shl 30).toDouble())
    bytes >= 1L shl 20 -> "%.0f MB".format(bytes / (1L shl 20).toDouble())
    else -> "%.0f KB".format(bytes / 1024.0)
}
