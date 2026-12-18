import AVFoundation
import ExpoModulesCore

public class EsogramAudioMixerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EsogramAudioMixer")

    AsyncFunction("narrate") { (text: String, promise: Promise) in
      DispatchQueue.main.async {
        let synthesizer = AVSpeechSynthesizer()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".caf")
        var file: AVAudioFile?
        var completed = false
        synthesizer.write(AVSpeechUtterance(string: text)) { [synthesizer] buffer in
          guard !completed, let pcm = buffer as? AVAudioPCMBuffer else { return }
          do {
            if pcm.frameLength == 0 {
              guard file != nil else { throw AudioMixerError.exportUnavailable }
              completed = true
              file = nil
              promise.resolve(url.absoluteString)
              return
            }
            if file == nil {
              file = try AVAudioFile(forWriting: url, settings: pcm.format.settings,
                                     commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
            }
            try file?.write(from: pcm)
          } catch {
            completed = true
            file = nil
            synthesizer.stopSpeaking(at: .immediate)
            try? FileManager.default.removeItem(at: url)
            promise.reject("ERR_NARRATION", error.localizedDescription, error)
          }
        }
      }
    }

    AsyncFunction("exportTimeline") { (options: StudioTimeline, promise: Promise) in
      Task {
        do {
          let result = try await options.render()
          promise.resolve(result)
        } catch {
          promise.reject("ERR_VIDEO_EXPORT", error.localizedDescription, error)
        }
      }
    }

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
  }
}
