package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class VideoSegmentOption : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var speed: Double = 1.0
}

class VideoOverlayOption : Record {
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var opacity: Double = 1.0
}

class VideoExportOptions : Record {
  @Field var segments: List<VideoSegmentOption>? = null
  @Field var overlays: List<VideoOverlayOption>? = null
  @Field var muted: Boolean = false
}
