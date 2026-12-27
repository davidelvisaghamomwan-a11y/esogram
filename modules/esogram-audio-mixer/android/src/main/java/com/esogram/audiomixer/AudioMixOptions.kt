package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class AudioMixOptions : Record {
  @Field var musicStartMs: Double = 0.0
  @Field var musicDelayMs: Double = 0.0
  @Field var musicDurationMs: Double = 0.0
  @Field var loopMusic: Boolean = false
  @Field var sourceIsPhoto: Boolean = false
  @Field var videoDurationMs: Double = 0.0
  @Field var videoVolume: Double = 1.0
  @Field var musicDucking: MusicDuckingWindow? = null
  @Field var musicVolume: Double = 1.0
  @Field var musicFadeInMs: Double = 0.0
  @Field var musicFadeOutMs: Double = 0.0
}

class MusicDuckingWindow : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var gain: Double = 1.0
}
