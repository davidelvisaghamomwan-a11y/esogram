package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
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
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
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
    val bitmapCache = HashMap<String, Bitmap>()
    try {
      options.overlays.orEmpty().forEach { overlay ->
        if (overlay.imageUri.isBlank()) return@forEach
        val startMs = overlay.startMs.coerceAtLeast(0.0)
        val endMs = overlay.endMs
        if (endMs <= startMs) return@forEach
        val bitmap = bitmapCache.getOrPut(overlay.imageUri) {
          decodeBitmap(context, overlay.imageUri)
            ?: throw IllegalStateException("Could not read an overlay image.")
        }
        overlays.add(
          TimedBitmapOverlay(
            bitmap = bitmap,
            startUs = (startMs * 1000.0).toLong(),
            endUs = (endMs * 1000.0).toLong(),
            opacity = overlay.opacity.coerceIn(0.0, 1.0).toFloat(),
          )
        )
      }
    } catch (error: Throwable) {
      promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not read an overlay image.", error)
      return
    }

    val composition: Composition
    try {
      val editedItems = segments.map { segment ->
        val mediaItem = MediaItem.Builder()
          .setUri(Uri.parse(segment.sourceUri ?: requireNotNull(videoUri)))
          .setClippingConfiguration(
            MediaItem.ClippingConfiguration.Builder()
              .setStartPositionMs(segment.startMs.toLong())
              .setEndPositionMs(segment.endMs.toLong())
              .build()
          )
          .build()
        val effects = mutableListOf<Effect>()
        if (options.width > 0 && options.height > 0) {
          effects.add(Presentation.createForWidthAndHeight(
            options.width, options.height, Presentation.LAYOUT_SCALE_TO_FIT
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
        if (speed != 1.0) builder.setSpeed(object : SpeedProvider {
          override fun getSpeed(timeUs: Long): Float = speed.toFloat()
          override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
        })
        builder.build()
      }

      val sequence = EditedMediaItemSequence.withAudioAndVideoFrom(editedItems)
      val builder = Composition.Builder(listOf(sequence))
      if (overlays.isNotEmpty()) {
        builder.setEffects(Effects(emptyList<AudioProcessor>(), listOf(OverlayEffect(overlays))))
      }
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
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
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
              val message = exportException.message ?: "Video export failed"
              promise.reject("ERR_VIDEO_EXPORT", "$message (${exportException.errorCodeName})", exportException)
            }
          })
          .build()

        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Throwable) {
        outputFile.delete()
        promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not start video export.", error)
      }
    }
  }

  private class TimedBitmapOverlay(
    private val bitmap: Bitmap,
    private val startUs: Long,
    private val endUs: Long,
    private val opacity: Float,
  ) : BitmapOverlay() {
    private var scaleX = 1f
    private var scaleY = 1f

    override fun configure(videoSize: Size) {
      if (videoSize.width > 0 && videoSize.height > 0 && bitmap.width > 0 && bitmap.height > 0) {
        scaleX = videoSize.width.toFloat() / bitmap.width.toFloat()
        scaleY = videoSize.height.toFloat() / bitmap.height.toFloat()
      }
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
      val visible = presentationTimeUs >= startUs && presentationTimeUs < endUs
      return StaticOverlaySettings.Builder()
        .setAlphaScale(if (visible) opacity else 0f)
        .setScale(scaleX, scaleY)
        .build()
    }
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
