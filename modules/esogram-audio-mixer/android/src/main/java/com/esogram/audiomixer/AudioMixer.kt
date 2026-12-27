package com.esogram.audiomixer

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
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
    val videoDurationMs = options.videoDurationMs.toLong()

    if (sourceStartMs < 0L || requestedDurationMs <= 0L || videoDurationMs <= 0L) {
      promise.reject("ERR_AUDIO_MIX", "Invalid soundtrack trim or video duration", null)
      return
    }
    if (!options.musicFadeInMs.isFinite() || !options.musicFadeOutMs.isFinite() ||
      options.musicFadeInMs < 0.0 || options.musicFadeOutMs < 0.0 ||
      options.musicFadeInMs > 10000.0 || options.musicFadeOutMs > 10000.0) {
      promise.reject("ERR_AUDIO_MIX", "Invalid music fade", null)
      return
    }

    val sourceDurationMs = readDurationMs(context, musicUri)
    val availableMusicMs = sourceDurationMs?.let { max(0L, it - sourceStartMs) } ?: requestedDurationMs
    val delayMs = options.musicDelayMs.toLong().coerceIn(0L, videoDurationMs)
    val clipDurationMs = min(requestedDurationMs, min(availableMusicMs, videoDurationMs - delayMs))
    if (clipDurationMs <= 0L) {
      promise.reject("ERR_AUDIO_MIX", "The selected music clip is outside the track duration", null)
      return
    }

    val videoItemBuilder = MediaItem.Builder().setUri(Uri.parse(videoUri))
    if (options.sourceIsPhoto) videoItemBuilder.setImageDurationMs(videoDurationMs)
    val videoItem = videoItemBuilder.build()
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
    val fadeInMs = options.musicFadeInMs.toLong()
    val fadeOutMs = options.musicFadeOutMs.toLong()
    val duck = options.musicDucking?.takeIf {
      it.startMs.isFinite() && it.endMs.isFinite() && it.gain.isFinite() &&
        it.endMs > max(0L, it.startMs.toLong())
    }

    // The video sequence supplies the picture and original camera audio. The
    // separate audio-only sequence overlaps it, so Media3 mixes both tracks.
    val videoEditedBuilder = EditedMediaItem.Builder(videoItem)
    if (options.sourceIsPhoto) {
      videoEditedBuilder.setFrameRate(30)
    } else {
      videoEditedBuilder.setEffects(Effects(videoAudioEffects, emptyList()))
    }
    val videoEdited = videoEditedBuilder.build()
    fun musicAt(timelineMs: Long) = EditedMediaItem.Builder(
      if (videoDurationMs - timelineMs >= clipDurationMs) musicItem else musicItem.buildUpon()
        .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
          .setStartPositionMs(sourceStartMs)
          .setEndPositionMs(sourceStartMs + videoDurationMs - timelineMs).build())
        .build()
    )
      .setRemoveVideo(true)
      .setEffects(Effects(audioEffects(options.musicVolume, duck, timelineMs, fadeInMs, fadeOutMs, videoDurationMs), emptyList()))
      .build()

    val visualSequence = if (options.sourceIsPhoto) {
      EditedMediaItemSequence.withVideoFrom(listOf(videoEdited))
    } else {
      EditedMediaItemSequence.withAudioAndVideoFrom(listOf(videoEdited))
    }
    val musicSequenceBuilder = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
    if (delayMs > 0L) musicSequenceBuilder.addGap(delayMs * 1000L)
    musicSequenceBuilder.addItem(musicAt(delayMs))
    val loopMusic = options.loopMusic && clipDurationMs < videoDurationMs - delayMs
    if (loopMusic && duck != null) {
      // Gain processors are reset for each source item. Offset each repeat so
      // the envelope follows the output timeline rather than the music loop.
      var offsetMs = delayMs + clipDurationMs
      while (offsetMs < videoDurationMs) {
        musicSequenceBuilder.addItem(musicAt(offsetMs))
        offsetMs += clipDurationMs
      }
    }
    val musicSequence = musicSequenceBuilder.setIsLooping(loopMusic && duck == null).build()
    val composition = Composition.Builder(listOf(visualSequence, musicSequence)).build()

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

  private fun audioEffects(
    volume: Double,
    duck: MusicDuckingWindow? = null,
    timelineMs: Long = 0L,
    fadeInMs: Long = 0L,
    fadeOutMs: Long = 0L,
    videoDurationMs: Long = 0L,
  ) = listOf(
    ToInt16PcmAudioProcessor(),
    GainProcessor(if (duck == null && fadeInMs <= 0L && fadeOutMs <= 0L) {
      DefaultGainProvider.Builder(volume.coerceIn(0.0, 1.0).toFloat()).build()
    } else object : GainProcessor.GainProvider {
      val gain = volume.coerceIn(0.0, 1.0).toDouble()

      override fun getGainFactorAtSamplePosition(samplePosition: Long, sampleRate: Int): Float {
        val position = timelineMs + samplePosition * 1000.0 / sampleRate
        var factor = gain
        if (duck != null && position >= duck.startMs && position < duck.endMs) {
          factor *= duck.gain.coerceIn(0.0, 1.0)
        }
        if (fadeInMs > 0L) {
          factor *= (position / fadeInMs.toDouble()).coerceIn(0.0, 1.0)
        }
        if (fadeOutMs > 0L && videoDurationMs > 0L) {
          factor *= ((videoDurationMs - position) / fadeOutMs.toDouble()).coerceIn(0.0, 1.0)
        }
        return factor.toFloat()
      }

      override fun isUnityUntil(samplePosition: Long, sampleRate: Int): Long = C.TIME_UNSET
    }),
  )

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
