import AVFoundation
import CoreImage
import ExpoModulesCore
import UIKit

struct StudioSegment: Record {
  @Field var sourceUri: String = ""
  @Field var photo: Bool = false
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var rotation: Int = 0
  @Field var crop: Bool = false
  @Field var fade: Bool = false
  @Field var brightness: Double = 0
  @Field var saturation: Double = 0
  @Field var contrast: Double = 0
}

struct StudioLayer: Record {
  @Field var animation: String = "None"
  @Field var anchorX: Double = 0.5
  @Field var anchorY: Double = 0.5
  @Field var imageUri: String = ""
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var opacity: Double = 1
}

struct StudioTimeline: Record {
  @Field var effect: String = "Normal"
  @Field var reverse: Bool = false
  @Field var segments: [StudioSegment] = []
  @Field var overlays: [StudioLayer] = []
  @Field var cameraVolume: Double = 1
  @Field var speed: Double = 1
  @Field var width: Int = 1080
  @Field var height: Int = 1920
  @Field var maxFrameRate: Int = 30

  private func time(_ seconds: Double) -> CMTime {
    CMTime(seconds: seconds, preferredTimescale: 60000)
  }

  private func fit(_ image: CIImage, in bounds: CGRect, crop: Bool) -> CIImage {
    let x = bounds.width / image.extent.width
    let y = bounds.height / image.extent.height
    let scale = crop ? max(x, y) : min(x, y)
    let resized = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    return resized.transformed(by: CGAffineTransform(
      translationX: bounds.midX - resized.extent.midX, y: bounds.midY - resized.extent.midY))
  }

  // Render visuals in output time, then mux the trimmed camera audio. The
  // shared JS pipeline adds voiceover and music to this intermediate MP4.
  func render() async throws -> [String: Any] {
    guard !segments.isEmpty, (0.25...4).contains(speed), (1...60).contains(maxFrameRate),
      (1...2160).contains(width), (1...3840).contains(height) else { throw AudioMixerError.invalidRange }
    let bounds = CGRect(x: 0, y: 0, width: width, height: height)
    let context = CIContext()
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
    var keepFile = false
    defer { if !keepFile { try? FileManager.default.removeItem(at: file) } }
    let writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
    let duration = segments.reduce(0.0) { $0 + ($1.endMs - $1.startMs) / 1000 / speed }
    var settings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height
    ]
    if duration > 60 && !reverse {
      let bitrate = Int(max(480000, min(6000000, 450000000 / duration - 160000)))
      settings[AVVideoCompressionPropertiesKey] = [AVVideoAverageBitRateKey: bitrate]
    }
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any]
    ])
    guard writer.canAdd(input) else { throw AudioMixerError.exportUnavailable }
    writer.add(input)
    guard writer.startWriting() else { throw AudioMixerError.exportUnavailable }
    defer { if writer.status == .writing { writer.cancelWriting() } }
    writer.startSession(atSourceTime: .zero)
    guard let pool = adaptor.pixelBufferPool else { throw AudioMixerError.exportUnavailable }
    let layers = try overlays.map { layer -> (StudioLayer, CIImage) in
      guard let url = URL(string: layer.imageUri), url.isFileURL,
            let image = CIImage(contentsOf: url) else { throw AudioMixerError.invalidRange }
      return (layer, fit(image, in: bounds, crop: false))
    }
    let composition = AVMutableComposition()
    var audio: AVMutableCompositionTrack?
    var cursor = 0.0
    var frame: Int64 = 0
    let fps = Double(maxFrameRate)
    let black = CIImage(color: .black).cropped(to: bounds)
    for segment in segments {
      guard let url = URL(string: segment.sourceUri), url.isFileURL,
            segment.startMs >= 0, segment.endMs.isFinite, segment.endMs > segment.startMs else {
        throw AudioMixerError.invalidRange
      }
      let length = (segment.endMs - segment.startMs) / 1000 / speed
      let start = segment.startMs / 1000
      var still: CIImage?
      var generator: AVAssetImageGenerator?
      if segment.photo {
        still = CIImage(contentsOf: url, options: [.applyOrientationProperty: true])
        if still == nil { throw AudioMixerError.missingVideoTrack }
      } else {
        let asset = AVURLAsset(url: url)
        let decoder = AVAssetImageGenerator(asset: asset)
        decoder.appliesPreferredTrackTransform = true
        decoder.requestedTimeToleranceBefore = time(1 / fps)
        decoder.requestedTimeToleranceAfter = time(1 / fps)
        generator = decoder
        if !reverse, cameraVolume > 0, let track = try await asset.loadTracks(withMediaType: .audio).first {
          let range = try await track.load(.timeRange)
          let from = max(start, range.start.seconds)
          let to = min(segment.endMs / 1000, CMTimeRangeGetEnd(range).seconds)
          if to > from {
            if audio == nil {
              audio = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
            }
            guard let audio else { throw AudioMixerError.exportUnavailable }
            let position = time(cursor + (from - start) / speed)
            let duration = time(to - from)
            try audio.insertTimeRange(CMTimeRange(start: time(from), duration: duration), of: track, at: position)
            audio.scaleTimeRange(CMTimeRange(start: position, duration: duration), toDuration: time((to - from) / speed))
          }
        }
      }
      while Double(frame) / fps < cursor + length {
        try Task.checkCancellation()
        while !input.isReadyForMoreMediaData {
          guard writer.status == .writing else { throw AudioMixerError.exportUnavailable }
          try await Task.sleep(nanoseconds: 2_000_000)
        }
        try autoreleasepool {
          let seconds = Double(frame) / fps
          let local = max(0, seconds - cursor)
          let image: CIImage
          if let still {
            image = still
          } else if let generator {
            let offset = reverse ? max(0, length - local - 1 / fps) : local
            let source = try generator.copyCGImage(at: time(start + offset * speed), actualTime: nil)
            image = CIImage(cgImage: source)
          } else { throw AudioMixerError.missingVideoTrack }
          let adjusted = image.transformed(by: CGAffineTransform(rotationAngle: -CGFloat(segment.rotation) * .pi / 180))
            .applyingFilter("CIColorControls", parameters: [
              kCIInputBrightnessKey: segment.brightness,
              kCIInputContrastKey: 1 + segment.contrast,
              kCIInputSaturationKey: 1 + segment.saturation
            ])
          var result = fit(adjusted, in: bounds, crop: segment.crop).composited(over: black)
          var gain = segment.fade ? min(1, min(local, length - local) * speed / 0.25) : 1
          if effect == "Zoom" {
            let scale = CGFloat(1.12 - 0.12 * abs(seconds.truncatingRemainder(dividingBy: 4.8) / 2.4 - 1))
            result = result.transformed(by: CGAffineTransform(translationX: bounds.midX * (1 - scale),
              y: bounds.midY * (1 - scale)).scaledBy(x: scale, y: scale))
          } else if effect == "Shake" {
            let step = Int(seconds.truncatingRemainder(dividingBy: 0.52) / 0.06)
            let offsets: [CGFloat] = [-6, 6, -4, 4]
            if step < offsets.count {
              result = result.transformed(by: CGAffineTransform(translationX: offsets[step] * bounds.width / 360, y: 0))
                .composited(over: black)
            }
          } else if effect == "Glitch" {
            let step = Int(seconds.truncatingRemainder(dividingBy: 1.08) / 0.07)
            gain *= step == 0 ? 0.35 : step == 2 ? 0.6 : 1
          }
          if gain < 1 {
            result = result.applyingFilter("CIColorMatrix", parameters: [
              "inputRVector": CIVector(x: gain, y: 0, z: 0, w: 0),
              "inputGVector": CIVector(x: 0, y: gain, z: 0, w: 0),
              "inputBVector": CIVector(x: 0, y: 0, z: gain, w: 0)
            ])
          }
          for (layer, overlay) in layers where layer.startMs <= seconds * 1000 && seconds * 1000 < layer.endMs {
            let phase = (seconds * 1000 - layer.startMs).truncatingRemainder(dividingBy: 1000)
            let progress = CGFloat(min(1, min(phase, 1000 - phase) / 420))
            var transform = CGAffineTransform.identity
            var opacity = CGFloat(layer.opacity)
            switch layer.animation {
            case "Fade In": opacity *= 0.25 + 0.75 * progress
            case "Pop":
              let scale = 0.85 + 0.23 * progress
              let x = CGFloat(layer.anchorX) * bounds.width
              let y = (1 - CGFloat(layer.anchorY)) * bounds.height
              transform = transform.translatedBy(x: x, y: y).scaledBy(x: scale, y: scale).translatedBy(x: -x, y: -y)
            case "Slide": transform.tx = -24 * (1 - progress) * bounds.width / 360
            case "Bounce": transform.ty = 10 * progress * bounds.height / 640
            default: break
            }
            let image = overlay.transformed(by: transform).applyingFilter("CIColorMatrix", parameters: [
              "inputAVector": CIVector(x: 0, y: 0, z: 0, w: opacity)
            ])
            result = image.composited(over: result)
          }
          var buffer: CVPixelBuffer?
          guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess,
                let buffer else { throw AudioMixerError.exportUnavailable }
          context.render(result.cropped(to: bounds), to: buffer)
          guard adaptor.append(buffer, withPresentationTime: time(seconds)) else {
            throw AudioMixerError.exportFailed(writer.error?.localizedDescription ?? "Could not write a frame.")
          }
        }
        frame += 1
      }
      cursor += length
    }
    writer.endSession(atSourceTime: time(cursor))
    input.markAsFinished()
    await writer.finishWriting()
    guard writer.status == .completed else { throw AudioMixerError.exportUnavailable }
    guard let audio else {
      keepFile = true
      return ["uri": file.absoluteString, "durationMs": cursor * 1000]
    }
    let asset = AVURLAsset(url: file)
    guard let source = try await asset.loadTracks(withMediaType: .video).first,
          let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)
      else { throw AudioMixerError.missingVideoTrack }
    try video.insertTimeRange(CMTimeRange(start: .zero, duration: time(cursor)), of: source, at: .zero)
    let parameters = AVMutableAudioMixInputParameters(track: audio)
    parameters.setVolume(Float(cameraVolume), at: .zero)
    let mix = AVMutableAudioMix()
    mix.inputParameters = [parameters]
    let output = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
    guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality)
      else { throw AudioMixerError.exportUnavailable }
    session.audioMix = mix
    session.outputFileType = .mp4
    session.outputURL = output
    await session.export()
    guard session.status == .completed else {
      try? FileManager.default.removeItem(at: output)
      throw AudioMixerError.exportFailed(session.error?.localizedDescription ?? "Could not mix the camera sound.")
    }
    return ["uri": output.absoluteString, "durationMs": cursor * 1000]
  }
}
