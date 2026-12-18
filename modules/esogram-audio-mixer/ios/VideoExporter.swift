import AVFoundation
import ExpoModulesCore
import QuartzCore
import UIKit

enum VideoExporterError: LocalizedError {
  case missingVideoTrack
  case invalidSegments
  case exportUnavailable
  case exportFailed(String)
  case missingOverlay(String)
  case invalidMusic

  var errorDescription: String? {
    switch self {
    case .missingVideoTrack: return "The selected file has no video track."
    case .invalidSegments: return "Choose at least one valid video segment."
    case .exportUnavailable: return "This device could not create a video export session."
    case .exportFailed(let message): return message
    case .missingOverlay(let uri): return "Could not read the exported overlay image: \(uri)"
    case .invalidMusic: return "The selected soundtrack trim is outside the audio file."
    }
  }
}

enum VideoExporter {
  static func export(videoURL: URL, options: VideoExportOptions) async throws -> [String: Any] {
    let source = AVURLAsset(url: videoURL)
    let sourceVideoTracks = try await source.loadTracks(withMediaType: .video)
    guard let sourceVideo = sourceVideoTracks.first else { throw VideoExporterError.missingVideoTrack }

    let sourceDuration = try await source.load(.duration)
    let sourceDurationMs = sourceDuration.seconds * 1000
    let validSegments = options.segments.filter {
      $0.startMs.isFinite && $0.endMs.isFinite && $0.speed.isFinite &&
      $0.startMs >= 0 && $0.endMs <= sourceDurationMs &&
      $0.endMs - $0.startMs > 10 && $0.speed >= 0.25 && $0.speed <= 4
    }
    guard !validSegments.isEmpty else { throw VideoExporterError.invalidSegments }

    let composition = AVMutableComposition()
    guard let outputVideo = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
      throw VideoExporterError.exportUnavailable
    }

    let sourceAudio: AVAssetTrack? = options.muted ? nil : try await source.loadTracks(withMediaType: .audio).first
    let outputAudio = sourceAudio == nil ? nil : composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
    var audioMixInputs: [AVAudioMixInputParameters] = []
    if let outputAudio {
      let parameters = AVMutableAudioMixInputParameters(track: outputAudio)
      parameters.setVolume(1, at: .zero)
      audioMixInputs.append(parameters)
    }

    var cursor = CMTime.zero
    for segment in validSegments {
      let start = CMTime(seconds: segment.startMs / 1000, preferredTimescale: 600)
      let end = CMTime(seconds: segment.endMs / 1000, preferredTimescale: 600)
      let range = CMTimeRange(start: start, duration: CMTimeSubtract(end, start))
      let outputSegmentDuration = CMTime(seconds: (segment.endMs - segment.startMs) / 1000 / segment.speed, preferredTimescale: 600)
      try outputVideo.insertTimeRange(range, of: sourceVideo, at: cursor)
      outputVideo.scaleTimeRange(CMTimeRange(start: cursor, duration: range.duration), toDuration: outputSegmentDuration)
      if let sourceAudio, let outputAudio {
        let audioRange = try await sourceAudio.load(.timeRange)
        let availableEnd = CMTimeMinimum(CMTimeAdd(audioRange.start, audioRange.duration), end)
        let audioStart = CMTimeMaximum(start, audioRange.start)
        if CMTimeCompare(availableEnd, audioStart) > 0 {
          let clippedAudio = CMTimeRange(start: audioStart, duration: CMTimeSubtract(availableEnd, audioStart))
          // Source-audio offsets must be speed-adjusted just like the inserted clip.
          // Otherwise audio drifts out of sync whenever a segment is sped up or slowed down.
          let sourceOffset = CMTimeSubtract(audioStart, start)
          let outputOffset = CMTime(seconds: sourceOffset.seconds / segment.speed, preferredTimescale: 600)
          let destination = CMTimeAdd(cursor, outputOffset)
          try outputAudio.insertTimeRange(clippedAudio, of: sourceAudio, at: destination)
          outputAudio.scaleTimeRange(CMTimeRange(start: destination, duration: clippedAudio.duration), toDuration: CMTime(seconds: clippedAudio.duration.seconds / segment.speed, preferredTimescale: 600))
        }
      }
      cursor = CMTimeAdd(cursor, outputSegmentDuration)
    }

    var requestedTracks = options.audioTracks
    if requestedTracks.isEmpty && !options.musicUri.isEmpty && options.musicDurationMs > 0 {
      var legacy = VideoAudioTrackOption()
      legacy.id = "legacy-music"
      legacy.uri = options.musicUri
      legacy.sourceStartMs = options.musicStartMs
      legacy.sourceEndMs = options.musicStartMs + options.musicDurationMs
      legacy.volume = options.musicVolume
      requestedTracks = [legacy]
    }
    var audioIds = Set<String>()
    for track in requestedTracks {
      guard !track.id.isEmpty, audioIds.insert(track.id).inserted,
            !track.uri.isEmpty, track.startAtMs.isFinite, track.sourceStartMs.isFinite, track.sourceEndMs.isFinite,
            track.startAtMs >= 0, track.startAtMs < cursor.seconds * 1000,
            track.sourceStartMs >= 0, track.sourceEndMs > track.sourceStartMs,
            track.volume.isFinite, track.volume >= 0, track.volume <= 1,
            let musicURL = URL(string: track.uri) else {
        throw VideoExporterError.invalidMusic
      }
      let musicAsset = AVURLAsset(url: musicURL)
      let musicDuration = try await musicAsset.load(.duration)
      let musicDurationMs = musicDuration.seconds * 1000
      guard musicDuration.isNumeric, musicDurationMs.isFinite, musicDurationMs > 0,
            track.sourceEndMs <= musicDurationMs,
            let sourceMusic = try await musicAsset.loadTracks(withMediaType: .audio).first,
            let outputMusic = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
        throw VideoExporterError.invalidMusic
      }
      let startMs = track.sourceStartMs
      let remainingTimelineMs = max(0, cursor.seconds * 1000 - track.startAtMs)
      let clipMs = min(track.sourceEndMs - startMs, remainingTimelineMs)
      guard clipMs > 0 else { throw VideoExporterError.invalidMusic }
      let musicRange = CMTimeRange(
        start: CMTime(seconds: startMs / 1000, preferredTimescale: 600),
        duration: CMTime(seconds: clipMs / 1000, preferredTimescale: 600)
      )
      let placement = CMTime(seconds: track.startAtMs / 1000, preferredTimescale: 600)
      try outputMusic.insertTimeRange(musicRange, of: sourceMusic, at: placement)
      let parameters = AVMutableAudioMixInputParameters(track: outputMusic)
      parameters.setVolume(Float(track.volume), at: placement)
      audioMixInputs.append(parameters)
    }

    let preferredTransform = try await sourceVideo.load(.preferredTransform)
    let naturalSize = try await sourceVideo.load(.naturalSize)
    let transformedRect = CGRect(origin: .zero, size: naturalSize).applying(preferredTransform).standardized
    let renderSize = CGSize(width: abs(transformedRect.width), height: abs(transformedRect.height))
    let normalizedTransform = preferredTransform.concatenating(CGAffineTransform(translationX: -transformedRect.minX, y: -transformedRect.minY))

    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = renderSize
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    let instruction = AVMutableVideoCompositionInstruction()
    instruction.timeRange = CMTimeRange(start: .zero, duration: cursor)
    let layerInstruction = AVMutableVideoCompositionLayerInstruction(assetTrack: outputVideo)
    layerInstruction.setTransform(normalizedTransform, at: .zero)
    for transition in options.transitions {
      guard transition.style == "fade-black", transition.atMs.isFinite,
            transition.durationMs.isFinite, transition.durationMs >= 100,
            transition.durationMs <= 2000 else {
        throw VideoExporterError.exportFailed("A video transition has invalid timing or style.")
      }
      let halfDuration = CMTime(seconds: transition.durationMs / 2000, preferredTimescale: 600)
      let center = CMTime(seconds: transition.atMs / 1000, preferredTimescale: 600)
      let fadeOutStart = CMTimeMaximum(.zero, CMTimeSubtract(center, halfDuration))
      let fadeInEnd = CMTimeMinimum(cursor, CMTimeAdd(center, halfDuration))
      if CMTimeCompare(center, fadeOutStart) > 0 {
        layerInstruction.setOpacityRamp(fromStartOpacity: 1, toEndOpacity: 0,
          timeRange: CMTimeRange(start: fadeOutStart, end: center))
      }
      if CMTimeCompare(fadeInEnd, center) > 0 {
        layerInstruction.setOpacityRamp(fromStartOpacity: 0, toEndOpacity: 1,
          timeRange: CMTimeRange(start: center, end: fadeInEnd))
      }
    }
    instruction.layerInstructions = [layerInstruction]
    videoComposition.instructions = [instruction]

    if !options.overlays.isEmpty {
      let parentLayer = CALayer()
      let videoLayer = CALayer()
      parentLayer.frame = CGRect(origin: .zero, size: renderSize)
      videoLayer.frame = parentLayer.frame
      parentLayer.addSublayer(videoLayer)
      for overlay in options.overlays {
        let invalidKeyframe = overlay.keyframes.contains { frame in
          !frame.timeMs.isFinite || frame.timeMs < 0 ||
          (frame.x.map { !$0.isFinite } ?? false) ||
          (frame.y.map { !$0.isFinite } ?? false) ||
          (frame.scale.map { !$0.isFinite || $0 <= 0 } ?? false) ||
          (frame.rotation.map { !$0.isFinite } ?? false) ||
          (frame.opacity.map { !$0.isFinite || $0 < 0 || $0 > 1 } ?? false) ||
          !["linear", "ease-in", "ease-out", "ease-in-out"].contains(frame.easing)
        }
        guard !invalidKeyframe else {
          throw VideoExporterError.exportFailed("An overlay contains an invalid animation keyframe.")
        }
        guard overlay.startMs.isFinite, overlay.endMs.isFinite,
              overlay.endMs > overlay.startMs, !overlay.imageUri.isEmpty else { continue }
        guard let url = URL(string: overlay.imageUri), url.isFileURL,
              let image = UIImage(contentsOfFile: url.path), let cgImage = image.cgImage else {
          throw VideoExporterError.missingOverlay(overlay.imageUri)
        }
        let overlayLayer = CALayer()
        overlayLayer.bounds = CGRect(origin: .zero, size: CGSize(
          width: overlay.width > 0 ? overlay.width : renderSize.width,
          height: overlay.height > 0 ? overlay.height : renderSize.height
        ))
        overlayLayer.anchorPoint = CGPoint(x: 0.5, y: 0.5)
        overlayLayer.position = CGPoint(x: overlay.x * renderSize.width, y: (1 - overlay.y) * renderSize.height)
        overlayLayer.contents = cgImage
        overlayLayer.contentsScale = 1
        overlayLayer.contentsGravity = .resize
        overlayLayer.opacity = 0
        parentLayer.addSublayer(overlayLayer)
        let start = max(0, overlay.startMs) / 1000
        let duration = (overlay.endMs - overlay.startMs) / 1000
        let baseOpacity = Float(min(1, max(0, overlay.opacity)))
        if overlay.keyframes.isEmpty {
          let visibility = CAKeyframeAnimation(keyPath: "opacity")
          visibility.values = [0, baseOpacity, baseOpacity, 0]
          visibility.keyTimes = [0, 0.001, 0.999, 1]
          visibility.beginTime = AVCoreAnimationBeginTimeAtZero + start
          visibility.duration = duration
          visibility.fillMode = .both
          visibility.isRemovedOnCompletion = false
          overlayLayer.add(visibility, forKey: "esogram-overlay-visibility")
        } else {
          let frames = overlay.keyframes.sorted { $0.timeMs < $1.timeMs }
          // Match Android Media3: keyframe timestamps are relative to the overlay's clip-in.
          let overlayDurationMs = max(1, overlay.endMs - overlay.startMs)
          let sampleTimes = Array(Set([0.0, overlayDurationMs] + frames.map { min(max(0, $0.timeMs), overlayDurationMs) })).sorted()
          let normalizedTimes = sampleTimes.map { NSNumber(value: min(1, max(0, $0 / overlayDurationMs))) }
          func interpolate(_ time: Double, _ key: (VideoOverlayKeyframeOption) -> Double?, _ fallback: Double) -> Double {
            guard let first = frames.first else { return fallback }
            func value(_ frame: VideoOverlayKeyframeOption) -> Double { key(frame) ?? fallback }
            if time <= first.timeMs { return value(first) }
            if let last = frames.last, time >= last.timeMs { return value(last) }
            let rightIndex = frames.firstIndex(where: { $0.timeMs >= time }) ?? (frames.count - 1)
            let left = frames[max(0, rightIndex - 1)]
            let right = frames[rightIndex]
            // The CAKeyframeAnimation timing function below applies the segment easing.
            // Keep sampled values linear here to avoid applying easing twice on iOS.
            let progress = min(1, max(0, (time - left.timeMs) / max(1, right.timeMs - left.timeMs)))
            return value(left) + (value(right) - value(left)) * progress
          }
          let position = CAKeyframeAnimation(keyPath: "position")
          position.values = sampleTimes.map { NSValue(cgPoint: CGPoint(
            x: interpolate($0, { $0.x }, overlay.x) * renderSize.width,
            y: (1 - interpolate($0, { $0.y }, overlay.y)) * renderSize.height
          )) }
          let scale = CAKeyframeAnimation(keyPath: "transform.scale")
          scale.values = sampleTimes.map { interpolate($0, { $0.scale }, overlay.scale) / max(0.001, overlay.scale) }
          let rotation = CAKeyframeAnimation(keyPath: "transform.rotation.z")
          rotation.values = sampleTimes.map { time in
            guard let first = frames.first else { return 0.0 }
            if time <= first.timeMs { return -((first.rotation ?? overlay.rotation) - overlay.rotation) * .pi / 180 }
            let rightIndex = frames.firstIndex(where: { $0.timeMs >= time }) ?? (frames.count - 1)
            let left = frames[max(0, rightIndex - 1)]
            let right = frames[rightIndex]
            let progress = min(1, max(0, (time - left.timeMs) / max(1, right.timeMs - left.timeMs)))
            let from = left.rotation ?? overlay.rotation
            let to = right.rotation ?? overlay.rotation
            let delta = (to - from + 540).truncatingRemainder(dividingBy: 360) - 180
            return -((from + delta * progress) - overlay.rotation) * .pi / 180
          }
          let opacity = CAKeyframeAnimation(keyPath: "opacity")
          opacity.values = sampleTimes.map { interpolate($0, { $0.opacity }, overlay.opacity) }
          let timingFunctions = sampleTimes.dropLast().map { sampleTime -> CAMediaTimingFunction in
            let easing = frames.last(where: { $0.timeMs <= sampleTime })?.easing ?? "linear"
            switch easing {
            case "ease-in": return CAMediaTimingFunction(name: .easeIn)
            case "ease-out": return CAMediaTimingFunction(name: .easeOut)
            case "ease-in-out": return CAMediaTimingFunction(name: .easeInEaseOut)
            default: return CAMediaTimingFunction(name: .linear)
            }
          }
          for animation in [position, scale, rotation, opacity] {
            animation.keyTimes = normalizedTimes
            animation.timingFunctions = timingFunctions
            animation.beginTime = AVCoreAnimationBeginTimeAtZero + start
            animation.duration = duration
            animation.fillMode = .both
            animation.isRemovedOnCompletion = false
          }
          overlayLayer.add(position, forKey: "esogram-overlay-position")
          overlayLayer.add(scale, forKey: "esogram-overlay-scale")
          overlayLayer.add(rotation, forKey: "esogram-overlay-rotation")
          overlayLayer.add(opacity, forKey: "esogram-overlay-opacity")
        }
      }
      videoComposition.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parentLayer)
    }

    let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent("esogram-video-export-\(UUID().uuidString).mp4")
    guard let exporter = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
      throw VideoExporterError.exportUnavailable
    }
    exporter.outputURL = outputURL
    exporter.outputFileType = .mp4
    exporter.videoComposition = videoComposition
    if !audioMixInputs.isEmpty {
      let audioMix = AVMutableAudioMix()
      audioMix.inputParameters = audioMixInputs
      exporter.audioMix = audioMix
    }
    exporter.shouldOptimizeForNetworkUse = true

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      exporter.exportAsynchronously {
        switch exporter.status {
        case .completed: continuation.resume()
        case .failed, .cancelled:
          continuation.resume(throwing: exporter.error ?? VideoExporterError.exportFailed("Video export failed."))
        default: continuation.resume(throwing: VideoExporterError.exportFailed("Video export ended unexpectedly."))
        }
      }
    }

    // Do not report success until the produced MP4 is present, non-empty and readable.
    let attributes = try FileManager.default.attributesOfItem(atPath: outputURL.path)
    let fileSize = (attributes[.size] as? NSNumber)?.intValue ?? 0
    guard fileSize > 0 else {
      try? FileManager.default.removeItem(at: outputURL)
      throw VideoExporterError.exportFailed("The exported MP4 file is empty.")
    }
    let exportedAsset = AVURLAsset(url: outputURL)
    let exportedVideoTracks = try await exportedAsset.loadTracks(withMediaType: .video)
    let exportedDuration = try await exportedAsset.load(.duration)
    guard !exportedVideoTracks.isEmpty, exportedDuration.seconds.isFinite, exportedDuration.seconds > 0 else {
      try? FileManager.default.removeItem(at: outputURL)
      throw VideoExporterError.exportFailed("The exported MP4 could not be decoded or has no video frames.")
    }
    return ["uri": outputURL.absoluteString, "durationMs": Int((exportedDuration.seconds * 1000).rounded())]
  }
}
