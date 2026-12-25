package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.media.ExifInterface
import android.net.Uri
import java.io.File
import java.util.UUID

internal data class PhotoCrop(val left: Float, val top: Float, val right: Float, val bottom: Float)
internal data class PersonTransform(val scale: Float = 1f, val x: Float = 0f, val y: Float = 0f) {
  init {
    require(scale.isFinite() && scale in 0.5f..1.5f && x.isFinite() && x in -0.5f..0.5f && y.isFinite() && y in -0.5f..0.5f)
  }
}

/** Destination for center-cropping a background without stretching it. */
internal fun backgroundCrop(sourceWidth: Int, sourceHeight: Int, width: Int, height: Int): PhotoCrop {
  require(sourceWidth > 0 && sourceHeight > 0 && width > 0 && height > 0)
  val scale = maxOf(width.toFloat() / sourceWidth, height.toFloat() / sourceHeight)
  val left = (width - sourceWidth * scale) / 2f
  val top = (height - sourceHeight * scale) / 2f
  return PhotoCrop(left, top, left + sourceWidth * scale, top + sourceHeight * scale)
}

/** Draw a foreground and its soft mask over a center-cropped background. */
internal fun drawPersonComposite(front: Bitmap, back: Bitmap, matte: Bitmap, target: Bitmap, transform: PersonTransform = PersonTransform()) {
  require(target.isMutable && target.width == front.width && target.height == front.height &&
    target !== front && target !== back && target !== matte)
  val canvas = Canvas(target)
  canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
  val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  val crop = backgroundCrop(back.width, back.height, front.width, front.height)
  canvas.drawBitmap(back, null, RectF(crop.left, crop.top, crop.right, crop.bottom), paint)
  val save = canvas.saveLayer(0f, 0f, front.width.toFloat(), front.height.toFloat(), null)
  val person = canvas.save()
  canvas.translate(transform.x * front.width, transform.y * front.height)
  canvas.scale(transform.scale, transform.scale, front.width / 2f, front.height / 2f)
  canvas.drawBitmap(front, 0f, 0f, paint)
  val maskPaint = Paint(paint).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
  canvas.drawBitmap(matte, Rect(0, 0, matte.width, matte.height), Rect(0, 0, front.width, front.height), maskPaint)
  canvas.restoreToCount(person)
  canvas.restoreToCount(save)
}

/** Creates a new image; source files are only read. */
internal object PersonPhotoCompositor {
  private const val MAX_DIMENSION = 2048

  private fun localUri(value: String): Uri {
    val uri = Uri.parse(value)
    require(uri.scheme == "file" || uri.scheme == "content") { "Choose images from your device." }
    return uri
  }

  private fun open(context: Context, uri: Uri) =
    context.contentResolver.openInputStream(uri) ?: error("Could not open image.")

  private fun decode(context: Context, uri: Uri): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(context, uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Invalid image." }
    val options = BitmapFactory.Options().apply {
      inSampleSize = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / inSampleSize > MAX_DIMENSION) inSampleSize *= 2
    }
    val source = open(context, uri).use { BitmapFactory.decodeStream(it, null, options) } ?: error("Could not decode image.")
    val orientation = try {
      open(context, uri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (_: Exception) {
      ExifInterface.ORIENTATION_NORMAL
    }
    val matrix = Matrix().apply {
      when (orientation) {
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> setScale(-1f, 1f)
        ExifInterface.ORIENTATION_ROTATE_180 -> setRotate(180f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> setScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> { setRotate(90f); postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_90 -> setRotate(90f)
        ExifInterface.ORIENTATION_TRANSVERSE -> { setRotate(-90f); postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_270 -> setRotate(-90f)
      }
    }
    if (matrix.isIdentity) return source
    return try {
      val oriented = Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
      if (oriented !== source) source.recycle()
      oriented
    } catch (error: Throwable) {
      source.recycle()
      throw error
    }
  }

  /** Load a local background with the same EXIF handling as photo composition. */
  fun decodeLocal(context: Context, value: String): Bitmap = decode(context, localUri(value))

  fun compose(context: Context, foreground: String, background: String, mask: String, transform: PersonTransform = PersonTransform()): Map<String, Any> {
    val front = decode(context, localUri(foreground))
    var back: Bitmap? = null
    var matte: Bitmap? = null
    var output: Bitmap? = null
    var outputFile: File? = null
    try {
      back = decode(context, localUri(background))
      matte = decode(context, localUri(mask))
      val result = Bitmap.createBitmap(front.width, front.height, Bitmap.Config.ARGB_8888)
      output = result
      drawPersonComposite(front, back, matte, result, transform)
      outputFile = File(context.cacheDir, "esogram-background-photo-${UUID.randomUUID()}.jpg")
      outputFile.outputStream().use { check(result.compress(Bitmap.CompressFormat.JPEG, 92, it)) }
      return mapOf("uri" to Uri.fromFile(outputFile).toString(), "width" to front.width, "height" to front.height)
    } catch (error: Throwable) {
      outputFile?.delete()
      throw error
    } finally {
      front.recycle()
      back?.recycle()
      matte?.recycle()
      output?.recycle()
    }
  }
}
