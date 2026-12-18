import ExpoModulesCore

public class EsogramAudioMixerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EsogramAudioMixer")

    AsyncFunction("mix") { (videoUri: URL, musicUri: URL, options: AudioMixOptions, promise: Promise) in
      Task {
        do {
          let result = try await AudioMixer.mix(videoURL: videoUri, musicURL: musicUri, options: options)
          promise.resolve(result)
        } catch {
          promise.reject("ERR_AUDIO_MIX", error.localizedDescription, error)
        }
      }
    }

    AsyncFunction("exportVideo") { (videoUri: URL, options: VideoExportOptions, promise: Promise) in
      Task {
        do {
          let result = try await VideoExporter.export(videoURL: videoUri, options: options)
          promise.resolve(result)
        } catch {
          promise.reject("ERR_VIDEO_EXPORT", error.localizedDescription, error)
        }
      }
    }
  }
}
