import AVFoundation
import Foundation

enum AudioMixerError: LocalizedError {
  case missingVideoTrack
  case missingMusicTrack
  case invalidRange
  case exportUnavailable
  case exportFailed(String)

  var errorDescription: String? {
    switch self {
    case .missingVideoTrack: return "The selected video has no video track."
    case .missingMusicTrack: return "The selected Audius item has no playable audio track."
    case .invalidRange: return "The selected music trim is outside the available media duration."
    case .exportUnavailable: return "The device could not create an audio export session."
    case .exportFailed(let message): return message
    }
  }
}

enum AudioMixer {
  static func mix(videoURL: URL, musicURL: URL, options: AudioMixOptions) async throws -> [String: Any] {
    let videoAsset = AVURLAsset(url: videoURL)
    let musicAsset = AVURLAsset(url: musicURL)

    let videoTracks = try await videoAsset.loadTracks(withMediaType: .video)
    guard let sourceVideoTrack = videoTracks.first else {
      throw AudioMixerError.missingVideoTrack
    }

    let videoDuration = try await videoAsset.load(.duration)
    let musicDuration = try await musicAsset.load(.duration)
    let musicTracks = try await musicAsset.loadTracks(withMediaType: .audio)
    guard let sourceMusicTrack = musicTracks.first else {
      throw AudioMixerError.missingMusicTrack
    }

    let timelineDurationMs = max(1, options.videoDurationMs)
    let sourceStartMs = max(0, options.musicStartMs)
    let requestedMusicMs = max(0, options.musicDurationMs)
    let videoDurationMs = min(timelineDurationMs, videoDuration.seconds * 1000)
    let availableMusicMs = max(0, musicDuration.seconds * 1000 - sourceStartMs)
    let delayMs = min(videoDurationMs, max(0, options.musicDelayMs))
    let clipDurationMs = min(requestedMusicMs, min(availableMusicMs, videoDurationMs - delayMs))
    guard clipDurationMs > 0 else { throw AudioMixerError.invalidRange }

    let composition = AVMutableComposition()
    guard let outputVideoTrack = composition.addMutableTrack(
      withMediaType: .video,
      preferredTrackID: kCMPersistentTrackID_Invalid
    ) else {
      throw AudioMixerError.exportUnavailable
    }

    let videoRange = CMTimeRange(
      start: .zero,
      duration: CMTime(seconds: videoDurationMs / 1000, preferredTimescale: 600)
    )
    try outputVideoTrack.insertTimeRange(videoRange, of: sourceVideoTrack, at: .zero)
    outputVideoTrack.preferredTransform = try await sourceVideoTrack.load(.preferredTransform)

    var audioMixInputs: [AVAudioMixInputParameters] = []

    if let sourceVideoAudio = try await videoAsset.loadTracks(withMediaType: .audio).first,
       let outputVideoAudio = composition.addMutableTrack(
         withMediaType: .audio,
         preferredTrackID: kCMPersistentTrackID_Invalid
       ) {
      let sourceAudioDuration = try await sourceVideoAudio.load(.timeRange).duration
      let originalAudioDuration = min(sourceAudioDuration.seconds, videoRange.duration.seconds)
      if originalAudioDuration > 0 {
        try outputVideoAudio.insertTimeRange(
          CMTimeRange(start: .zero, duration: CMTime(seconds: originalAudioDuration, preferredTimescale: 600)),
          of: sourceVideoAudio,
          at: .zero
        )
      }
      let parameters = AVMutableAudioMixInputParameters(track: outputVideoAudio)
      parameters.setVolume(Float(options.videoVolume.clamped01), at: .zero)
      audioMixInputs.append(parameters)
    }

    guard let outputMusicTrack = composition.addMutableTrack(
      withMediaType: .audio,
      preferredTrackID: kCMPersistentTrackID_Invalid
    ) else {
      throw AudioMixerError.exportUnavailable
    }

    let musicStart = CMTime(seconds: sourceStartMs / 1000, preferredTimescale: 1000)
    let clipDuration = CMTime(seconds: clipDurationMs / 1000, preferredTimescale: 1000)
    guard CMTimeCompare(clipDuration, .zero) > 0 else { throw AudioMixerError.invalidRange }
    let delay = CMTime(seconds: delayMs / 1000, preferredTimescale: 1000)
    let musicEnd = options.loopMusic ? videoRange.duration : CMTimeAdd(delay, clipDuration)
    var cursor = delay
    while CMTimeCompare(cursor, musicEnd) < 0 {
      let duration = CMTimeMinimum(clipDuration, CMTimeSubtract(musicEnd, cursor))
      try outputMusicTrack.insertTimeRange(
        CMTimeRange(start: musicStart, duration: duration), of: sourceMusicTrack, at: cursor
      )
      cursor = CMTimeAdd(cursor, duration)
    }

    let musicParameters = AVMutableAudioMixInputParameters(track: outputMusicTrack)
    let gain = Float(options.musicVolume.clamped01)
    musicParameters.setVolume(gain, at: .zero)
    if let duck = options.musicDucking, duck.startMs.isFinite, duck.endMs.isFinite,
       duck.gain.isFinite, duck.endMs > max(0, duck.startMs) {
      musicParameters.setVolume(gain * Float(duck.gain.clamped01),
        at: CMTime(seconds: max(0, duck.startMs) / 1000, preferredTimescale: 1000))
      musicParameters.setVolume(gain,
        at: CMTime(seconds: duck.endMs / 1000, preferredTimescale: 1000))
    }
    audioMixInputs.append(musicParameters)

    let audioMix = AVMutableAudioMix()
    audioMix.inputParameters = audioMixInputs

    let outputURL = FileManager.default.temporaryDirectory
      .appendingPathComponent("esogram-audio-mix-\(UUID().uuidString).mp4")
    guard let exporter = AVAssetExportSession(
      asset: composition,
      presetName: AVAssetExportPresetHighestQuality
    ) else {
      throw AudioMixerError.exportUnavailable
    }

    exporter.outputURL = outputURL
    exporter.outputFileType = .mp4
    exporter.audioMix = audioMix
    exporter.shouldOptimizeForNetworkUse = true
    exporter.timeRange = videoRange

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      exporter.exportAsynchronously {
        switch exporter.status {
        case .completed:
          continuation.resume()
        case .failed, .cancelled:
          continuation.resume(throwing: exporter.error ?? AudioMixerError.exportFailed("Audio mix export failed."))
        default:
          continuation.resume(throwing: AudioMixerError.exportFailed("Audio mix export ended unexpectedly."))
        }
      }
    }

    return [
      "uri": outputURL.absoluteString,
      "durationMs": videoDurationMs,
    ]
  }
}

private extension Double {
  var clamped01: Double { min(1, max(0, self)) }
}
