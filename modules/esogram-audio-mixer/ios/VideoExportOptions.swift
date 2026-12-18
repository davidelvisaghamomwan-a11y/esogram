import ExpoModulesCore

struct VideoSegmentOption: Record {
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var speed: Double = 1
}

struct VideoOverlayKeyframeOption: Record {
  @Field var timeMs: Double = 0
  @Field var x: Double? = nil
  @Field var y: Double? = nil
  @Field var scale: Double? = nil
  @Field var rotation: Double? = nil
  @Field var opacity: Double? = nil
  @Field var easing: String = "linear"
}

struct VideoOverlayOption: Record {
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var opacity: Double = 1
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var width: Double = 0
  @Field var height: Double = 0
  @Field var scale: Double = 1
  @Field var rotation: Double = 0
  @Field var keyframes: [VideoOverlayKeyframeOption] = []
}

struct VideoTransitionOption: Record {
  @Field var atMs: Double = 0
  @Field var durationMs: Double = 0
  @Field var style: String = "fade-black"
}

struct VideoAudioTrackOption: Record {
  @Field var id: String = ""
  @Field var uri: String = ""
  @Field var startAtMs: Double = 0
  @Field var sourceStartMs: Double = 0
  @Field var sourceEndMs: Double = 0
  @Field var volume: Double = 1
}

struct VideoExportOptions: Record {
  @Field var segments: [VideoSegmentOption] = []
  @Field var overlays: [VideoOverlayOption] = []
  @Field var muted: Bool = false
  @Field var audioTracks: [VideoAudioTrackOption] = []
  @Field var transitions: [VideoTransitionOption] = []
  @Field var musicUri: String = ""
  @Field var musicStartMs: Double = 0
  @Field var musicDurationMs: Double = 0
  @Field var musicVolume: Double = 1
}
