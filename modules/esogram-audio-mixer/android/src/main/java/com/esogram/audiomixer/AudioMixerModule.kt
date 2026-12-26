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

    AsyncFunction("readAudioEnvelope") Coroutine { source: String, startMs: Double, durationMs: Double ->
      withContext(Dispatchers.IO) { AudioEnvelope.read(context, source, startMs, durationMs) }
    }

    Function("supportsMusicDucking") { true }

    AsyncFunction("mix") { videoUri: String, musicUri: String, options: AudioMixOptions, promise: Promise ->
      AudioMixer.mix(context, videoUri, musicUri, options, promise)
    }

    Function("supportsVideoAdjustments") { true }
    Function("supportsVideoDetailAdjustments") { true }
    Function("supportsSegmentPlaybackSpeed") { true }
    // Debug builds allow device verification; release builds stay gated.
    Function("supportsVideoLayers") { BuildConfig.DEBUG }
    // Enable only after real device playback and export timing are verified.
    Function("supportsSpeedCurve") { false }
    // Keep gated until pitch preview and audio/video export are tested on a device.
    Function("supportsVoicePitch") { false }
    // Enable only after preview and processed exports have been tested on a device.
    Function("supportsVoiceFilter") { false }
    // The preview remains disabled until playback and lifecycle are verified on a device.
    Function("supportsVoiceFilterPreview") { false }
    View(VoicePreviewView::class) {
      Events("onStatus")
      Prop("sourceUri") { view: VoicePreviewView, value: String? -> view.sourceUri = value }
      Prop("effect") { view: VoicePreviewView, value: String -> view.effect = value }
      Prop("startMs") { view: VoicePreviewView, value: Double -> view.startMs = value }
      Prop("endMs") { view: VoicePreviewView, value: Double -> view.endMs = value }
      Prop("seekMs") { view: VoicePreviewView, value: Double -> view.seekMs = value }
      Prop("seekToken") { view: VoicePreviewView, value: Int -> view.seekToken = value }
      Prop("revision") { view: VoicePreviewView, value: Int -> view.revision = value }
      Prop("playing") { view: VoicePreviewView, value: Boolean -> view.playing = value }
      OnViewDidUpdateProps { view -> view.updatePreview() }
      OnViewDestroys { view -> view.releasePreview() }
    }
    // Keep gated until the live preview and device export have been verified.
    Function("supportsFourEffect") { false }
    // Preview and export remain gated until verified with a real Android video.
    Function("supportsMotionBlur") { false }
    AsyncFunction("setMotionBlurPreview") Coroutine { videoPlayer: VideoPlayer, strength: Double ->
      require(strength.isFinite() && strength in 0.0..1.0) { "Invalid motion blur strength." }
      withContext(Dispatchers.Main) {
        videoPlayer.player.setVideoEffects(if (strength > 0.0) listOf(MotionBlurVideoEffect(strength.toFloat())) else emptyList())
      }
    }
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
    Function("supportsVideoBackground") { true }
    Function("supportsNoiseReduction") { true }
    AsyncFunction("setVideoBackgroundPreview") Coroutine { videoPlayer: VideoPlayer, backgroundUri: String? ->
      backgroundUri?.let {
        val uri = Uri.parse(it)
        require(uri.scheme == "file" || uri.scheme == "content") { "Choose a local photo as the video background." }
      }
      withContext(Dispatchers.Main) {
        val effects = if (backgroundUri == null) emptyList()
        else listOf(PersonBackgroundVideoEffect(context.applicationContext, backgroundUri))
        videoPlayer.player.setVideoEffects(effects)
      }
    }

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
