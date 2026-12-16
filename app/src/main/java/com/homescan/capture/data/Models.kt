package com.homescan.capture.data

import kotlinx.serialization.Serializable

@Serializable
enum class RoomStatus { PENDING, CAPTURED, NEEDS_RESCAN }

@Serializable
enum class UploadState { NOT_STARTED, QUEUED, UPLOADING, UPLOADED, FAILED }

/**
 * How a room's video was obtained.
 * LIVE_AR: recorded in-app with ARCore; comes with per-frame camera poses (poses.jsonl) and metric scale.
 * IMPORTED_VIDEO: an existing video picked from the gallery; no poses, so the backend must solve
 * camera positions from the images alone (slower, less reliable, no real-world scale).
 */
@Serializable
enum class CaptureSource { LIVE_AR, IMPORTED_VIDEO }

/** On-device quality check computed right after a room is captured. */
@Serializable
data class QualityReport(
    /** 0..100. */
    val score: Int,
    val passed: Boolean,
    val durationSec: Float,
    val frameCount: Int,
    /** Share of frames where ARCore was tracking. Null for imported videos. */
    val trackingRatio: Float?,
    /** Share of sampled frames that were sharp (not motion-blurred). */
    val sharpRatio: Float,
    /** Share of the 360° turn around the room that was seen (0..1). Null for imported videos. */
    val coverage: Float?,
    /** Share of frames where the agent moved or turned too fast. Null for imported videos. */
    val fastMotionRatio: Float?,
    /** Share of frames that were too dark. */
    val lowLightRatio: Float,
    /** Human-readable problems, shown to the agent. */
    val issues: List<String>,
)

@Serializable
data class RoomScan(
    val id: String,
    val name: String,
    val status: RoomStatus = RoomStatus.PENDING,
    val quality: QualityReport? = null,
    val source: CaptureSource? = null,
    val capturedAt: Long? = null,
    /** How many times this room has been captured (rescans increase it). */
    val attempts: Int = 0,
)

/** Resumable upload progress for one file. */
@Serializable
data class FileUploadProgress(
    /** Path relative to the job's scan directory, e.g. "<roomId>/capture.mp4". */
    val relativePath: String,
    val sizeBytes: Long,
    val uploadId: String? = null,
    val nextChunk: Int = 0,
    val done: Boolean = false,
)

@Serializable
data class ScanJob(
    val id: String,
    val title: String,
    val address: String,
    val createdAt: Long,
    val rooms: List<RoomScan> = emptyList(),
    val uploadState: UploadState = UploadState.NOT_STARTED,
    val uploadError: String? = null,
    val uploads: List<FileUploadProgress> = emptyList(),
    /** Job id assigned by the backend once the scan is registered. */
    val remoteJobId: String? = null,
) {
    val capturedRooms: Int get() = rooms.count { it.status == RoomStatus.CAPTURED }

    val readyToUpload: Boolean
        get() = rooms.isNotEmpty() && rooms.all { it.status == RoomStatus.CAPTURED }

    val uploadedBytes: Long
        get() = uploads.sumOf { p ->
            if (p.done) p.sizeBytes else minOf(p.sizeBytes, p.nextChunk.toLong() * CHUNK_SIZE_BYTES)
        }

    val totalUploadBytes: Long get() = uploads.sumOf { it.sizeBytes }

    companion object {
        const val CHUNK_SIZE_BYTES: Long = 8L * 1024 * 1024
    }
}
