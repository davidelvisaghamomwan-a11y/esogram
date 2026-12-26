package com.esogram.audiomixer

import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.util.UnstableApi

/** Shift the original clip's pitch without intentionally changing playback speed. */
@androidx.annotation.OptIn(UnstableApi::class)
internal fun voicePitchProcessor(pitch: Double): SonicAudioProcessor {
  require(pitch.isFinite() && pitch in 0.5..2.0)
  return SonicAudioProcessor().apply { setPitch(pitch.toFloat()) }
}
