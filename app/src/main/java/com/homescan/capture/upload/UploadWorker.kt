package com.homescan.capture.upload

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.homescan.capture.BuildConfig
import com.homescan.capture.HomeScanApp
import com.homescan.capture.data.CaptureMeta
import com.homescan.capture.data.CaptureSource
import com.homescan.capture.data.FileUploadProgress
import com.homescan.capture.data.JobRepository
import com.homescan.capture.data.ScanJob
import com.homescan.capture.data.UploadState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.util.concurrent.TimeUnit

object UploadScheduler {

    private fun workName(jobId: String) = "upload-$jobId"

    fun enqueue(context: Context, jobId: String, allowMobileData: Boolean) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(if (allowMobileData) NetworkType.CONNECTED else NetworkType.UNMETERED)
            .setRequiresStorageNotLow(false)
            .build()
        val request = OneTimeWorkRequestBuilder<UploadWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(workDataOf(UploadWorker.KEY_JOB_ID to jobId))
            .addTag("upload")
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(workName(jobId), ExistingWorkPolicy.REPLACE, request)
    }

    fun cancel(context: Context, jobId: String) {
        WorkManager.getInstance(context).cancelUniqueWork(workName(jobId))
    }
}

/**
 * Uploads every file of a scan job in [ScanJob.CHUNK_SIZE_BYTES] chunks.
 *
 * Progress is saved after each chunk, so an interrupted upload (lost Wi-Fi, phone restart,
 * WorkManager's 10-minute limit) resumes from the last confirmed chunk on the next run.
 */
class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    private val app = context.applicationContext as HomeScanApp
    private val repo: JobRepository get() = app.repository

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val jobId = inputData.getString(KEY_JOB_ID) ?: return@withContext Result.failure()
        val initial = repo.get(jobId) ?: return@withContext Result.failure()
        val current = app.settings.settings.value
        val baseUrl = current.serverUrl.trim().trimEnd('/').let {
            if (it.startsWith("http://") || it.startsWith("https://")) it else "http://$it"
        }
        val api = UploadApi(baseUrl, current.agentName)

        repo.updateJob(jobId) { it.copy(uploadState = UploadState.UPLOADING, uploadError = null) }
        try {
            // 1. Work out which files to send (first run only; later runs reuse saved progress).
            if (initial.uploads.isEmpty()) {
                val files = collectFiles(initial)
                if (files.isEmpty()) throw IllegalStateException("No captured files found for this job.")
                repo.updateJob(jobId) { it.copy(uploads = files) }
            }

            // 2. Register the job with the backend once.
            var remoteId = repo.get(jobId)?.remoteJobId
            if (remoteId == null) {
                val job = repo.get(jobId)!!
                remoteId = api.registerJob(
                    RegisterJobRequest(
                        clientJobId = job.id,
                        title = job.title,
                        address = job.address,
                        agentName = app.settings.settings.value.agentName,
                        rooms = job.rooms.map { r ->
                            RegisterRoom(
                                roomId = r.id,
                                name = r.name,
                                source = when (r.source) {
                                    CaptureSource.IMPORTED_VIDEO -> CaptureMeta.SOURCE_IMPORTED
                                    else -> CaptureMeta.SOURCE_LIVE_AR
                                },
                                qualityScore = r.quality?.score,
                            )
                        },
                    )
                ).jobId
                repo.updateJob(jobId) { it.copy(remoteJobId = remoteId) }
            }

            // 3. Upload each file chunk by chunk.
            val jobDir = repo.jobDir(jobId)
            val buffer = ByteArray(ScanJob.CHUNK_SIZE_BYTES.toInt())
            for (progress in repo.get(jobId)!!.uploads) {
                if (progress.done) continue
                if (isStopped) return@withContext Result.retry()
                uploadFile(api, jobId, remoteId, File(jobDir, progress.relativePath), progress, buffer)
                    ?: return@withContext Result.retry()
            }

            // 4. Ask the backend to start building the 3D model.
            api.submitJob(remoteId)
            repo.updateJob(jobId) { it.copy(uploadState = UploadState.UPLOADED, uploadError = null) }
            Result.success()
        } catch (e: ApiException) {
            Log.w(TAG, "Upload API error", e)
            if (e.retryable && runAttemptCount < MAX_ATTEMPTS) retryLater(jobId, e) else fail(jobId, e)
        } catch (e: IOException) {
            Log.w(TAG, "Upload network error", e)
            if (runAttemptCount < MAX_ATTEMPTS) retryLater(jobId, e) else fail(jobId, e)
        } catch (e: Exception) {
            Log.e(TAG, "Upload failed", e)
            fail(jobId, e)
        }
    }

    /** Returns null if the worker was stopped mid-file (progress is saved). */
    private suspend fun uploadFile(
        api: UploadApi,
        jobId: String,
        remoteJobId: String,
        file: File,
        start: FileUploadProgress,
        buffer: ByteArray,
    ): Unit? {
        if (!file.exists()) throw IllegalStateException("Missing file ${start.relativePath}. Rescan that room.")
        var progress = start
        if (progress.uploadId == null) {
            val init = api.initFile(remoteJobId, InitFileRequest(progress.relativePath, progress.sizeBytes, ScanJob.CHUNK_SIZE_BYTES))
            progress = progress.copy(uploadId = init.uploadId, nextChunk = maxOf(progress.nextChunk, init.nextChunk))
            saveProgress(jobId, progress)
        }
        val uploadId = progress.uploadId!!
        val totalChunks = ((progress.sizeBytes + ScanJob.CHUNK_SIZE_BYTES - 1) / ScanJob.CHUNK_SIZE_BYTES).toInt()

        RandomAccessFile(file, "r").use { raf ->
            var index = progress.nextChunk
            while (index < totalChunks) {
                if (isStopped) return null
                val offset = index * ScanJob.CHUNK_SIZE_BYTES
                val length = minOf(ScanJob.CHUNK_SIZE_BYTES, progress.sizeBytes - offset).toInt()
                raf.seek(offset)
                raf.readFully(buffer, 0, length)
                api.putChunk(uploadId, index, buffer, length)
                index++
                progress = progress.copy(nextChunk = index)
                saveProgress(jobId, progress)
            }
        }
        api.completeFile(uploadId)
        saveProgress(jobId, progress.copy(done = true))
        return Unit
    }

    private suspend fun saveProgress(jobId: String, p: FileUploadProgress) {
        repo.updateJob(jobId) { job ->
            job.copy(uploads = job.uploads.map { if (it.relativePath == p.relativePath) p else it })
        }
    }

    /** Every file in each captured room folder, small files (meta, poses) first. */
    private fun collectFiles(job: ScanJob): List<FileUploadProgress> {
        val jobDir = repo.jobDir(job.id)
        return job.rooms.flatMap { room ->
            val dir = repo.roomDir(job.id, room.id)
            (dir.listFiles()?.filter { it.isFile } ?: emptyList())
                .sortedBy { it.length() }
                .map { f -> FileUploadProgress(relativePath = f.relativeTo(jobDir).path, sizeBytes = f.length()) }
        }
    }

    private suspend fun retryLater(jobId: String, e: Exception): Result {
        repo.updateJob(jobId) { it.copy(uploadState = UploadState.QUEUED, uploadError = "Will retry: ${e.message}") }
        return Result.retry()
    }

    private suspend fun fail(jobId: String, e: Exception): Result {
        repo.updateJob(jobId) { it.copy(uploadState = UploadState.FAILED, uploadError = e.message ?: e.javaClass.simpleName) }
        return Result.failure()
    }

    companion object {
        const val KEY_JOB_ID = "job_id"
        private const val TAG = "UploadWorker"
        private const val MAX_ATTEMPTS = 12
    }
}
