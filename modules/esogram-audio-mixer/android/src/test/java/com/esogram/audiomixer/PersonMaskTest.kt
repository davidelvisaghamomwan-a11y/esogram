package com.esogram.audiomixer

import org.junit.Assert.assertEquals
import org.junit.Test

class PersonMaskTest {
  @Test fun confidenceProducesBoundedSoftAlpha() {
    assertEquals(0, personMaskAlpha(-1f))
    assertEquals(0, personMaskAlpha(0f))
    assertEquals(128, personMaskAlpha(0.5f))
    assertEquals(255, personMaskAlpha(1f))
    assertEquals(255, personMaskAlpha(2f))
    assertEquals(0, personMaskAlpha(Float.NaN))
    assertEquals(0, personMaskAlpha(Float.POSITIVE_INFINITY))
  }
}
