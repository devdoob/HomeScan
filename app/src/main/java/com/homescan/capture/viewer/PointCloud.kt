package com.homescan.capture.viewer

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.sqrt

/** A coloured point cloud loaded from a room's `coverage.ply`. */
class PointCloud(
    val count: Int,
    /** x, y, z per point. */
    val positions: FloatBuffer,
    /** r, g, b per point (0..255). */
    val colors: ByteBuffer,
    val centerX: Float,
    val centerY: Float,
    val centerZ: Float,
    /** Distance from the centre that contains almost all points, in metres. */
    val radius: Float,
) {
    companion object {
        /** Reads the binary little-endian PLY written by CoveragePainter (xyz floats, optional rgb bytes). */
        fun load(file: File): PointCloud {
            val bytes = file.readBytes()
            val marker = "end_header\n".toByteArray(Charsets.US_ASCII)
            var headerEnd = -1
            var i = 0
            while (i <= bytes.size - marker.size && i < 4096) {
                var match = true
                for (j in marker.indices) if (bytes[i + j] != marker[j]) { match = false; break }
                if (match) { headerEnd = i + marker.size; break }
                i++
            }
            if (headerEnd < 0) throw IOException("Not a PLY file")
            val header = String(bytes, 0, headerEnd, Charsets.US_ASCII)
            val count = Regex("element vertex (\\d+)").find(header)?.groupValues?.get(1)?.toInt()
                ?: throw IOException("PLY has no vertex count")
            val hasColor = header.contains("property uchar red")
            val stride = if (hasColor) 15 else 12
            if (bytes.size - headerEnd < count * stride) throw IOException("PLY file is cut short")

            val src = ByteBuffer.wrap(bytes, headerEnd, count * stride).order(ByteOrder.LITTLE_ENDIAN)
            val positions = ByteBuffer.allocateDirect(count * 12).order(ByteOrder.nativeOrder()).asFloatBuffer()
            val colors = ByteBuffer.allocateDirect(count * 3)
            var sx = 0.0
            var sy = 0.0
            var sz = 0.0
            for (p in 0 until count) {
                val x = src.float
                val y = src.float
                val z = src.float
                positions.put(x).put(y).put(z)
                sx += x; sy += y; sz += z
                if (hasColor) {
                    colors.put(src.get()).put(src.get()).put(src.get())
                } else {
                    colors.put(150.toByte()).put(150.toByte()).put(150.toByte())
                }
            }
            val n = maxOf(1, count)
            val cx = (sx / n).toFloat()
            val cy = (sy / n).toFloat()
            val cz = (sz / n).toFloat()
            var maxD2 = 0f
            for (p in 0 until count) {
                val dx = positions.get(p * 3) - cx
                val dy = positions.get(p * 3 + 1) - cy
                val dz = positions.get(p * 3 + 2) - cz
                val d2 = dx * dx + dy * dy + dz * dz
                if (d2 > maxD2) maxD2 = d2
            }
            positions.position(0)
            colors.position(0)
            return PointCloud(count, positions, colors, cx, cy, cz, sqrt(maxD2).coerceAtLeast(0.5f))
        }
    }
}
