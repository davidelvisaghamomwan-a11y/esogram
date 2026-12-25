package com.esogram.audiomixer

import android.graphics.Bitmap
import android.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PersonCompositePixelsTest {
  @Test fun movedAndScaledPersonAndMaskStayAlignedOnTheOriginalBackground() {
    val front = Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    val back = Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.BLUE) }
    val mask = Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888).apply {
      for (y in 0..3) for (x in 0..1) setPixel(x, y, Color.WHITE)
    }
    val result = Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888)
    try {
      drawPersonComposite(front, back, mask, result, PersonTransform(scale = 0.5f, x = 0.25f))
      assertEquals(Color.BLUE, result.getPixel(0, 0))
      assertEquals(Color.BLUE, result.getPixel(1, 1))
      assertEquals(Color.RED, result.getPixel(2, 1))
      assertEquals(Color.BLUE, result.getPixel(3, 1))
      assertEquals(Color.RED, front.getPixel(0, 0))
      assertEquals(Color.BLUE, back.getPixel(0, 0))
    } finally {
      front.recycle(); back.recycle(); mask.recycle(); result.recycle()
    }
  }
  @Test fun maskBlendsForegroundWithoutChangingSources() {
    val front = Bitmap.createBitmap(3, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    val back = Bitmap.createBitmap(3, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.BLUE) }
    val mask = Bitmap.createBitmap(3, 1, Bitmap.Config.ARGB_8888).apply {
      setPixel(0, 0, Color.TRANSPARENT)
      setPixel(1, 0, Color.argb(128, 255, 255, 255))
      setPixel(2, 0, Color.WHITE)
    }
    val result = Bitmap.createBitmap(3, 1, Bitmap.Config.ARGB_8888)
    try {
      drawPersonComposite(front, back, mask, result)
      assertEquals(Color.BLUE, result.getPixel(0, 0))
      assertEquals(128, Color.red(result.getPixel(1, 0)))
      assertEquals(127, Color.blue(result.getPixel(1, 0)))
      assertEquals(Color.RED, result.getPixel(2, 0))
      assertEquals(Color.RED, front.getPixel(0, 0))
      assertEquals(Color.BLUE, back.getPixel(2, 0))
    } finally {
      front.recycle(); back.recycle(); mask.recycle(); result.recycle()
    }
  }

  @Test fun backgroundIsCroppedFromTheCenter() {
    val front = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
    val back = Bitmap.createBitmap(4, 2, Bitmap.Config.ARGB_8888).apply {
      for (y in 0..1) {
        setPixel(0, y, Color.RED); setPixel(1, y, Color.GREEN)
        setPixel(2, y, Color.BLUE); setPixel(3, y, Color.YELLOW)
      }
    }
    val mask = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
    val result = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
    try {
      drawPersonComposite(front, back, mask, result)
      assertEquals(Color.GREEN, result.getPixel(0, 0))
      assertEquals(Color.BLUE, result.getPixel(1, 0))
    } finally {
      front.recycle(); back.recycle(); mask.recycle(); result.recycle()
    }
  }

  @Test fun transparentBackgroundDoesNotKeepPixelsFromPreviousFrame() {
    val front = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    val back = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    val mask = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    val result = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.GREEN) }
    try {
      drawPersonComposite(front, back, mask, result)
      assertEquals(Color.TRANSPARENT, result.getPixel(0, 0))
    } finally {
      front.recycle(); back.recycle(); mask.recycle(); result.recycle()
    }
  }
}
