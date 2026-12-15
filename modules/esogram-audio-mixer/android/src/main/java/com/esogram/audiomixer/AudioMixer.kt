package com.esogram.audiomixer

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.audio.DefaultGainProvider
import androidx.media3.common.audio.GainProcessor
import androidx.media3.common.audio.ToInt16PcmAudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import java.io.File
import kotlin.math.max
import kotlin.math.min

@androidx.annotation.OptIn(UnstableApi::class)
object AudioMixer {
  fun mix(
    context: Context,
    videoUri: String,
    musicUri: String,
    options: AudioMixOptions,
    promise: Promise,
  ) {
    val sourceStartMs = max(0L, options.musicStartMs.toLong())
    val requestedDurationMs = options.musicDurationMs.toLong()
    val timelineStartMs = max(0L, options.timelineStartMs.toLong())
    val videoDurationMs = options.videoDurationMs.toLong()

    if (sourceStartMs < 0L || requestedDurationMs <= 0L || videoDurationMs <= 0L || timelineStartMs >= videoDurationMs) {
      promise.reject("ERR_AUDIO_MIX", "Invalid soundtrack trim or video duration", null)
      return
    }

    val sourceDurationMs = readDurationMs(context, musicUri)
    val availableMusicMs = sourceDurationMs?.let { max(0L, it - sourceStartMs) } ?: requestedDurationMs
    val remainingVideoMs = max(0L, videoDurationMs - timelineStartMs)
    val clipDurationMs = min(requestedDurationMs, min(availableMusicMs, remainingVideoMs))
    if (clipDurationMs <= 0L) {
      promise.reject("ERR_AUDIO_MIX", "The selected music clip is outside the track duration", null)
      return
    }

    val videoItem = MediaItem.Builder().setUri(Uri.parse(videoUri)).build()
    val musicItem = MediaItem.Builder()
      .setUri(Uri.parse(musicUri))
      .setClippingConfiguration(
        MediaItem.ClippingConfiguration.Builder()
          .setStartPositionMs(sourceStartMs)
          .setEndPositionMs(sourceStartMs + clipDurationMs)
          .build()
      )
      .build()

    val videoAudioEffects = audioEffects(options.videoVolume)
    val musicAudioEffects = audioEffects(options.musicVolume)

    // The video sequence supplies the picture and original camera audio. The
    // separate audio-only sequence overlaps it, so Media3 mixes both tracks.
    val videoEdited = EditedMediaItem.Builder(videoItem)
      .setEffects(Effects(videoAudioEffects, emptyList()))
      .build()
    val musicEdited = EditedMediaItem.Builder(musicItem)
      .setRemoveVideo(true)
      .setEffects(Effects(musicAudioEffects, emptyList()))
      .build()

    val composition = Composition.Builder(
      listOf(
        EditedMediaItemSequence.withAudioAndVideoFrom(listOf(videoEdited)),
        EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
          .apply {
            if (timelineStartMs > 0L) addGap(timelineStartMs * 1000L)
            addItem(musicEdited)
          }
          .build(),
      )
    ).build()

    val outputFile = File(context.cacheDir, "esogram-audio-mix-${System.currentTimeMillis()}.mp4")

    // Media3 Transformer must be created and started on the main looper.
    Handler(Looper.getMainLooper()).post {
      val transformer = Transformer.Builder(context)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            if (!outputFile.exists() || outputFile.length() <= 0L) {
              promise.reject("ERR_AUDIO_MIX", "The mixed video export is empty", null)
              return
            }
            promise.resolve(
              mapOf(
                "uri" to Uri.fromFile(outputFile).toString(),
                "durationMs" to videoDurationMs,
              )
            )
          }

          override fun onError(
            composition: Composition,
            exportResult: ExportResult,
            exportException: ExportException,
          ) {
            outputFile.delete()
            val message = exportException.message ?: "Audio mixing failed"
            promise.reject("ERR_AUDIO_MIX", "$message (${exportException.errorCodeName})", exportException)
          }
        })
        .build()

      try {
        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Throwable) {
        outputFile.delete()
        promise.reject("ERR_AUDIO_MIX", error.message ?: "Could not start audio mix", error)
      }
    }
  }

  private fun audioEffects(volume: Double): List<AudioProcessor> {
    // Transformer compositions require every audio sequence to output 16-bit
    // PCM with the same channel count. Normalize mono, stereo and surround
    // inputs to stereo before the two sequences are mixed.
    val channelMixer = ChannelMixingAudioProcessor()
    for (inputChannels in 1..6) {
      channelMixer.putChannelMixingMatrix(
        ChannelMixingMatrix.createForConstantPower(inputChannels, 2)
      )
    }
    return listOf(
      ToInt16PcmAudioProcessor(),
      channelMixer,
      GainProcessor(DefaultGainProvider.Builder(volume.coerceIn(0.0, 1.0).toFloat()).build()),
    )
  }

  private fun readDurationMs(context: Context, uri: String): Long? {
    val retriever = MediaMetadataRetriever()
    return try {
      val parsed = Uri.parse(uri)
      if (parsed.scheme == "http" || parsed.scheme == "https") {
        retriever.setDataSource(uri, emptyMap())
      } else {
        retriever.setDataSource(context, parsed)
      }
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
    } catch (_: Throwable) {
      null
    } finally {
      runCatching { retriever.release() }
    }
  }
}
