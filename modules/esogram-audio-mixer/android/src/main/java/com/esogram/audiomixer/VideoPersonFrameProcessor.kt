package com.esogram.audiomixer

import android.graphics.Bitmap
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import java.io.Closeable
import java.util.concurrent.TimeUnit

/** An upright foreground-confidence map, in row-major order. */
internal data class ForegroundConfidence(val width: Int, val height: Int, val values: FloatArray) {
  init {
    require(width > 0 && height > 0 && width.toLong() * height <= 16_000_000L &&
      values.size.toLong() == width.toLong() * height)
  }

  fun toBitmap(): Bitmap = Bitmap.createBitmap(
    IntArray(values.size) { index -> (personMaskAlpha(values[index]) shl 24) or 0x00FFFFFF },
    width, height, Bitmap.Config.ARGB_8888
  )
}

/**
 * Processes upright video frames serially with the same compositor as photos.
 * The caller owns the input/background bitmaps and must recycle each returned frame.
 * Call off the main thread: on-device inference waits for its result.
 */
internal class VideoPersonFrameProcessor(
  private val background: Bitmap?,
  private val maskFor: (Bitmap) -> ForegroundConfidence,
  private val closeMask: () -> Unit = {},
) : Closeable {
  private var closed = false

  @Synchronized fun process(
    frame: Bitmap,
    transform: PersonTransform = PersonTransform(),
    backgroundOverride: Bitmap? = null,
  ): Bitmap {
    check(!closed) { "The video background processor is closed." }
    val backdrop = backgroundOverride ?: background ?: error("The video background is missing.")
    require(!backdrop.isRecycled && !frame.isRecycled) { "The video background is recycled." }
    val matte = maskFor(frame).toBitmap()
    var output: Bitmap? = null
    try {
      val result = Bitmap.createBitmap(frame.width, frame.height, Bitmap.Config.ARGB_8888)
      output = result
      drawPersonComposite(frame, backdrop, matte, result, transform)
      return result
    } catch (error: Throwable) {
      output?.recycle()
      throw error
    } finally {
      matte.recycle()
    }
  }

  @Synchronized override fun close() {
    if (closed) return
    closed = true
    closeMask()
  }

  companion object {
    /** One STREAM_MODE model is reused for the whole ordered video. */
    fun onDevice(background: Bitmap?): VideoPersonFrameProcessor {
      val segmenter = Segmentation.getClient(
        SelfieSegmenterOptions.Builder()
          .setDetectorMode(SelfieSegmenterOptions.STREAM_MODE)
          .enableRawSizeMask()
          .build()
      )
      return VideoPersonFrameProcessor(background, { frame ->
        val mask = Tasks.await(segmenter.process(InputImage.fromBitmap(frame, 0)), 10, TimeUnit.SECONDS)
        val width = mask.width
        val height = mask.height
        require(width > 0 && height > 0 && width.toLong() * height <= 16_000_000L)
        val values = FloatArray(width * height)
        val buffer = mask.buffer
        buffer.rewind()
        for (index in values.indices) values[index] = buffer.float
        ForegroundConfidence(width, height, values)
      }, { segmenter.close() })
    }
  }
}
