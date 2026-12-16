package com.homescan.capture.data

import android.os.Build
import com.homescan.capture.BuildConfig
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

/** Pinhole intrinsics of the recorded image stream, in pixels. */
@Serializable
data class CameraIntrinsics(
    @SerialName("image_width") val imageWidth: Int,
    @SerialName("image_height") val imageHeight: Int,
    val fx: Float,
    val fy: Float,
    val cx: Float,
    val cy: Float,
)

/**
 * Written as `meta.json` next to each room's video. The backend reads it to decide how to process
 * the capture (e.g. seed COLMAP with ARCore poses, or solve poses from scratch for imported video).
 */
@Serializable
data class CaptureMeta(
    @SerialName("schema_version") val schemaVersion: Int = 1,
    val source: String,
    @SerialName("job_id") val jobId: String,
    @SerialName("room_id") val roomId: String,
    @SerialName("room_name") val roomName: String,
    @SerialName("video_file") val videoFile: String,
    /** Present only for live ARCore captures. */
    @SerialName("poses_file") val posesFile: String? = null,
    /** Rough on-device 3D point map of the captured surfaces (live captures only). */
    @SerialName("coverage_file") val coverageFile: String? = null,
    @SerialName("duration_sec") val durationSec: Float,
    @SerialName("video_width") val videoWidth: Int? = null,
    @SerialName("video_height") val videoHeight: Int? = null,
    @SerialName("rotation_deg") val rotationDeg: Int? = null,
    val fps: Float? = null,
    /** Intrinsics of the ARCore texture stream (live captures only). */
    val intrinsics: CameraIntrinsics? = null,
    /** True when poses are in metres (ARCore world frame), so the model can be measured. */
    @SerialName("metric_scale") val metricScale: Boolean,
    @SerialName("quality_score") val qualityScore: Int,
    @SerialName("device_model") val deviceModel: String = "${Build.MANUFACTURER} ${Build.MODEL}",
    @SerialName("android_sdk") val androidSdk: Int = Build.VERSION.SDK_INT,
    @SerialName("app_version") val appVersion: String = BuildConfig.VERSION_NAME,
    @SerialName("created_at_ms") val createdAtMs: Long = System.currentTimeMillis(),
) {
    companion object {
        const val SOURCE_LIVE_AR = "live_arcore"
        const val SOURCE_IMPORTED = "imported_video"
        const val FILE_NAME = "meta.json"

        private val json = Json { prettyPrint = true; encodeDefaults = true; explicitNulls = false }

        fun write(dir: File, meta: CaptureMeta) {
            File(dir, FILE_NAME).writeText(json.encodeToString(serializer(), meta))
        }
    }
}
