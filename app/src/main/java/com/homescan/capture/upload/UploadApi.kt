package com.homescan.capture.upload

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/** Thrown for HTTP errors. [retryable] is true for 5xx, 408 and 429. */
class ApiException(val code: Int, message: String) : IOException("HTTP $code: $message") {
    val retryable: Boolean get() = code >= 500 || code == 408 || code == 429
}

@Serializable
data class RegisterRoom(
    @SerialName("room_id") val roomId: String,
    val name: String,
    val source: String,
    @SerialName("quality_score") val qualityScore: Int?,
)

@Serializable
data class RegisterJobRequest(
    @SerialName("client_job_id") val clientJobId: String,
    val title: String,
    val address: String,
    @SerialName("agent_name") val agentName: String,
    val rooms: List<RegisterRoom>,
)

@Serializable
data class RegisterJobResponse(@SerialName("job_id") val jobId: String)

@Serializable
data class InitFileRequest(
    @SerialName("relative_path") val relativePath: String,
    @SerialName("size_bytes") val sizeBytes: Long,
    @SerialName("chunk_size") val chunkSize: Long,
)

@Serializable
data class InitFileResponse(
    @SerialName("upload_id") val uploadId: String,
    /** Index of the first chunk the server does not have yet (lets uploads resume after reinstall). */
    @SerialName("next_chunk") val nextChunk: Int = 0,
)

/**
 * Client for the HomeScan upload API. See README.md ("Upload API") for the contract.
 * All calls are blocking; call them from a background thread.
 */
class UploadApi(private val baseUrl: String, private val agentName: String) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val jsonType = "application/json".toMediaType()
    private val binaryType = "application/octet-stream".toMediaType()

    fun registerJob(req: RegisterJobRequest): RegisterJobResponse =
        post("/v1/scan-jobs", json.encodeToString(RegisterJobRequest.serializer(), req).toRequestBody(jsonType))
            .let { json.decodeFromString(RegisterJobResponse.serializer(), it) }

    fun initFile(jobId: String, req: InitFileRequest): InitFileResponse =
        post("/v1/scan-jobs/$jobId/files", json.encodeToString(InitFileRequest.serializer(), req).toRequestBody(jsonType))
            .let { json.decodeFromString(InitFileResponse.serializer(), it) }

    fun putChunk(uploadId: String, index: Int, bytes: ByteArray, length: Int) {
        val body = bytes.toRequestBody(binaryType, 0, length)
        val request = Request.Builder()
            .url("$baseUrl/v1/uploads/$uploadId/chunks/$index")
            .header("X-Chunk-Sha256", sha256(bytes, length))
            .put(body)
            .withCommonHeaders()
            .build()
        execute(request)
    }

    fun completeFile(uploadId: String) {
        post("/v1/uploads/$uploadId/complete", "{}".toRequestBody(jsonType))
    }

    fun submitJob(jobId: String) {
        post("/v1/scan-jobs/$jobId/submit", "{}".toRequestBody(jsonType))
    }

    private fun post(path: String, body: RequestBody): String {
        val request = Request.Builder().url(baseUrl + path).post(body).withCommonHeaders().build()
        return execute(request)
    }

    private fun Request.Builder.withCommonHeaders(): Request.Builder =
        header("X-Agent-Name", agentName)
            .header("User-Agent", "HomeScan-Android")

    private fun execute(request: Request): String =
        client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw ApiException(response.code, text.take(300))
            text
        }

    private fun sha256(bytes: ByteArray, length: Int): String {
        val digest = MessageDigest.getInstance("SHA-256")
        digest.update(bytes, 0, length)
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
