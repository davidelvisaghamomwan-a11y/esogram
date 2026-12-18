import ExpoModulesCore

struct VideoSegmentOption: Record {
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var speed: Double = 1
}

struct VideoOverlayOption: Record {
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var opacity: Double = 1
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
