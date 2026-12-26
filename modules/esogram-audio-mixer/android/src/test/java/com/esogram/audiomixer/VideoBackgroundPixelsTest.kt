package com.esogram.audiomixer

import org.junit.Assert.assertArrayEquals
import org.junit.Test
import java.nio.ByteBuffer

class VideoBackgroundPixelsTest {
  @Test fun readbackFlipsRowsAndPreservesRgbaChannels() {
    val pixels = ByteBuffer.wrap(byteArrayOf(
      0, 0, -1, -1, -1, -1, -1, -1,
      -1, 0, 0, -1, 0, -1, 0, -1
    ))
    assertArrayEquals(intArrayOf(0xFFFF0000.toInt(), 0xFF00FF00.toInt(), 0xFF0000FF.toInt(), 0xFFFFFFFF.toInt()),
      uprightArgbFromRgba(pixels, 2, 2))
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsTruncatedReadback() {
    uprightArgbFromRgba(ByteBuffer.allocate(3), 1, 1)
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsLargeFramesBeforeAllocation() {
    uprightArgbFromRgba(ByteBuffer.allocate(0), 7680, 4320)
  }
}
