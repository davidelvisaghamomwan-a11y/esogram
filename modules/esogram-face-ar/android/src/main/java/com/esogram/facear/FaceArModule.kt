package com.esogram.facear

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.face.FaceLandmark
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FaceArModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EsogramFaceAr")

    Function("isAvailable") {
      true
    }

    AsyncFunction("detectFacesAsync") { imageUri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.resolve(emptyList<Map<String, Any>>())
        return@AsyncFunction
      }
      try {
        val uri = Uri.parse(imageUri)
        val image = InputImage.fromFilePath(context, uri)
        val w = image.width.toFloat().coerceAtLeast(1f)
        val h = image.height.toFloat().coerceAtLeast(1f)

        val options = FaceDetectorOptions.Builder()
          .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
          .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
          .build()
        val detector = FaceDetection.getClient(options)

        detector.process(image)
          .addOnSuccessListener { faces ->
            val results = faces.map { face ->
              val box = face.boundingBox
              val map = mutableMapOf<String, Any>(
                "bounds" to mapOf(
                  "x" to (box.left / w).toDouble(),
                  "y" to (box.top / h).toDouble(),
                  "width" to (box.width() / w).toDouble(),
                  "height" to (box.height() / h).toDouble(),
                )
              )
              fun addLandmark(key: String, type: Int) {
                val lm = face.getLandmark(type)?.position ?: return
                map[key] = mapOf(
                  "x" to (lm.x / w).toDouble(),
                  "y" to (lm.y / h).toDouble(),
                )
              }
              addLandmark("leftEye", FaceLandmark.LEFT_EYE)
              addLandmark("rightEye", FaceLandmark.RIGHT_EYE)
              addLandmark("noseBase", FaceLandmark.NOSE_BASE)
              addLandmark("mouthLeft", FaceLandmark.MOUTH_LEFT)
              addLandmark("mouthRight", FaceLandmark.MOUTH_RIGHT)
              addLandmark("mouthBottom", FaceLandmark.MOUTH_BOTTOM)
              map
            }
            detector.close()
            promise.resolve(results)
          }
          .addOnFailureListener { err ->
            detector.close()
            promise.reject("FACE_AR_ERROR", err.message ?: "Face detection failed", err)
          }
      } catch (err: Throwable) {
        promise.reject("FACE_AR_ERROR", err.message ?: "Could not read image", err)
      }
    }
  }
}
