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

struct VideoExportOptions: Record {
  @Field var segments: [VideoSegmentOption] = []
  @Field var overlays: [VideoOverlayOption] = []
  @Field var muted: Bool = false
  @Field var musicUri: String = ""
  @Field var musicStartMs: Double = 0
  @Field var musicDurationMs: Double = 0
  @Field var musicVolume: Double = 1
}
