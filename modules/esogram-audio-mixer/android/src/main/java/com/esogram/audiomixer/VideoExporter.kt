package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.OverlaySettings
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.DefaultGainProvider
import androidx.media3.common.audio.GainProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.audio.ToInt16PcmAudioProcessor
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.VideoEncoderSettings
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import java.io.File
import java.io.InputStream
import java.util.UUID

/**
 * Exports ordered video segments and timed PNG overlays as one MP4.
 *
 * Media3 concatenates the kept segments, so deleted gaps never appear in the
 * output. Each overlay PNG is drawn only inside its start/end window.
 */
@androidx.annotation.OptIn(UnstableApi::class)
object VideoExporter {
  fun export(
    context: Context,
    videoUri: String?,
    options: VideoExportOptions,
    promise: Promise,
  ) {
    val segments = options.segments.orEmpty()
    val speed = options.speed
    if (segments.isEmpty() || !speed.isFinite() || speed !in 0.25..4.0 ||
      segments.any { it.startMs < 0.0 || !it.startMs.isFinite() || !it.endMs.isFinite() ||
        it.endMs - it.startMs <= 10.0 || (it.sourceUri ?: videoUri).isNullOrBlank() }
    ) {
      promise.reject("ERR_VIDEO_EXPORT", "Choose valid video clips to export.", null)
      return
    }

    val overlays = mutableListOf<TextureOverlay>()
    val layers = options.overlays.orEmpty().filter { it.imageUri.isNotBlank() && it.endMs > it.startMs }
    if (layers.isNotEmpty()) overlays.add(TimedBitmapOverlay(context, layers))

    // A reverse operation bakes one trimmed, silent clip for the editor.
    // Decode only the frame currently needed rather than retaining a whole clip.
    val reverse = if (options.reverse) ReverseFrames(context, segments.single()) else null
    if (reverse != null) overlays.add(reverse)
    val composition: Composition
    try {
      val editedItems = segments.map { segment ->
        val source = MediaItem.Builder()
          .setUri(Uri.parse(segment.sourceUri ?: requireNotNull(videoUri)))
        if (segment.photo) {
          source.setImageDurationMs((segment.endMs - segment.startMs).toLong())
        } else {
          source.setClippingConfiguration(
            MediaItem.ClippingConfiguration.Builder()
              .setStartPositionMs(segment.startMs.toLong())
              .setEndPositionMs(segment.endMs.toLong())
              .build()
          )
        }
        val mediaItem = source.build()
        val effects = mutableListOf<Effect>()
        if (segment.rotation != 0) effects.add(ScaleAndRotateTransformation.Builder()
          .setRotationDegrees(-segment.rotation.toFloat()).build())
        if (segment.brightness != 0.0) effects.add(Brightness(segment.brightness.toFloat().coerceIn(-1f, 1f)))
        if (segment.contrast != 0.0) effects.add(Contrast(segment.contrast.toFloat().coerceIn(-1f, 1f)))
        if (segment.saturation != 0.0) effects.add(HslAdjustment.Builder()
          .adjustSaturation((segment.saturation * 100).toFloat().coerceIn(-100f, 100f)).build())
        if (segment.fade) {
          val lengthUs = ((segment.endMs - segment.startMs) * 1000).toLong()
          effects.add(object : RgbMatrix {
            override fun getMatrix(presentationTimeUs: Long, useHdr: Boolean): FloatArray {
              val gain = (minOf(presentationTimeUs, lengthUs - presentationTimeUs) / 250000f).coerceIn(0f, 1f)
              return floatArrayOf(gain,0f,0f,0f, 0f,gain,0f,0f, 0f,0f,gain,0f, 0f,0f,0f,1f)
            }
          })
        }
        if (options.width > 0 && options.height > 0) {
          effects.add(Presentation.createForWidthAndHeight(
            options.width, options.height, if (segment.crop) Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP else Presentation.LAYOUT_SCALE_TO_FIT
          ))
        }
        if (options.maxFrameRate in 1..60) {
          effects.add(FrameDropEffect.createDefaultFrameDropEffect(options.maxFrameRate.toFloat()))
        }
        val audio: List<AudioProcessor> = if (options.cameraVolume >= 1.0) emptyList() else listOf(
          ToInt16PcmAudioProcessor(),
          GainProcessor(DefaultGainProvider.Builder(options.cameraVolume.coerceIn(0.0, 1.0).toFloat()).build()),
        )
        val builder = EditedMediaItem.Builder(mediaItem).setEffects(Effects(audio, effects))
        if (options.reverse) builder.setRemoveAudio(true)
        if (segment.photo) builder.setFrameRate(options.maxFrameRate.takeIf { it in 1..60 } ?: 30)
        if (speed != 1.0) builder.setSpeed(object : SpeedProvider {
          override fun getSpeed(timeUs: Long): Float = speed.toFloat()
          override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
        })
        builder.build()
      }

      val sequence = if (options.reverse || segments.all { it.photo }) {
        EditedMediaItemSequence.withVideoFrom(editedItems)
      } else {
        EditedMediaItemSequence.withAudioAndVideoFrom(editedItems)
      }
      val builder = Composition.Builder(listOf(sequence))
      val timeline = mutableListOf<Effect>()
      if (options.effect == "Zoom" || options.effect == "Shake") {
        timeline.add(MatrixTransformation { timeUs ->
          val matrix = android.graphics.Matrix()
          if (options.effect == "Zoom") {
            val progress = 1f - kotlin.math.abs((timeUs % 4800000L) / 2400000f - 1f)
            val scale = 1f + 0.12f * progress
            matrix.setScale(scale, scale)
          } else {
            val offset = when ((timeUs % 520000L) / 60000L) {
              0L -> -6f
              1L -> 6f
              2L -> -4f
              3L -> 4f
              else -> 0f
            }
            matrix.setTranslate(offset / 180f, 0f)
          }
          matrix
        })
      }
      if (options.effect == "Glitch") {
        timeline.add(object : RgbMatrix {
          override fun getMatrix(presentationTimeUs: Long, useHdr: Boolean): FloatArray {
            val gain = when ((presentationTimeUs % 1080000L) / 70000L) {
              0L -> 0.35f
              2L -> 0.6f
              else -> 1f
            }
            return floatArrayOf(gain,0f,0f,0f, 0f,gain,0f,0f, 0f,0f,gain,0f, 0f,0f,0f,1f)
          }
        })
      }
      if (overlays.isNotEmpty()) timeline.add(OverlayEffect(overlays))
      if (timeline.isNotEmpty()) builder.setEffects(Effects(emptyList<AudioProcessor>(), timeline))
      composition = builder.build()
    } catch (error: Throwable) {
      promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not prepare the timeline.", error)
      return
    }
    val expectedDurationMs = (segments.sumOf { it.endMs - it.startMs } / speed).toLong()
    val outputFile = File(context.cacheDir, "esogram-video-export-${UUID.randomUUID()}.mp4")

    // Media3 Transformer must be created and started on the main looper.
    Handler(Looper.getMainLooper()).post {
      try {
        val transformer = Transformer.Builder(context)
          .apply {
            if (expectedDurationMs > 60000 && !options.reverse) {
              // Reserve space for audio and container overhead inside the 60 MiB upload budget.
              val bitrate = (450000000000L / expectedDurationMs - 160000L).coerceIn(480000L, 6000000L)
              val settings = VideoEncoderSettings.Builder().setBitrate(bitrate.toInt()).build()
              setEncoderFactory(DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(settings).build())
            }
          }
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              reverse?.close()
              if (!outputFile.exists() || outputFile.length() <= 0L) {
                outputFile.delete()
                promise.reject("ERR_VIDEO_EXPORT", "The exported video is empty.", null)
                return
              }
              val actualDurationMs = readDurationMs(context, outputFile) ?: expectedDurationMs
              promise.resolve(
                mapOf(
                  "uri" to Uri.fromFile(outputFile).toString(),
                  "durationMs" to actualDurationMs,
                )
              )
            }

            override fun onError(
              composition: Composition,
              exportResult: ExportResult,
              exportException: ExportException,
            ) {
              outputFile.delete()
              reverse?.close()
              val message = exportException.message ?: "Video export failed"
              promise.reject("ERR_VIDEO_EXPORT", "$message (${exportException.errorCodeName})", exportException)
            }
          })
          .build()

        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Throwable) {
        outputFile.delete()
        reverse?.close()
        promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not start video export.", error)
      }
    }
  }

  private class ReverseFrames(
    private val context: Context,
    private val segment: VideoSegmentOption
  ) : BitmapOverlay() {
    private var decoder: MediaMetadataRetriever? = null
    private lateinit var frame: Bitmap
    private lateinit var canvas: Canvas
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

    override fun configure(videoSize: Size) {
      frame = Bitmap.createBitmap(videoSize.width, videoSize.height, Bitmap.Config.ARGB_8888)
      canvas = Canvas(frame)
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
      val source = decoder ?: MediaMetadataRetriever().also {
        decoder = it
        it.setDataSource(context, Uri.parse(requireNotNull(segment.sourceUri)))
      }
      val time = maxOf((segment.startMs * 1000).toLong(), (segment.endMs * 1000).toLong() - presentationTimeUs - 1)
      val image = (if (android.os.Build.VERSION.SDK_INT >= 27) {
        source.getScaledFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST, frame.width, frame.height)
      } else source.getFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST))
        ?: error("Could not read a reverse frame")
      frame.eraseColor(android.graphics.Color.BLACK)
      val scale = minOf(frame.width.toFloat() / image.width, frame.height.toFloat() / image.height)
      val w = (image.width * scale).toInt()
      val h = (image.height * scale).toInt()
      val x = (frame.width - w) / 2
      val y = (frame.height - h) / 2
      canvas.drawBitmap(image, null, Rect(x, y, x + w, y + h), paint)
      image.recycle()
      return frame
    }

    fun close() { runCatching { decoder?.release() } }
  }

  // Use one texture regardless of the number of captions. Only retain
  // decoded images while they are visible on the timeline.
  private class TimedBitmapOverlay(
    private val context: Context,
    private val layers: List<VideoOverlayOption>,
  ) : BitmapOverlay() {
    private val cache = mutableMapOf<String, Bitmap>()
    private val frame = Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888)
    private val canvas = Canvas(frame)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val bounds = Rect(0, 0, frame.width, frame.height)
    private var settings: OverlaySettings = StaticOverlaySettings.Builder().build()

    override fun configure(videoSize: Size) {
      settings = StaticOverlaySettings.Builder()
        .setScale(videoSize.width.toFloat() / frame.width, videoSize.height.toFloat() / frame.height)
        .build()
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
      val ms = presentationTimeUs / 1000.0
      val visible = layers.filter { ms >= it.startMs && ms < it.endMs }
      cache.keys.retainAll(visible.map { it.imageUri }.toSet())
      frame.eraseColor(0)
      for (layer in visible) {
        val bitmap = cache.getOrPut(layer.imageUri) {
          decodeBitmap(context, layer.imageUri) ?: error("Could not read an overlay image.")
        }
        val phase = ((ms - layer.startMs) % 1000).toFloat()
        val progress = minOf(1f, phase / 420f, (1000f - phase) / 420f)
        canvas.save()
        var alpha = layer.opacity.coerceIn(0.0, 1.0).toFloat()
        when (layer.animation) {
          "Fade In" -> alpha *= 0.25f + 0.75f * progress
          "Slide" -> canvas.translate(-24f * (1 - progress), 0f)
          "Bounce" -> canvas.translate(0f, -10f * progress)
          "Pop" -> {
            val scale = 0.85f + 0.23f * progress
            canvas.scale(scale, scale, layer.anchorX.toFloat() * frame.width, layer.anchorY.toFloat() * frame.height)
          }
        }
        paint.alpha = (alpha * 255).toInt()
        canvas.drawBitmap(bitmap, null, bounds, paint)
        canvas.restore()
      }
      return frame
    }

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings = settings
  }

  private fun decodeBitmap(context: Context, uri: String): Bitmap? {
    val parsed = try {
      Uri.parse(uri)
    } catch (_: Throwable) {
      null
    }
    if (parsed != null && parsed.scheme == "file") {
      val path = parsed.path ?: return null
      return BitmapFactory.decodeFile(path)
    }
    if (parsed != null && parsed.scheme != null) {
      return runCatching {
        val stream: InputStream? = context.contentResolver.openInputStream(parsed)
        stream?.use { BitmapFactory.decodeStream(it) }
      }.getOrNull()
    }
    return BitmapFactory.decodeFile(uri)
  }

  private fun readDurationMs(context: Context, file: File): Long? {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(context, Uri.fromFile(file))
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
    } catch (_: Throwable) {
      null
    } finally {
      runCatching { retriever.release() }
    }
  }
}
