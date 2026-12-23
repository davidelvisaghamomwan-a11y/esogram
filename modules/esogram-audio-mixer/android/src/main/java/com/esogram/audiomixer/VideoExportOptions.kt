package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class VideoSegmentOption : Record {
  @Field var still: Boolean = false
  @Field var sourceUri: String? = null
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
}

class VideoOverlayOption : Record {
  @Field var pulsePeriodMs: Double = 0.0
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var opacity: Double = 1.0
  @Field var fadeInMs: Double = 0.0
  @Field var fadeOutMs: Double = 0.0
}

class VideoExportOptions : Record {
  @Field var segments: List<VideoSegmentOption>? = null
  @Field var overlays: List<VideoOverlayOption>? = null
  @Field var speed: Double = 1.0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var maxFrameRate: Int = 0
  @Field var cameraVolume: Double = 1.0
  @Field var videoScale: Double = 1.0
  @Field var videoOffsetX: Double = 0.0
  @Field var videoOffsetY: Double = 0.0
}
