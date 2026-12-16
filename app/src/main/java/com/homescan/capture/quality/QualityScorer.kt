package com.homescan.capture.quality

import com.homescan.capture.data.QualityReport
import kotlin.math.roundToInt

/** Tunable thresholds. Calibrate these during the pilot with real scans. */
object QualityThresholds {
    /** Laplacian variance at ~320 px width below which a frame counts as blurry. */
    const val MIN_LAPLACIAN_VARIANCE = 60.0
    /** Mean luma (0..255) below which a frame counts as too dark. */
    const val MIN_MEAN_LUMA = 45.0
    /** Walking speed above which a frame counts as "too fast", in metres per second. */
    const val MAX_LINEAR_SPEED = 0.6
    /** Turning speed above which a frame counts as "too fast", in degrees per second. */
    const val MAX_ANGULAR_SPEED = 70.0
    /** Fewer tracked feature points than this suggests a blank wall. */
    const val MIN_FEATURE_POINTS = 40
    /** Number of 30° sectors used for the coverage meter. */
    const val COVERAGE_SECTORS = 12
    /** Minimum score for a room to pass without a rescan. */
    const val PASS_SCORE = 70
    const val MIN_LIVE_DURATION_SEC = 15f
    const val MIN_IMPORTED_DURATION_SEC = 10f
    const val MIN_IMPORTED_SHORT_SIDE_PX = 720
}

/** Counters gathered while recording a room with ARCore. */
data class LiveCaptureStats(
    val durationSec: Float,
    val frameCount: Int,
    val trackingFrames: Int,
    val fastMotionFrames: Int,
    val sampledFrames: Int,
    val sharpSamples: Int,
    val darkSamples: Int,
    val coveredSectors: Int,
)

/** Measurements of an imported gallery video. */
data class ImportedVideoStats(
    val durationSec: Float,
    val width: Int,
    val height: Int,
    val frameCountEstimate: Int,
    val sampledFrames: Int,
    val sharpSamples: Int,
    val darkSamples: Int,
)

object QualityScorer {

    fun scoreLive(s: LiveCaptureStats): QualityReport {
        val tracking = ratio(s.trackingFrames, s.frameCount)
        val sharp = ratio(s.sharpSamples, s.sampledFrames)
        val dark = ratio(s.darkSamples, s.sampledFrames)
        val fast = ratio(s.fastMotionFrames, s.frameCount)
        val coverage = s.coveredSectors.toFloat() / QualityThresholds.COVERAGE_SECTORS

        var score = 100f * (0.30f * tracking + 0.30f * sharp + 0.25f * coverage + 0.15f * (1f - fast))
        score *= 1f - 0.5f * dark

        val issues = mutableListOf<String>()
        if (s.durationSec < QualityThresholds.MIN_LIVE_DURATION_SEC) {
            issues += "Scan was too short (${s.durationSec.roundToInt()} s). Walk the whole room slowly."
            score = minOf(score, 50f)
        }
        if (tracking < 0.85f) issues += "Tracking was lost often. Move slower and keep furniture or edges in view."
        if (sharp < 0.70f) issues += "Many frames were blurry. Hold the phone steady and move slower."
        if (coverage < 0.75f) issues += "Only ${(coverage * 100).roundToInt()}% of the room was covered. Turn to face every wall."
        if (fast > 0.15f) issues += "You moved or turned too fast in parts of the scan."
        if (dark > 0.30f) issues += "The room was too dark. Turn on lights or open curtains."

        val finalScore = score.roundToInt().coerceIn(0, 100)
        return QualityReport(
            score = finalScore,
            passed = finalScore >= QualityThresholds.PASS_SCORE,
            durationSec = s.durationSec,
            frameCount = s.frameCount,
            trackingRatio = tracking,
            sharpRatio = sharp,
            coverage = coverage,
            fastMotionRatio = fast,
            lowLightRatio = dark,
            issues = issues,
        )
    }

    fun scoreImported(s: ImportedVideoStats): QualityReport {
        val sharp = ratio(s.sharpSamples, s.sampledFrames)
        val dark = ratio(s.darkSamples, s.sampledFrames)
        val durationFactor = (s.durationSec / 30f).coerceIn(0f, 1f)

        var score = 100f * (0.60f * sharp + 0.25f * (1f - dark) + 0.15f * durationFactor)

        val issues = mutableListOf<String>()
        if (s.durationSec < QualityThresholds.MIN_IMPORTED_DURATION_SEC) {
            issues += "Video is too short (${s.durationSec.roundToInt()} s) to rebuild a room."
            score = minOf(score, 40f)
        }
        val shortSide = minOf(s.width, s.height)
        if (shortSide in 1 until QualityThresholds.MIN_IMPORTED_SHORT_SIDE_PX) {
            issues += "Video resolution is low (${s.width}×${s.height}). Record in 1080p or higher."
            score *= 0.8f
        }
        if (sharp < 0.70f) issues += "Many frames are blurry. The 3D model may have holes."
        if (dark > 0.30f) issues += "The video is too dark in places."

        val finalScore = score.roundToInt().coerceIn(0, 100)
        return QualityReport(
            score = finalScore,
            passed = finalScore >= QualityThresholds.PASS_SCORE,
            durationSec = s.durationSec,
            frameCount = s.frameCountEstimate,
            trackingRatio = null,
            sharpRatio = sharp,
            coverage = null,
            fastMotionRatio = null,
            lowLightRatio = dark,
            issues = issues,
        )
    }

    private fun ratio(part: Int, whole: Int): Float = if (whole <= 0) 0f else part.toFloat() / whole
}
