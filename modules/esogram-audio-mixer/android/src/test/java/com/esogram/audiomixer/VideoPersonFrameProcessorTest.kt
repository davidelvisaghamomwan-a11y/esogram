package com.esogram.audiomixer

import android.graphics.Bitmap
import android.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class VideoPersonFrameProcessorTest {
  @Test fun eachFrameUsesItsOwnMaskAndPreservesInputs() {
    val background = Bitmap.createBitmap(2, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.BLUE) }
    val first = Bitmap.createBitmap(2, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    val second = Bitmap.createBitmap(2, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.GREEN) }
    var calls = 0
    var closes = 0
    val processor = VideoPersonFrameProcessor(background, {
      calls++
      if (calls == 1) ForegroundConfidence(2, 1, floatArrayOf(1f, 0f))
      else ForegroundConfidence(2, 1, floatArrayOf(0f, 1f))
    }, { closes++ })
    val a = processor.process(first)
    val b = processor.process(second)
    try {
      assertEquals(Color.RED, a.getPixel(0, 0))
      assertEquals(Color.BLUE, a.getPixel(1, 0))
      assertEquals(Color.BLUE, b.getPixel(0, 0))
      assertEquals(Color.GREEN, b.getPixel(1, 0))
      assertFalse(first.isRecycled)
      assertFalse(second.isRecycled)
      assertFalse(background.isRecycled)
      processor.close()
      processor.close()
      assertEquals(1, closes)
      assertTrue(runCatching { processor.process(first) }.isFailure)
    } finally {
      a.recycle(); b.recycle(); first.recycle(); second.recycle(); background.recycle()
    }
  }

  @Test(expected = IllegalArgumentException::class)
  fun invalidMaskDimensionsAreRejected() {
    ForegroundConfidence(2, 2, floatArrayOf(1f))
  }

  @Test fun inferenceFailureDoesNotChangeInputAndTheProcessorCanClose() {
    val background = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.BLUE) }
    val frame = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    var closed = false
    val processor = VideoPersonFrameProcessor(background, { throw IllegalStateException("model failed") }, { closed = true })
    try {
      assertTrue(runCatching { processor.process(frame) }.isFailure)
      assertEquals(Color.RED, frame.getPixel(0, 0))
      assertEquals(Color.BLUE, background.getPixel(0, 0))
      processor.close()
      assertTrue(closed)
    } finally {
      frame.recycle(); background.recycle()
    }
  }
}
