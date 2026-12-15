import ExpoModulesCore

struct AudioMixOptions: Record {
  @Field var musicStartMs: Double = 0
  @Field var musicDurationMs: Double = 0
  @Field var timelineStartMs: Double = 0
  @Field var videoDurationMs: Double = 0
  @Field var videoVolume: Double = 1
  @Field var musicVolume: Double = 1
}
