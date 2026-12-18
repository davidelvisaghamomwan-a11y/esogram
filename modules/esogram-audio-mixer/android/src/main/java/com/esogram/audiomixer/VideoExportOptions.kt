package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class VideoSegmentOption : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var speed: Double = 1.0
}

class VideoOverlayKeyframeOption : Record {
  @Field var timeMs: Double = 0.0
  @Field var x: Double? = null
  @Field var y: Double? = null
  @Field var scale: Double? = null
  @Field var rotation: Double? = null
  @Field var opacity: Double? = null
  @Field var easing: String = "linear"
}

class VideoOverlayOption : Record {
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var opacity: Double = 1.0
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var width: Double = 0.0
  @Field var height: Double = 0.0
  @Field var scale: Double = 1.0
  @Field var rotation: Double = 0.0
  @Field var keyframes: List<VideoOverlayKeyframeOption>? = null
}

class VideoTransitionOption : Record {
  @Field var atMs: Double = 0.0
  @Field var durationMs: Double = 0.0
  @Field var style: String = "fade-black"
}

class VideoAudioTrackOption : Record {
  @Field var id: String = ""
  @Field var uri: String = ""
  @Field var startAtMs: Double = 0.0
  @Field var sourceStartMs: Double = 0.0
  @Field var sourceEndMs: Double = 0.0
  @Field var volume: Double = 1.0
}

class VideoExportOptions : Record {
  @Field var segments: List<VideoSegmentOption>? = null
  @Field var overlays: List<VideoOverlayOption>? = null
  @Field var muted: Boolean = false
  @Field var audioTracks: List<VideoAudioTrackOption>? = null
  @Field var transitions: List<VideoTransitionOption>? = null
  @Field var musicUri: String = ""
  @Field var musicStartMs: Double = 0.0
  @Field var musicDurationMs: Double = 0.0
  @Field var musicVolume: Double = 1.0
}
