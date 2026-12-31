import ExpoModulesCore
import UIKit
import MLKitFaceDetection
import MLKitVision

public class EsogramFaceArModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EsogramFaceAr")

    Function("isAvailable") { () -> Bool in
      return true
    }

    AsyncFunction("detectFacesAsync") { (imageUri: String, promise: Promise) in
      guard let url = URL(string: imageUri) else {
        promise.reject("FACE_AR_ERROR", "Invalid image URI")
        return
      }

      // Load image from URL
      let task = URLSession.shared.dataTask(with: url) { data, response, error in
        if let error = error {
          promise.reject("FACE_AR_ERROR", "Could not load image: \(error.localizedDescription)")
          return
        }

        guard let data = data, let uiImage = UIImage(data: data) else {
          promise.reject("FACE_AR_ERROR", "Invalid image data")
          return
        }

        // Convert to ML Kit VisionImage
        let visionImage = VisionImage(image: uiImage)
        visionImage.orientation = self.imageOrientation(from: uiImage.imageOrientation)

        // Configure face detector
        let options = FaceDetectorOptions()
        options.performanceMode = .fast
        options.landmarkMode = .all

        let detector = FaceDetector.faceDetector(options: options)

        // Detect faces
        detector.process(visionImage) { faces, error in
          if let error = error {
            promise.reject("FACE_AR_ERROR", "Face detection failed: \(error.localizedDescription)")
            return
          }

          guard let faces = faces, !faces.isEmpty else {
            promise.resolve([])
            return
          }

          // Map results
          let results: [[String: Any]] = faces.map { face in
            let rect = face.frame
            let w = uiImage.size.width
            let h = uiImage.size.height

            var map: [String: Any] = [
              "bounds": [
                "x": Double(rect.origin.x / w),
                "y": Double(rect.origin.y / h),
                "width": Double(rect.size.width / w),
                "height": Double(rect.size.height / h)
              ]
            ]

            // Add landmarks
            if let leftEye = face.landmark(.leftEye) {
              map["leftEye"] = [
                "x": Double(leftEye.position.x / w),
                "y": Double(leftEye.position.y / h)
              ]
            }
            if let rightEye = face.landmark(.rightEye) {
              map["rightEye"] = [
                "x": Double(rightEye.position.x / w),
                "y": Double(rightEye.position.y / h)
              ]
            }
            if let nose = face.landmark(.nose) {
              map["noseBase"] = [
                "x": Double(nose.position.x / w),
                "y": Double(nose.position.y / h)
              ]
            }
            if let mouthLeft = face.landmark(.mouthLeft) {
              map["mouthLeft"] = [
                "x": Double(mouthLeft.position.x / w),
                "y": Double(mouthLeft.position.y / h)
              ]
            }
            if let mouthRight = face.landmark(.mouthRight) {
              map["mouthRight"] = [
                "x": Double(mouthRight.position.x / w),
                "y": Double(mouthRight.position.y / h)
              ]
            }
            if let mouthBottom = face.landmark(.mouthBottom) {
              map["mouthBottom"] = [
                "x": Double(mouthBottom.position.x / w),
                "y": Double(mouthBottom.position.y / h)
              ]
            }

            return map
          }

          promise.resolve(results)
        }
      }
      task.resume()
    }
  }

  private func imageOrientation(from orientation: UIImage.Orientation) -> ImageOrientation {
    switch orientation {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}