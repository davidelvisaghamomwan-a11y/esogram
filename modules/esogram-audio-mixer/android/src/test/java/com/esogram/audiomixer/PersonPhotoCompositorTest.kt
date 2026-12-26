package com.esogram.audiomixer

import org.junit.Assert.assertEquals
import org.junit.Test

class PersonPhotoCompositorTest {
  @Test(expected = IllegalArgumentException::class)
  fun rejectNonFinitePosition() { PersonTransform(x = Float.NaN) }

  @Test(expected = IllegalArgumentException::class)
  fun rejectScaleOutsideLimits() { PersonTransform(scale = 1.51f) }
  @Test fun centerCropPreservesAspectAndFillsPortrait() {
    val crop = backgroundCrop(1920, 1080, 900, 1600)
    assertEquals(-972.2222f, crop.left, 0.01f)
    assertEquals(0f, crop.top, 0.01f)
    assertEquals(1872.2222f, crop.right, 0.01f)
    assertEquals(1600f, crop.bottom, 0.01f)
  }

  @Test fun centerCropPreservesAspectAndFillsLandscape() {
    val crop = backgroundCrop(100, 200, 200, 100)
    assertEquals(0f, crop.left, 0.01f)
    assertEquals(-150f, crop.top, 0.01f)
    assertEquals(200f, crop.right, 0.01f)
    assertEquals(250f, crop.bottom, 0.01f)
  }

  @Test(expected = IllegalArgumentException::class)
  fun invalidDimensionsAreRejected() {
    backgroundCrop(0, 1, 1, 1)
  }
}
