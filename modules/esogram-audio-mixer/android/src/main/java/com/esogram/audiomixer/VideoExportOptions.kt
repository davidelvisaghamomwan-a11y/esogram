package com.esogram.audiomixer

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class VideoSpeedChangeOption : Record {
  /** Milliseconds from the beginning of the clipped source. */
  @Field var offsetMs: Double = 0.0
  @Field var speed: Double = 1.0
}

class VideoSegmentOption : Record {
  @Field var still: Boolean = false
  @Field var sourceUri: String? = null
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var playbackSpeed: Double? = null
  @Field var speedCurve: List<VideoSpeedChangeOption>? = null
  /** Play this source range backward. Original audio is muted while reversed. */
  @Field var reverse: Boolean = false
  /** Original-audio level for this clip only, from zero to one. */
  @Field var volume: Double? = null
  @Field var voicePitch: Double? = null
  @Field var voiceFilter: String? = null
  /** Per-clip motion trail strength from zero to one. */
  @Field var motionBlur: Double? = null
  /** Mirror this clip left to right or top to bottom. */
  @Field var flipHorizontal: Boolean = false
  @Field var flipVertical: Boolean = false
  @Field var backgroundImageUri: String? = null
  /** Local video used behind the person. */
  @Field var backgroundVideoUri: String? = null
  /** Person size and position over the green-screen background. */
  @Field var backgroundScale: Double? = null
  @Field var backgroundX: Double? = null
  @Field var backgroundY: Double? = null
  /** Original-audio noise reduction strength from zero to one. */
  @Field var noiseReduction: Double? = null
  @Field var colorMatrix: List<Double>? = null
  @Field var detail: VideoDetailOptions? = null
}

class VideoOverlayFrameOption : Record {
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
}

class VideoOverlayOption : Record {
  @Field var pulsePeriodMs: Double = 0.0
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var frames: List<VideoOverlayFrameOption>? = null
  @Field var opacity: Double = 1.0
  @Field var fadeInMs: Double = 0.0
  @Field var fadeOutMs: Double = 0.0
}

class VideoLayerOption : Record {
  @Field var uri: String = ""
  /** True when the layer is a still photo. */
  @Field var isPhoto: Boolean = false
  @Field var sourceStartMs: Double = 0.0
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var width: Double = 0.0
  @Field var height: Double = 0.0
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var scale: Double = 1.0
  @Field var rotation: Double = 0.0
}

class VideoDetailOptions : Record {
  @Field var sharpen: Double = 0.0
  @Field var vignette: Double = 0.0
  @Field var grain: Double = 0.0
}

/** A Four effect window in the finished timeline, expressed in milliseconds. */
class FourEffectWindow : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var strength: Double = 1.0
}

class ClipAnimationOption : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var type: String = "None"
}

class VideoExportOptions : Record {
  @Field var segments: List<VideoSegmentOption>? = null
  @Field var overlays: List<VideoOverlayOption>? = null
  @Field var videoLayers: List<VideoLayerOption>? = null
  /** Optional placement for the base sequence inside the output frame (for side-by-side layouts). */
  @Field var baseLayer: VideoLayerOption? = null
  @Field var speed: Double = 1.0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var maxFrameRate: Int = 0
  @Field var cameraVolume: Double = 1.0
  @Field var colorMatrix: List<Double>? = null
  @Field var detail: VideoDetailOptions? = null
  @Field var videoScale: Double = 1.0
  @Field var videoOffsetX: Double = 0.0
  @Field var videoOffsetY: Double = 0.0
  /** Output timeline times in ms where a punch-zoom transition peaks. */
  @Field var punchZoomCentersMs: List<Double>? = null
  /** Full width of each punch-zoom window in ms. */
  @Field var punchZoomDurationMs: Double = 0.0
  @Field var magicZoomCentersMs: List<Double>? = null
  @Field var magicZoomStrength: Double = 0.0
  @Field var magicDriftStrength: Double = 0.0
  @Field var fourEffectWindows: List<FourEffectWindow>? = null
  @Field var clipAnimations: List<ClipAnimationOption>? = null
}
