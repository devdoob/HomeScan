package com.homescan.capture.data

import android.content.Context
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File
import java.util.UUID

/**
 * Stores scan jobs as a single JSON file and capture files under
 * `<external files>/scans/<jobId>/<roomId>/`.
 *
 * All mutations go through [mutate] so they are serialized and persisted atomically.
 */
class JobRepository(context: Context) {

    private val stateFile = File(context.filesDir, "jobs.json")
    val scansRoot: File = File(context.getExternalFilesDir(null) ?: context.filesDir, "scans")

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }
    private val mutex = Mutex()
    private val _jobs = MutableStateFlow(load())
    val jobs: StateFlow<List<ScanJob>> = _jobs.asStateFlow()

    fun job(id: String): Flow<ScanJob?> = jobs.map { list -> list.firstOrNull { it.id == id } }

    fun get(id: String): ScanJob? = _jobs.value.firstOrNull { it.id == id }

    fun jobDir(jobId: String): File = File(scansRoot, jobId)

    fun roomDir(jobId: String, roomId: String): File = File(jobDir(jobId), roomId)

    suspend fun createJob(title: String, address: String): ScanJob {
        val job = ScanJob(
            id = UUID.randomUUID().toString(),
            title = title.trim(),
            address = address.trim(),
            createdAt = System.currentTimeMillis(),
        )
        mutate { it + job }
        return job
    }

    suspend fun deleteJob(jobId: String) {
        mutate { list -> list.filterNot { it.id == jobId } }
        withContext(Dispatchers.IO) { jobDir(jobId).deleteRecursively() }
    }

    suspend fun addRoom(jobId: String, name: String) = updateJob(jobId) { job ->
        job.copy(rooms = job.rooms + RoomScan(id = UUID.randomUUID().toString(), name = name.trim()))
            .withUploadReset()
    }

    suspend fun removeRoom(jobId: String, roomId: String) {
        updateJob(jobId) { job -> job.copy(rooms = job.rooms.filterNot { it.id == roomId }).withUploadReset() }
        withContext(Dispatchers.IO) { roomDir(jobId, roomId).deleteRecursively() }
    }

    suspend fun updateJob(jobId: String, transform: (ScanJob) -> ScanJob) = mutate { list ->
        list.map { if (it.id == jobId) transform(it) else it }
    }

    /** Changes a room's capture. Any earlier (partial or failed) upload plan is discarded. */
    suspend fun updateRoom(jobId: String, roomId: String, transform: (RoomScan) -> RoomScan) =
        updateJob(jobId) { job ->
            job.copy(rooms = job.rooms.map { if (it.id == roomId) transform(it) else it }).withUploadReset()
        }

    /**
     * Room edits change which files must be sent, so the saved per-file progress is dropped and the
     * job is registered again on the next upload (the backend treats registration as an upsert on
     * client_job_id). Rooms cannot be edited while an upload is queued or running.
     */
    private fun ScanJob.withUploadReset(): ScanJob =
        if (uploadState == UploadState.UPLOADED) this
        else copy(uploadState = UploadState.NOT_STARTED, uploadError = null, uploads = emptyList(), remoteJobId = null)

    private suspend fun mutate(transform: (List<ScanJob>) -> List<ScanJob>) {
        mutex.withLock {
            val updated = transform(_jobs.value)
            withContext(Dispatchers.IO) { persist(updated) }
            _jobs.value = updated
        }
    }

    private fun load(): List<ScanJob> {
        if (!stateFile.exists()) return emptyList()
        return try {
            json.decodeFromString<List<ScanJob>>(stateFile.readText())
        } catch (e: Exception) {
            Log.e(TAG, "Could not read jobs.json; starting empty", e)
            stateFile.copyTo(File(stateFile.parentFile, "jobs.corrupt.json"), overwrite = true)
            emptyList()
        }
    }

    private fun persist(list: List<ScanJob>) {
        val tmp = File(stateFile.parentFile, "jobs.json.tmp")
        tmp.writeText(json.encodeToString(list))
        if (!tmp.renameTo(stateFile)) {
            stateFile.delete()
            tmp.renameTo(stateFile)
        }
    }

    private companion object {
        const val TAG = "JobRepository"
    }
}
