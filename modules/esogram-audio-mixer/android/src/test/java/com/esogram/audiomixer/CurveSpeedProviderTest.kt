package com.esogram.audiomixer

import androidx.media3.common.C
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class CurveSpeedProviderTest {
  private fun change(offset: Double, speed: Double) = VideoSpeedChangeOption().apply { offsetMs = offset; this.speed = speed }

  @Test fun switchesAtHalfOpenSourceOffsetsAndCalculatesOutputDuration() {
    val provider = CurveSpeedProvider(listOf(change(0.0, 1.0), change(50.0, 2.0), change(100.0, 0.5)), 200.0)
    assertEquals(275.0, provider.outputDurationMs, 0.00001)
    assertEquals(1f, provider.getSpeed(49_999), 0f)
    assertEquals(2f, provider.getSpeed(50_000), 0f)
    assertEquals(0.5f, provider.getSpeed(100_000), 0f)
    assertEquals(50_000L, provider.getNextSpeedChangeTimeUs(49_999))
    assertEquals(100_000L, provider.getNextSpeedChangeTimeUs(50_000))
    assertEquals(C.TIME_UNSET, provider.getNextSpeedChangeTimeUs(100_000))
  }

  @Test fun rejectsMalformedAndUnsupportedSchedules() {
    val invalid = listOf(
      emptyList(), listOf(change(1.0, 1.0)), listOf(change(0.0, 0.0)),
      listOf(change(0.0, Double.NaN)), listOf(change(0.0, 1.0), change(0.0, 2.0)),
      listOf(change(0.0, 1.0), change(100.0, 2.0)), listOf(change(0.0, 1.0), change(20.5, 2.0)),
    )
    invalid.forEach { schedule -> assertThrows(IllegalArgumentException::class.java) { CurveSpeedProvider(schedule, 100.0) } }
    assertThrows(IllegalArgumentException::class.java) { CurveSpeedProvider(listOf(change(0.0, 1.0)), Double.NaN) }
  }
}
