import ExpoModulesCore

struct AudioMixOptions: Record {
  @Field var musicStartMs: Double = 0
  @Field var musicDelayMs: Double = 0
  @Field var musicDurationMs: Double = 0
  @Field var loopMusic: Bool = false
  @Field var videoDurationMs: Double = 0
  @Field var videoVolume: Double = 1
  @Field var musicDucking: MusicDuckingWindow? = nil
  @Field var musicVolume: Double = 1
}

struct MusicDuckingWindow: Record {
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var gain: Double = 1
}
