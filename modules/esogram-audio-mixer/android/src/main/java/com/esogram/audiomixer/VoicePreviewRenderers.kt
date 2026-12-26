package com.esogram.audiomixer

import android.content.Context
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ToInt16PcmAudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioOffloadSupport
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink

/** A fresh audio chain is needed for every preview player and selected effect. */
@androidx.annotation.OptIn(UnstableApi::class)
@Suppress("DEPRECATION")
internal fun voicePreviewAudioSink(effect: String): AudioSink {
  require(effect in setOf("original", "robot", "megaphone", "echo", "vibrato"))
  val processors = mutableListOf<AudioProcessor>(ToInt16PcmAudioProcessor())
  if (effect != "original") processors.add(VoiceFilterProcessor(effect))

  // The no-context Media3 1.9 builder uses PCM-only capabilities. Encoded
  // passthrough and float output would bypass the voice processor.
  return DefaultAudioSink.Builder()
    .setEnableFloatOutput(false)
    .setAudioOffloadSupportProvider { _, _ -> AudioOffloadSupport.DEFAULT_UNSUPPORTED }
    .setAudioProcessors(processors.toTypedArray())
    .build()
}

/** Keeps video and filtered audio on the same ExoPlayer clock. */
@androidx.annotation.OptIn(UnstableApi::class)
internal fun voicePreviewRenderers(context: Context, effect: String): DefaultRenderersFactory {
  require(effect in setOf("original", "robot", "megaphone", "echo", "vibrato"))
  return object : DefaultRenderersFactory(context) {
    override fun buildAudioSink(
      context: Context,
      enableFloatOutput: Boolean,
      enableAudioOutputPlaybackParams: Boolean,
    ): AudioSink = voicePreviewAudioSink(effect)
  }.setEnableDecoderFallback(true)
}
