package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class VideoSegmentOption : Record {
  @Field var rotation: Int = 0
  @Field var crop: Boolean = false
  @Field var brightness: Double = 0.0
  @Field var contrast: Double = 0.0
  @Field var saturation: Double = 0.0
  @Field var fade: Boolean = false
  @Field var photo: Boolean = false
  @Field var sourceUri: String? = null
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
}

class VideoOverlayOption : Record {
  @Field var animation: String = "None"
  @Field var anchorX: Double = 0.5
  @Field var anchorY: Double = 0.5
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var opacity: Double = 1.0
}

class VideoExportOptions : Record {
  @Field var effect: String = "Normal"
  @Field var reverse: Boolean = false
  @Field var segments: List<VideoSegmentOption>? = null
  @Field var overlays: List<VideoOverlayOption>? = null
  @Field var speed: Double = 1.0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var maxFrameRate: Int = 0
  @Field var cameraVolume: Double = 1.0
}
