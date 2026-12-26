package com.esogram.audiomixer

import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.video.player.VideoPlayer

@androidx.annotation.OptIn(UnstableApi::class)
class AudioMixerModule : Module() {
  private val reelPrefetch = ReelHeadPrefetch()

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("EsogramAudioMixer")

    Function("reserveReelHeadPrefetch") { reelPrefetch.reserve() }
    Function("cancelReelHeadPrefetch") { id: String -> reelPrefetch.cancel(id) }
    AsyncFunction("cacheReelHead") Coroutine { id: String, url: String, headBytes: Int, headers: Map<String, String> ->
      withContext(Dispatchers.IO) { reelPrefetch.cache(id, url, headBytes, headers) }
    }

    AsyncFunction("hasAudioTrack") { videoUri: String ->
      val extractor = MediaExtractor()
      try {
        extractor.setDataSource(context, Uri.parse(videoUri), null)
        (0 until extractor.trackCount).any { index ->
          extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        }
      } finally {
        extractor.release()
      }
    }

    Function("supportsMusicDucking") { true }

    AsyncFunction("mix") { videoUri: String, musicUri: String, options: AudioMixOptions, promise: Promise ->
      AudioMixer.mix(context, videoUri, musicUri, options, promise)
    }

    Function("supportsVideoAdjustments") { true }
    Function("supportsVideoDetailAdjustments") { true }
    Function("supportsSegmentPlaybackSpeed") { true }
    // Enable only after real device playback and export timing are verified.
    Function("supportsSpeedCurve") { false }
    // Keep gated until pitch preview and audio/video export are tested on a device.
    Function("supportsVoicePitch") { false }
    // Enable only after preview and processed exports have been tested on a device.
    Function("supportsVoiceFilter") { false }
    // Keep gated until the live preview and device export have been verified.
    Function("supportsFourEffect") { false }
    AsyncFunction("setFourEffectPreview") Coroutine { videoPlayer: VideoPlayer, strength: Double ->
      require(strength.isFinite() && strength in 0.0..1.0) { "Invalid Four effect strength." }
      withContext(Dispatchers.Main) {
        val windows = if (strength > 0.0) listOf(FourEffectWindow().apply {
          startMs = 0.0
          endMs = Long.MAX_VALUE.toDouble() / 1000.0
          this.strength = strength
        }) else emptyList()
        videoPlayer.player.setVideoEffects(if (windows.isEmpty()) emptyList() else listOf(FourVideoEffect(windows)))
      }
    }
    // Keep this gated until the camera and encoder have been verified on a device.
    Function("supportsVideoBackground") { false }

    AsyncFunction("createPersonMask") { imageUri: String, promise: Promise ->
      PersonMask.create(context, imageUri, promise)
    }

    AsyncFunction("compositePersonPhoto") Coroutine { foreground: String, background: String, mask: String ->
      withContext(Dispatchers.IO) { PersonPhotoCompositor.compose(context, foreground, background, mask) }
    }

    AsyncFunction("compositePersonPhotoWithTransform") Coroutine { foreground: String, background: String, mask: String, scale: Double, x: Double, y: Double ->
      withContext(Dispatchers.IO) {
        PersonPhotoCompositor.compose(context, foreground, background, mask, PersonTransform(scale.toFloat(), x.toFloat(), y.toFloat()))
      }
    }

    AsyncFunction("exportTimeline") { options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, null, options, promise)
    }

    AsyncFunction("exportVideo") { videoUri: String, options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, videoUri, options, promise)
    }
  }
}
