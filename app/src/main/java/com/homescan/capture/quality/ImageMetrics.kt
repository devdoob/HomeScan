package com.homescan.capture.quality

import android.graphics.Bitmap
import java.nio.ByteBuffer

/** Brightness and sharpness of one grayscale frame. */
data class FrameMetrics(
    /** Mean luma, 0..255. */
    val meanLuma: Double,
    /** Variance of the Laplacian; low values mean a blurry frame. */
    val laplacianVariance: Double,
) {
    val isSharp: Boolean get() = laplacianVariance >= QualityThresholds.MIN_LAPLACIAN_VARIANCE
    val isDark: Boolean get() = meanLuma < QualityThresholds.MIN_MEAN_LUMA
}

object ImageMetrics {

    /** Target width of the analysed image; both capture paths are reduced to about this size. */
    const val ANALYSIS_WIDTH = 320

    /**
     * Analyse a luma (Y) plane, e.g. from an ARCore CPU image.
     * Samples every [step]-th pixel so the analysed image is about [ANALYSIS_WIDTH] wide.
     */
    fun fromYPlane(buffer: ByteBuffer, width: Int, height: Int, rowStride: Int, pixelStride: Int): FrameMetrics {
        val step = maxOf(1, width / ANALYSIS_WIDTH)
        val w = width / step
        val h = height / step
        val gray = IntArray(w * h)
        for (y in 0 until h) {
            val rowBase = (y * step) * rowStride
            for (x in 0 until w) {
                gray[y * w + x] = buffer.get(rowBase + (x * step) * pixelStride).toInt() and 0xFF
            }
        }
        return compute(gray, w, h)
    }

    /** Analyse a bitmap (e.g. a frame decoded from an imported video). */
    fun fromBitmap(bitmap: Bitmap): FrameMetrics {
        val scaled = if (bitmap.width > ANALYSIS_WIDTH) {
            val h = (bitmap.height * ANALYSIS_WIDTH.toFloat() / bitmap.width).toInt().coerceAtLeast(1)
            Bitmap.createScaledBitmap(bitmap, ANALYSIS_WIDTH, h, true)
        } else bitmap
        val w = scaled.width
        val h = scaled.height
        val pixels = IntArray(w * h)
        scaled.getPixels(pixels, 0, w, 0, 0, w, h)
        if (scaled !== bitmap) scaled.recycle()
        val gray = IntArray(w * h) { i ->
            val p = pixels[i]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            (r * 77 + g * 150 + b * 29) shr 8
        }
        return compute(gray, w, h)
    }

    internal fun compute(gray: IntArray, w: Int, h: Int): FrameMetrics {
        var sum = 0L
        for (v in gray) sum += v
        val mean = if (gray.isEmpty()) 0.0 else sum.toDouble() / gray.size

        // 4-neighbour Laplacian, interior pixels only.
        var n = 0
        var lapSum = 0.0
        var lapSqSum = 0.0
        for (y in 1 until h - 1) {
            val row = y * w
            for (x in 1 until w - 1) {
                val i = row + x
                val lap = (gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w] - 4 * gray[i]).toDouble()
                lapSum += lap
                lapSqSum += lap * lap
                n++
            }
        }
        val variance = if (n == 0) 0.0 else lapSqSum / n - (lapSum / n) * (lapSum / n)
        return FrameMetrics(meanLuma = mean, laplacianVariance = variance)
    }
}
