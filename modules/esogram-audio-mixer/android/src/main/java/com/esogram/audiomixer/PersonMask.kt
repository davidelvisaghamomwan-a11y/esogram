package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import expo.modules.kotlin.Promise
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.roundToInt

internal fun personMaskAlpha(confidence: Float): Int =
  if (confidence.isFinite()) (confidence.coerceIn(0f, 1f) * 255).roundToInt() else 0

/** Creates a soft alpha mask locally. The source image is never changed. */
internal object PersonMask {
  fun create(context: Context, source: String, promise: Promise) {
    val uri = Uri.parse(source)
    if (uri.scheme != "file" && uri.scheme != "content") {
      promise.reject("ERR_PERSON_MASK", "Choose an image from your device.", null)
      return
    }
    val image = try {
      InputImage.fromFilePath(context, uri)
    } catch (error: Exception) {
      promise.reject("ERR_PERSON_MASK", "Could not read the image.", error)
      return
    }
    val segmenter = Segmentation.getClient(
      SelfieSegmenterOptions.Builder()
        .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
        .enableRawSizeMask()
        .build()
    )
    val executor = Executors.newSingleThreadExecutor()
    try {
      segmenter.process(image)
        .addOnSuccessListener(executor) { mask ->
          var file: File? = null
          var bitmap: Bitmap? = null
          try {
            val width = mask.width
            val height = mask.height
            require(width > 0 && height > 0 && width.toLong() * height <= 16_000_000) {
              "Invalid mask dimensions."
            }
            val buffer = mask.buffer
            buffer.rewind()
            val pixels = IntArray(width * height) {
              val confidence = buffer.float
              val alpha = personMaskAlpha(confidence)
              (alpha shl 24) or 0x00FFFFFF
            }
            val resultBitmap = Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
            bitmap = resultBitmap
            file = File(context.cacheDir, "esogram-person-mask-${UUID.randomUUID()}.png")
            file.outputStream().use { output ->
              check(resultBitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) { "Could not write mask." }
            }
            promise.resolve(mapOf("uri" to Uri.fromFile(file).toString(), "width" to width, "height" to height))
          } catch (error: Exception) {
            file?.delete()
            promise.reject("ERR_PERSON_MASK", "Could not create the person mask.", error)
          } finally {
            bitmap?.recycle()
          }
        }
        .addOnFailureListener(executor) { error ->
          promise.reject("ERR_PERSON_MASK", "Could not detect a person in the image.", error)
        }
        .addOnCompleteListener(executor) {
          segmenter.close()
          executor.shutdown()
        }
    } catch (error: Exception) {
      segmenter.close()
      executor.shutdown()
      promise.reject("ERR_PERSON_MASK", "Could not start person masking.", error)
    }
  }
}
