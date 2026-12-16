package com.homescan.capture.importer

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.homescan.capture.data.CaptureMeta
import com.homescan.capture.data.QualityReport
import com.homescan.capture.quality.ImageMetrics
import com.homescan.capture.quality.ImportedVideoStats
import com.homescan.capture.quality.QualityScorer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import kotlin.coroutines.coroutineContext

/**
 * Imports an existing house video picked from the gallery: copies it into the room's folder,
 * samples frames to check sharpness and brightness, and writes `meta.json`.
 *
 * Imported videos carry no ARCore poses, so the backend solves camera positions from images
 * alone; the resulting model has no real-world scale.
 */
object VideoImporter {

    /** Frames sampled evenly across the video for the quality check. */
    private const val SAMPLE_COUNT = 30

    sealed interface Progress {
        data class Copying(val fraction: Float) : Progress
        data class Analysing(val fraction: Float) : Progress
    }

    suspend fun import(
        context: Context,
        uri: Uri,
        roomDir: File,
        jobId: String,
        roomId: String,
        roomName: String,
        onProgress: (Progress) -> Unit,
    ): QualityReport = withContext(Dispatchers.IO) {
        roomDir.deleteRecursively()
        if (!roomDir.mkdirs() && !roomDir.isDirectory) throw IOException("Cannot create $roomDir")

        val ext = when (context.contentResolver.getType(uri)) {
            "video/quicktime" -> "mov"
            "video/3gpp" -> "3gp"
            "video/webm" -> "webm"
            "video/x-matroska" -> "mkv"
            else -> "mp4"
        }
        val dest = File(roomDir, "capture.$ext")
        copyWithProgress(context, uri, dest) { onProgress(Progress.Copying(it)) }

        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(dest.absolutePath)
            val durationMs = retriever.extractLong(MediaMetadataRetriever.METADATA_KEY_DURATION)
            val width = retriever.extractLong(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt()
            val height = retriever.extractLong(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt()
            val rotation = retriever.extractLong(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt()
            val frameCount = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                retriever.extractLong(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT).toInt()
            } else 0
            val durationSec = durationMs / 1000f
            val fps = if (frameCount > 0 && durationSec > 0f) frameCount / durationSec else null
            if (durationMs <= 0) throw IOException("This file is not a playable video.")

            var sampled = 0
            var sharp = 0
            var dark = 0
            for (i in 0 until SAMPLE_COUNT) {
                coroutineContext.ensureActive()
                val timeUs = (durationMs * 1000L * (2 * i + 1)) / (2 * SAMPLE_COUNT)
                val frame = grabFrame(retriever, timeUs) ?: continue
                val metrics = ImageMetrics.fromBitmap(frame)
                frame.recycle()
                sampled++
                if (metrics.isSharp) sharp++
                if (metrics.isDark) dark++
                onProgress(Progress.Analysing((i + 1f) / SAMPLE_COUNT))
            }

            val report = QualityScorer.scoreImported(
                ImportedVideoStats(
                    durationSec = durationSec,
                    width = width,
                    height = height,
                    frameCountEstimate = frameCount,
                    sampledFrames = sampled,
                    sharpSamples = sharp,
                    darkSamples = dark,
                )
            )

            CaptureMeta.write(
                roomDir,
                CaptureMeta(
                    source = CaptureMeta.SOURCE_IMPORTED,
                    jobId = jobId,
                    roomId = roomId,
                    roomName = roomName,
                    videoFile = dest.name,
                    durationSec = durationSec,
                    videoWidth = width,
                    videoHeight = height,
                    rotationDeg = rotation,
                    fps = fps,
                    metricScale = false,
                    qualityScore = report.score,
                )
            )
            report
        } catch (e: Exception) {
            roomDir.deleteRecursively()
            throw e
        } finally {
            retriever.release()
        }
    }

    private fun grabFrame(retriever: MediaMetadataRetriever, timeUs: Long): Bitmap? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, 480, 480)
        } else {
            retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
        }

    private fun MediaMetadataRetriever.extractLong(key: Int): Long =
        extractMetadata(key)?.toLongOrNull() ?: 0L

    private suspend fun copyWithProgress(context: Context, uri: Uri, dest: File, onProgress: (Float) -> Unit) {
        val resolver = context.contentResolver
        val total = resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else -1L
        } ?: -1L
        val input = resolver.openInputStream(uri) ?: throw IOException("Cannot open the selected video.")
        input.use { inp ->
            dest.outputStream().use { out ->
                val buf = ByteArray(1 shl 16)
                var copied = 0L
                var lastReported = 0L
                while (true) {
                    coroutineContext.ensureActive()
                    val n = inp.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    copied += n
                    if (total > 0 && copied - lastReported > total / 100) {
                        lastReported = copied
                        onProgress((copied.toFloat() / total).coerceAtMost(1f))
                    }
                }
            }
        }
        onProgress(1f)
    }
}
