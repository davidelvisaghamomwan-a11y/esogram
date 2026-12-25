package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi

/** Stepwise speed schedule expressed relative to the start of a clipped source. */
@androidx.annotation.OptIn(UnstableApi::class)
class CurveSpeedProvider(changes: List<VideoSpeedChangeOption>, durationMs: Double) : SpeedProvider {
  private val offsetsUs: LongArray
  private val speeds: DoubleArray
  val outputDurationMs: Double

  init {
    require(durationMs.isFinite() && durationMs > 0 && durationMs < Long.MAX_VALUE / 1000.0)
    require(changes.isNotEmpty() && changes.size <= 20_000 && changes.first().offsetMs == 0.0)
    require(changes.withIndex().all { (index, item) ->
      item.offsetMs.isFinite() && item.offsetMs >= 0 && item.offsetMs < durationMs && item.offsetMs % 1.0 == 0.0 &&
        item.speed.isFinite() && item.speed in 0.25..4.0 && (index == 0 || item.offsetMs > changes[index - 1].offsetMs)
    })
    offsetsUs = changes.map { (it.offsetMs * 1000.0).toLong() }.toLongArray()
    speeds = changes.map { it.speed }.toDoubleArray()
    outputDurationMs = changes.indices.sumOf { index ->
      val next = if (index + 1 < changes.size) changes[index + 1].offsetMs else durationMs
      (next - changes[index].offsetMs) / changes[index].speed
    }
    require(outputDurationMs.isFinite() && outputDurationMs > 0)
  }

  private fun indexAt(timeUs: Long): Int {
    val found = offsetsUs.binarySearch(timeUs)
    return if (found >= 0) found else (-found - 2).coerceAtLeast(0)
  }

  override fun getSpeed(timeUs: Long): Float = speeds[indexAt(timeUs)].toFloat()

  override fun getNextSpeedChangeTimeUs(timeUs: Long): Long {
    val index = indexAt(timeUs) + 1
    return if (index < offsetsUs.size) offsetsUs[index] else C.TIME_UNSET
  }
}
