package com.esogram.audiomixer

import org.junit.Assert.assertEquals
import org.junit.Test

class FourEffectTimingTest {
  @Test fun appliesStrengthOnlyInsideEachHalfOpenWindow() {
    val windows = listOf(Triple(500_000L, 1_000_000L, 0.75f), Triple(2_000_000L, 3_000_000L, 1f))
    assertEquals(0f, fourEffectStrengthAt(windows, 499_999L), 0f)
    assertEquals(0.75f, fourEffectStrengthAt(windows, 500_000L), 0f)
    assertEquals(0.75f, fourEffectStrengthAt(windows, 999_999L), 0f)
    assertEquals(0f, fourEffectStrengthAt(windows, 1_000_000L), 0f)
    assertEquals(1f, fourEffectStrengthAt(windows, 2_000_000L), 0f)
    assertEquals(0f, fourEffectStrengthAt(windows, 3_000_000L), 0f)
  }
}
