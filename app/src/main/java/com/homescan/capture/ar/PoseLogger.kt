package com.homescan.capture.ar

import com.google.ar.core.Frame
import java.io.BufferedWriter
import java.io.Closeable
import java.io.File

/**
 * Writes one JSON line per camera frame while recording (`poses.jsonl`):
 *
 * `{"i":0,"t_ns":123,"tracking":"TRACKING","p":[x,y,z],"q":[qx,qy,qz,qw]}`
 *
 * - `t_ns`: ARCore frame timestamp in nanoseconds (same clock as the recorded camera frames).
 * - `p`, `q`: world-from-camera pose of the physical camera sensor in the ARCore world frame
 *   (metres; OpenGL convention: camera looks down -Z, +Y up). Not display-rotated.
 * - Frames where tracking is not TRACKING are logged without `p`/`q` so the backend can skip them.
 *
 * Runs on the GL thread only.
 */
class PoseLogger(file: File) : Closeable {

    private val writer: BufferedWriter = file.bufferedWriter(bufferSize = 1 shl 16)
    private val sb = StringBuilder(160)
    private val t = FloatArray(3)
    private val q = FloatArray(4)

    var count: Int = 0
        private set

    fun log(frame: Frame) {
        val camera = frame.camera
        val tracking = camera.trackingState
        sb.setLength(0)
        sb.append("{\"i\":").append(count)
            .append(",\"t_ns\":").append(frame.timestamp)
            .append(",\"tracking\":\"").append(tracking.name).append('"')
        if (tracking == com.google.ar.core.TrackingState.TRACKING) {
            val pose = camera.pose
            pose.getTranslation(t, 0)
            pose.getRotationQuaternion(q, 0)
            sb.append(",\"p\":[").append(t[0]).append(',').append(t[1]).append(',').append(t[2]).append(']')
            sb.append(",\"q\":[").append(q[0]).append(',').append(q[1]).append(',').append(q[2]).append(',').append(q[3]).append(']')
        }
        sb.append('}')
        writer.write(sb.toString())
        writer.newLine()
        count++
    }

    override fun close() {
        writer.flush()
        writer.close()
    }
}
