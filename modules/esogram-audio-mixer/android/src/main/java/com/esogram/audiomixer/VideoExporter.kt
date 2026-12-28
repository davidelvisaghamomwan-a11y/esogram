package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.OverlaySettings
import androidx.media3.common.VideoCompositorSettings
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.DefaultGainProvider
import androidx.media3.common.audio.GainProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.audio.ToInt16PcmAudioProcessor
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.Presentation
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import java.io.File
import java.io.InputStream
import java.util.UUID

/**
 * Exports ordered video segments and timed PNG overlays as one MP4.
 *
 * Media3 concatenates the kept segments, so deleted gaps never appear in the
 * output. Each overlay PNG is drawn only inside its start/end window.
 */
@androidx.annotation.OptIn(UnstableApi::class)
object VideoExporter {
  fun export(
    context: Context,
    videoUri: String?,
    options: VideoExportOptions,
    promise: Promise,
  ) {
    val segments = options.segments.orEmpty()
    val speed = options.speed
    if (segments.isEmpty() || !speed.isFinite() || speed !in 0.25..4.0 ||
      segments.any { it.startMs < 0.0 || !it.startMs.isFinite() || !it.endMs.isFinite() ||
        it.endMs - it.startMs <= 10.0 || (it.sourceUri ?: videoUri).isNullOrBlank() ||
        (it.playbackSpeed ?: speed) !in 0.25..4.0 ||
        (it.volume != null && (it.still || !it.volume!!.isFinite() || it.volume!! !in 0.0..1.0)) ||
        (it.voicePitch != null && (it.still || !it.voicePitch!!.isFinite() || it.voicePitch!! !in 0.5..2.0)) ||
        (it.voiceFilter != null && (it.still || it.voicePitch != null || it.voiceFilter !in listOf("robot", "megaphone", "echo", "vibrato"))) ||
        (it.motionBlur != null && (it.still || !it.motionBlur!!.isFinite() || it.motionBlur!! !in 0.0..1.0)) ||
        (it.noiseReduction != null && (it.still || !it.noiseReduction!!.isFinite() || it.noiseReduction!! !in 0.0..1.0)) ||
        (it.backgroundImageUri != null && (it.still ||
          Uri.parse(it.backgroundImageUri).scheme !in listOf("file", "content"))) ||
        (it.backgroundVideoUri != null && (it.still ||
          Uri.parse(it.backgroundVideoUri).scheme !in listOf("file", "content"))) ||
        (it.backgroundImageUri != null && it.backgroundVideoUri != null) ||
        ((it.backgroundScale != null || it.backgroundX != null || it.backgroundY != null) &&
          (it.still || (it.backgroundImageUri == null && it.backgroundVideoUri == null) || it.backgroundScale == null || it.backgroundX == null || it.backgroundY == null ||
            !it.backgroundScale!!.isFinite() || it.backgroundScale!! !in 0.5..1.5 ||
            !it.backgroundX!!.isFinite() || it.backgroundX!! !in -0.5..0.5 ||
            !it.backgroundY!!.isFinite() || it.backgroundY!! !in -0.5..0.5)) }
    ) {
      promise.reject("ERR_VIDEO_EXPORT", "Choose valid video clips to export.", null)
      return
    }
    val speedCurves = try {
      segments.map { segment ->
        segment.speedCurve?.let { changes ->
          require(!segment.still && segment.playbackSpeed == null)
          CurveSpeedProvider(changes, segment.endMs - segment.startMs)
        }
      }
    } catch (_: IllegalArgumentException) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid speed curve.", null)
      return
    }
    val outputDurationMs = segments.indices.sumOf { index ->
      speedCurves[index]?.outputDurationMs ?: ((segments[index].endMs - segments[index].startMs) / (segments[index].playbackSpeed ?: speed))
    }
    val videoLayers = options.videoLayers.orEmpty()
    val baseLayer = options.baseLayer
    if (baseLayer != null && (options.width <= 0 || options.height <= 0 ||
        listOf(baseLayer.width, baseLayer.height, baseLayer.x, baseLayer.y, baseLayer.scale, baseLayer.rotation).any { !it.isFinite() } ||
        baseLayer.width <= 0 || baseLayer.height <= 0 || baseLayer.x !in 0.0..1.0 || baseLayer.y !in 0.0..1.0 || baseLayer.scale !in 0.25..4.0)) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid base video placement.", null)
      return
    }
    if (videoLayers.size > 3 || (videoLayers.isNotEmpty() && (options.width <= 0 || options.height <= 0)) || videoLayers.any { layer ->
        Uri.parse(layer.uri).scheme !in listOf("file", "content") ||
          listOf(layer.sourceStartMs, layer.startMs, layer.endMs, layer.width, layer.height,
            layer.x, layer.y, layer.scale, layer.rotation).any { !it.isFinite() } ||
          layer.sourceStartMs < 0 || layer.startMs < 0 || layer.endMs <= layer.startMs ||
          layer.endMs > outputDurationMs + 1 || layer.width <= 0 || layer.height <= 0 ||
          layer.x !in 0.0..1.0 || layer.y !in 0.0..1.0 || layer.scale !in 0.25..4.0
      }) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid video overlay.", null)
      return
    }

    val colorMatrix = options.colorMatrix
    val detail = options.detail
    fun validMatrix(matrix: List<Double>?) = matrix == null || (matrix.size == 16 && matrix.all { it.isFinite() && it in -8.0..8.0 })
    fun validDetail(value: VideoDetailOptions?) = value == null || (value.sharpen.isFinite() && value.sharpen in -0.5..0.5 &&
      value.vignette.isFinite() && value.vignette in -0.7..0.7 && value.grain.isFinite() && value.grain in 0.0..0.5)
    if (!validMatrix(colorMatrix) || segments.any { !validMatrix(it.colorMatrix) }) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid video adjustment matrix.", null)
      return
    }
    if (!validDetail(detail) || segments.any { !validDetail(it.detail) }) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid Sharpen, Vignette or Grain value.", null)
      return
    }
    val fourWindows = options.fourEffectWindows.orEmpty()
    if (fourWindows.any { !it.startMs.isFinite() || !it.endMs.isFinite() || !it.strength.isFinite() ||
        it.startMs < 0 || it.endMs <= it.startMs || it.endMs > outputDurationMs + 1.0 || it.strength !in 0.0..1.0 }) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid Four effect timing.", null)
      return
    }
    val clipAnimations = options.clipAnimations.orEmpty()
    val clipAnimationTypes = setOf("Zoom in", "Zoom out", "Pulse", "Bounce", "Shake")
    if (clipAnimations.any { !it.startMs.isFinite() || !it.endMs.isFinite() || it.startMs < 0 ||
        it.endMs <= it.startMs || it.endMs > outputDurationMs + 1.0 || it.type !in clipAnimationTypes }) {
      promise.reject("ERR_VIDEO_EXPORT", "Invalid clip animation.", null)
      return
    }

    val overlays = mutableListOf<TextureOverlay>()
    val bitmapCache = HashMap<String, Bitmap>()
    val reverseTempFiles = mutableListOf<File>()
    fun cleanupReverseFiles() {
      reverseTempFiles.forEach { runCatching { it.delete() } }
      reverseTempFiles.clear()
    }
    try {
      options.overlays.orEmpty().forEach { overlay ->
        val frames = overlay.frames.orEmpty().mapNotNull { frame ->
          val startUs = (frame.startMs.coerceAtLeast(0.0) * 1000.0).toLong()
          val endUs = (frame.endMs.coerceAtLeast(0.0) * 1000.0).toLong()
          if (frame.imageUri.isBlank() || endUs <= startUs) null else Triple(frame.imageUri, startUs, endUs)
        }
        if (frames.isNotEmpty()) {
          overlays.add(
            TimedBitmapSequenceOverlay(
              context = context,
              frames = frames,
              pulsePeriodUs = (overlay.pulsePeriodMs * 1000).toLong(),
              opacity = overlay.opacity.coerceIn(0.0, 1.0).toFloat(),
              fadeInUs = (overlay.fadeInMs.coerceAtLeast(0.0) * 1000.0).toLong(),
              fadeOutUs = (overlay.fadeOutMs.coerceAtLeast(0.0) * 1000.0).toLong(),
            )
          )
          return@forEach
        }
        if (overlay.imageUri.isBlank()) return@forEach
        val startMs = overlay.startMs.coerceAtLeast(0.0)
        val endMs = overlay.endMs
        if (endMs <= startMs) return@forEach
        val bitmap = bitmapCache.getOrPut(overlay.imageUri) {
          decodeBitmap(context, overlay.imageUri)
            ?: throw IllegalStateException("Could not read an overlay image.")
        }
        overlays.add(
          TimedBitmapOverlay(
            bitmap = bitmap,
            startUs = (startMs * 1000.0).toLong(),
            endUs = (endMs * 1000.0).toLong(),
            pulsePeriodUs = (overlay.pulsePeriodMs * 1000).toLong(),
            opacity = overlay.opacity.coerceIn(0.0, 1.0).toFloat(),
            fadeInUs = (overlay.fadeInMs.coerceAtLeast(0.0) * 1000.0).toLong(),
            fadeOutUs = (overlay.fadeOutMs.coerceAtLeast(0.0) * 1000.0).toLong(),
          )
        )
      }
    } catch (error: Throwable) {
      bitmapCache.values.forEach { it.recycle() }
      promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not read an overlay image.", error)
      return
    }

    val composition: Composition
    try {
      // Reverse is not a Media3 time effect. Turn each reversed source range
      // into a short silent backward MP4 before the normal export pass.
      segments.forEach { segment ->
        if (!segment.still && segment.reverse && segment.speedCurve == null) {
          val sourceUri = segment.sourceUri ?: videoUri ?: throw IllegalStateException("Choose a video clip to reverse.")
          val playback = segment.playbackSpeed ?: speed
          val temp = File(context.cacheDir, "esogram-reverse-${UUID.randomUUID()}.mp4")
          val durationMs = ReverseVideo.create(context, sourceUri, segment.startMs, segment.endMs, playback, temp)
          reverseTempFiles.add(temp)
          segment.sourceUri = Uri.fromFile(temp).toString()
          segment.startMs = 0.0
          segment.endMs = durationMs.toDouble()
          segment.playbackSpeed = 1.0
          segment.volume = 0.0
          segment.reverse = false
        }
      }
      val editedItems = segments.mapIndexed { index, segment ->
        val mediaBuilder = MediaItem.Builder()
          .setUri(Uri.parse(segment.sourceUri ?: requireNotNull(videoUri)))
        if (segment.still) mediaBuilder.setImageDurationMs((segment.endMs - segment.startMs).toLong())
        else mediaBuilder.setClippingConfiguration(
            MediaItem.ClippingConfiguration.Builder()
              .setStartPositionMs(segment.startMs.toLong())
              .setEndPositionMs(segment.endMs.toLong())
              .build()
          )
        val mediaItem = mediaBuilder.build()
        val effects = mutableListOf<Effect>()
        val segmentMatrix = segment.colorMatrix ?: colorMatrix
        segmentMatrix?.map { it.toFloat() }?.toFloatArray()?.let { matrix ->
          effects.add(RgbMatrix { _, _ -> matrix })
        }
        if (options.width > 0 && options.height > 0) {
          // Fit with crop fills the chosen frame shape and keeps every subject's
          // aspect ratio: the video is never stretched.
          effects.add(Presentation.createForWidthAndHeight(
            options.width, options.height, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
          ))
          val scale = if (options.videoScale.isFinite()) options.videoScale.coerceIn(1.0, 6.0) else 1.0
          val offsetX = if (options.videoOffsetX.isFinite()) options.videoOffsetX.coerceIn(-1.0, 1.0) else 0.0
          val offsetY = if (options.videoOffsetY.isFinite()) options.videoOffsetY.coerceIn(-1.0, 1.0) else 0.0
          val flipHorizontal = segment.flipHorizontal
          val flipVertical = segment.flipVertical
          if (scale > 1.0 || offsetX != 0.0 || offsetY != 0.0 || flipHorizontal || flipVertical) {
            effects.add(FrameTransform(scale.toFloat(), offsetX.toFloat(), offsetY.toFloat(), flipHorizontal, flipVertical))
          }
        }
        val backgroundImage = segment.backgroundImageUri
        val backgroundVideo = segment.backgroundVideoUri
        if (backgroundImage != null || backgroundVideo != null) {
          val personTransform = PersonTransform(
            (segment.backgroundScale ?: 1.0).toFloat(),
            (segment.backgroundX ?: 0.0).toFloat(),
            (segment.backgroundY ?: 0.0).toFloat()
          )
          effects.add(PersonBackgroundVideoEffect(context.applicationContext, backgroundImage, personTransform, backgroundVideo))
        }
        if (options.maxFrameRate in 1..60) {
          effects.add(FrameDropEffect.createDefaultFrameDropEffect(options.maxFrameRate.toFloat()))
        }
        val segmentDetail = segment.detail ?: detail
        if (segmentDetail != null && (segmentDetail.sharpen != 0.0 || segmentDetail.vignette != 0.0 || segmentDetail.grain > 0.0)) {
          effects.add(VideoDetailEffect(segmentDetail.sharpen.toFloat(), segmentDetail.vignette.toFloat(), segmentDetail.grain.toFloat()))
        }
        segment.motionBlur?.takeIf { it > 0.0 }?.let { effects.add(MotionBlurVideoEffect(it.toFloat())) }
        val audio = mutableListOf<AudioProcessor>()
        val clipGain = options.cameraVolume.coerceIn(0.0, 1.0) * (segment.volume ?: 1.0)
        val applyGain = clipGain < 0.999999
        val noiseReduction = segment.noiseReduction ?: 0.0
        if (segment.voicePitch != null || segment.voiceFilter != null || noiseReduction > 0.0 || applyGain) {
          audio.add(ToInt16PcmAudioProcessor())
        }
        if (noiseReduction > 0.0) audio.add(NoiseReductionProcessor(noiseReduction))
        segment.voicePitch?.let { pitch -> audio.add(voicePitchProcessor(pitch)) }
        segment.voiceFilter?.let { effect -> audio.add(VoiceFilterProcessor(effect)) }
        if (applyGain) {
          audio.add(GainProcessor(DefaultGainProvider.Builder(clipGain.toFloat()).build()))
        }
        val builder = EditedMediaItem.Builder(mediaItem).setEffects(Effects(audio, effects))
        if (segment.still) builder.setFrameRate(30)
        val clipSpeed = segment.playbackSpeed ?: speed
        if (speedCurves[index] != null) builder.setSpeed(requireNotNull(speedCurves[index]))
        else if (clipSpeed != 1.0) builder.setSpeed(object : SpeedProvider {
          override fun getSpeed(timeUs: Long): Float = clipSpeed.toFloat()
          override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
        })
        builder.build()
      }

      val sequence = EditedMediaItemSequence.withAudioAndVideoFrom(editedItems)
      // Media3 draws the first video sequence above the later ones. Keep the
      // base audio on its existing sequence and use silent overlay sequences.
      val frontToBack = videoLayers.reversed()
      val layerSequences = frontToBack.map { layer ->
        val layerMedia = MediaItem.Builder().setUri(Uri.parse(layer.uri))
        if (layer.isPhoto) {
          layerMedia.setImageDurationMs((layer.endMs - layer.startMs).toLong())
        } else {
          layerMedia.setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(layer.sourceStartMs.toLong())
            .setEndPositionMs((layer.sourceStartMs + layer.endMs - layer.startMs).toLong())
            .build())
        }
        val item = layerMedia.build()
        val layerSequence = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_VIDEO))
        if (layer.startMs > 0) layerSequence.addGap((layer.startMs * 1000).toLong())
        val layerItem = EditedMediaItem.Builder(item).setRemoveAudio(true)
        if (layer.isPhoto) layerItem.setFrameRate(30)
        layerSequence.addItem(layerItem.build())
        val tailUs = ((outputDurationMs - layer.endMs) * 1000).toLong()
        if (tailUs > 0) layerSequence.addGap(tailUs)
        layerSequence.build()
      }
      val builder = Composition.Builder(layerSequences + sequence)
      if (frontToBack.isNotEmpty()) builder.setVideoCompositorSettings(object : VideoCompositorSettings {
        override fun getOutputSize(inputSizes: List<Size>): Size = Size(options.width, options.height)

        override fun getOverlaySettings(inputId: Int, presentationTimeUs: Long): OverlaySettings {
          if (baseLayer != null && inputId >= frontToBack.size) {
            val size = (options.width * 0.4 * baseLayer.scale / baseLayer.width).toFloat()
            return StaticOverlaySettings.Builder()
              .setAlphaScale(1f)
              .setBackgroundFrameAnchor((baseLayer.x * 2 - 1).toFloat(), (1 - baseLayer.y * 2).toFloat())
              .setScale(size, size)
              .setRotationDegrees((-baseLayer.rotation * 180 / Math.PI).toFloat())
              .build()
          }
          val layer = frontToBack.getOrNull(inputId) ?: return StaticOverlaySettings.Builder().build()
          val visible = presentationTimeUs >= layer.startMs * 1000 && presentationTimeUs < layer.endMs * 1000
          val size = (options.width * 0.4 * layer.scale / layer.width).toFloat()
          return StaticOverlaySettings.Builder()
            .setAlphaScale(if (visible) 1f else 0f)
            .setBackgroundFrameAnchor((layer.x * 2 - 1).toFloat(), (1 - layer.y * 2).toFloat())
            .setScale(size, size)
            .setRotationDegrees((-layer.rotation * 180 / Math.PI).toFloat())
            .build()
        }
      })
      val compositionEffects = mutableListOf<Effect>()
      if (clipAnimations.isNotEmpty()) {
        val windows = clipAnimations.map {
          ClipAnimationWindow((it.startMs * 1000.0).toLong(), (it.endMs * 1000.0).toLong(), it.type)
        }.sortedBy { it.startUs }
        compositionEffects.add(ClipAnimationTransform(windows))
      }
      val zoomCenters = options.punchZoomCentersMs.orEmpty()
        .filter { it.isFinite() && it >= 0.0 }
        .map { (it * 1000.0).toLong() }
        .sorted()
      val zoomDurationMs = if (options.punchZoomDurationMs.isFinite()) {
        options.punchZoomDurationMs.coerceIn(0.0, 2000.0)
      } else {
        0.0
      }
      if (zoomCenters.isNotEmpty() && zoomDurationMs > 0.0) {
        compositionEffects.add(
          PunchZoomTransform(
            centerTimesUs = zoomCenters.toLongArray(),
            halfWindowUs = ((zoomDurationMs * 500.0).toLong()).coerceAtLeast(1L),
            strength = 0.12f,
          )
        )
      }
      val magicCenters = options.magicZoomCentersMs.orEmpty().filter { it.isFinite() && it >= 0 }
        .map { (it * 1000).toLong() }.toLongArray()
      if (magicCenters.isNotEmpty() && options.magicZoomStrength > 0) {
        compositionEffects.add(PunchZoomTransform(magicCenters, 160_000L, options.magicZoomStrength.coerceIn(0.0, 0.2).toFloat()))
      }
      if (options.magicDriftStrength > 0) {
        compositionEffects.add(MagicDriftTransform((outputDurationMs * 1000).toLong().coerceAtLeast(1L),
          options.magicDriftStrength.coerceIn(0.0, 0.22).toFloat()))
      }
      if (fourWindows.isNotEmpty()) compositionEffects.add(FourVideoEffect(fourWindows))
      if (overlays.isNotEmpty()) compositionEffects.add(OverlayEffect(overlays))
      if (compositionEffects.isNotEmpty()) {
        builder.setEffects(Effects(emptyList<AudioProcessor>(), compositionEffects))
      }
      composition = builder.build()
    } catch (error: Throwable) {
      bitmapCache.values.forEach { it.recycle() }
      cleanupReverseFiles()
      promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not prepare the timeline.", error)
      return
    }
    val expectedDurationMs = outputDurationMs.toLong()
    val outputFile = File(context.cacheDir, "esogram-video-export-${UUID.randomUUID()}.mp4")

    // Media3 Transformer must be created and started on the main looper.
    Handler(Looper.getMainLooper()).post {
      try {
        val transformer = Transformer.Builder(context)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              bitmapCache.values.forEach { it.recycle() }
              cleanupReverseFiles()
              if (!outputFile.exists() || outputFile.length() <= 0L) {
                outputFile.delete()
                promise.reject("ERR_VIDEO_EXPORT", "The exported video is empty.", null)
                return
              }
              val actualDurationMs = readDurationMs(context, outputFile) ?: expectedDurationMs
              promise.resolve(
                mapOf(
                  "uri" to Uri.fromFile(outputFile).toString(),
                  "durationMs" to actualDurationMs,
                )
              )
            }

            override fun onError(
              composition: Composition,
              exportResult: ExportResult,
              exportException: ExportException,
            ) {
              bitmapCache.values.forEach { it.recycle() }
              cleanupReverseFiles()
              outputFile.delete()
              Log.e("VideoExporter", "Export failed (${exportException.errorCodeName})", exportException)
              val message = exportException.message ?: "Video export failed"
              promise.reject("ERR_VIDEO_EXPORT", "$message (${exportException.errorCodeName})", exportException)
            }
          })
          .build()

        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Throwable) {
        bitmapCache.values.forEach { it.recycle() }
        cleanupReverseFiles()
        outputFile.delete()
        promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not start video export.", error)
      }
    }
  }

  private data class ClipAnimationWindow(val startUs: Long, val endUs: Long, val type: String)

  /** Applies each clip's motion animation over its own output-time window. */
  private class ClipAnimationTransform(private val windows: List<ClipAnimationWindow>) : MatrixTransformation {
    private val matrix = Matrix()

    override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(inputWidth, inputHeight)

    override fun getMatrix(presentationTimeUs: Long): Matrix {
      matrix.reset()
      val window = windows.firstOrNull { presentationTimeUs >= it.startUs && presentationTimeUs < it.endUs }
        ?: return matrix
      val span = (window.endUs - window.startUs).coerceAtLeast(1L).toDouble()
      val t = ((presentationTimeUs - window.startUs).toDouble() / span).coerceIn(0.0, 1.0)
      var scale = 1.0
      var offsetX = 0.0
      var offsetY = 0.0
      when (window.type) {
        "Zoom in" -> scale = 1.0 + 0.12 * easeInOut(t)
        "Zoom out" -> scale = 1.12 - 0.12 * easeInOut(t)
        "Pulse" -> scale = 1.0 + 0.06 * (0.5 - 0.5 * kotlin.math.cos(t * Math.PI * 4.0))
        "Bounce" -> {
          val decay = (1.0 - t) * (1.0 - t)
          scale = 1.0 + 0.12 * decay * kotlin.math.abs(kotlin.math.cos(t * Math.PI * 3.0))
        }
        "Shake" -> {
          val decay = 1.0 - t
          scale = 1.08
          offsetX = 0.018 * decay * kotlin.math.sin(t * Math.PI * 12.0)
          offsetY = 0.012 * decay * kotlin.math.cos(t * Math.PI * 10.0)
        }
      }
      if (scale != 1.0 || offsetX != 0.0 || offsetY != 0.0) {
        matrix.postScale(scale.toFloat(), scale.toFloat())
        matrix.postTranslate((offsetX * 2.0).toFloat(), (-offsetY * 2.0).toFloat())
      }
      return matrix
    }

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false

    private fun easeInOut(value: Double): Double = value * value * (3.0 - 2.0 * value)
  }

  /** Smoothly zooms the composited frame around each AutoCut punch-zoom cut time. */
  private class MagicDriftTransform(private val durationUs: Long, private val strength: Float) : MatrixTransformation {
    override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(inputWidth, inputHeight)

    override fun getMatrix(presentationTimeUs: Long): Matrix {
      val scale = 1f + strength * (presentationTimeUs.toFloat() / durationUs).coerceIn(0f, 1f)
      return Matrix().apply { setScale(scale, scale) }
    }

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
  }

  private class PunchZoomTransform(
    private val centerTimesUs: LongArray,
    private val halfWindowUs: Long,
    private val strength: Float,
  ) : MatrixTransformation {
    private val matrix = Matrix()

    override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(inputWidth, inputHeight)

    override fun getMatrix(presentationTimeUs: Long): Matrix {
      matrix.reset()
      var peak = 0f
      for (center in centerTimesUs) {
        val distance = kotlin.math.abs(presentationTimeUs - center)
        if (distance < halfWindowUs) {
          val progress = 1f - distance.toFloat() / halfWindowUs.toFloat()
          if (progress > peak) peak = progress
        }
      }
      if (peak > 0f) {
        val zoom = 1f + strength * peak
        matrix.postScale(zoom, zoom)
      }
      return matrix
    }

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
  }

  /** Zooms around the frame centre, then moves the result by a share of the frame. */
  private class FrameTransform(
    private val scale: Float,
    private val offsetX: Float,
    private val offsetY: Float,
    private val flipHorizontal: Boolean,
    private val flipVertical: Boolean,
  ) : MatrixTransformation {
    private val matrix = Matrix()

    override fun configure(inputWidth: Int, inputHeight: Int): Size {
      matrix.reset()
      matrix.postScale(
        if (flipHorizontal) -scale else scale,
        if (flipVertical) -scale else scale,
      )
      // NDC coordinates run from -1 to 1. Screen Y points down, so the Y offset flips.
      matrix.postTranslate(offsetX * 2f, -offsetY * 2f)
      return Size(inputWidth, inputHeight)
    }

    override fun getMatrix(presentationTimeUs: Long): Matrix = matrix

    override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
  }

  private class TimedBitmapOverlay(
    private val bitmap: Bitmap,
    private val startUs: Long,
    private val endUs: Long,
    private val pulsePeriodUs: Long,
    private val opacity: Float,
    private val fadeInUs: Long,
    private val fadeOutUs: Long,
  ) : BitmapOverlay() {
    private var scaleX = 1f
    private var scaleY = 1f

    override fun configure(videoSize: Size) {
      if (videoSize.width > 0 && videoSize.height > 0 && bitmap.width > 0 && bitmap.height > 0) {
        scaleX = videoSize.width.toFloat() / bitmap.width.toFloat()
        scaleY = videoSize.height.toFloat() / bitmap.height.toFloat()
      }
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
      val visible = presentationTimeUs >= startUs && presentationTimeUs < endUs
      var alpha = opacity
      if (visible) {
        val elapsed = presentationTimeUs - startUs
        val remaining = endUs - presentationTimeUs
        if (pulsePeriodUs > 0) {
          alpha *= (0.82 + 0.18 * kotlin.math.cos(2 * Math.PI * (elapsed % pulsePeriodUs) / pulsePeriodUs)).toFloat()
        }
        if (fadeInUs > 0L && elapsed < fadeInUs) {
          alpha *= (elapsed.toFloat() / fadeInUs.toFloat()).coerceIn(0f, 1f)
        }
        if (fadeOutUs > 0L && remaining < fadeOutUs) {
          alpha *= (remaining.toFloat() / fadeOutUs.toFloat()).coerceIn(0f, 1f)
        }
      } else {
        alpha = 0f
      }
      return StaticOverlaySettings.Builder()
        .setAlphaScale(alpha)
        .setScale(scaleX, scaleY)
        .build()
    }
  }

  /**
   * One overlay slot that swaps between timed PNGs (for example karaoke word highlight).
   * Only the current PNG stays in memory, so a line with many words uses one texture.
   */
  private class TimedBitmapSequenceOverlay(
    private val context: Context,
    private val frames: List<Triple<String, Long, Long>>,
    private val pulsePeriodUs: Long,
    private val opacity: Float,
    private val fadeInUs: Long,
    private val fadeOutUs: Long,
  ) : BitmapOverlay() {
    private var lockedBitmap: Bitmap? = null
    private var loadedIndex = -1
    private var videoWidth = 0
    private var videoHeight = 0

    override fun configure(videoSize: Size) {
      videoWidth = videoSize.width
      videoHeight = videoSize.height
    }

    private fun activeIndex(presentationTimeUs: Long): Int {
      for (index in frames.indices) {
        val (_, startUs, endUs) = frames[index]
        if (presentationTimeUs >= startUs && presentationTimeUs < endUs) return index
      }
      return -1
    }

    @Synchronized
    private fun bitmapFor(index: Int): Bitmap? {
      if (index == loadedIndex && lockedBitmap != null) return lockedBitmap
      if (index !in frames.indices) return lockedBitmap
      val next = VideoExporter.decodeBitmap(context, frames[index].first) ?: return lockedBitmap
      val previous = lockedBitmap
      lockedBitmap = next
      loadedIndex = index
      if (previous !== next) previous?.recycle()
      return next
    }

    @Synchronized
    override fun getBitmap(presentationTimeUs: Long): Bitmap {
      val active = activeIndex(presentationTimeUs)
      val target = if (active >= 0) active else if (loadedIndex >= 0) loadedIndex else 0
      return bitmapFor(target)
        ?: throw VideoFrameProcessingException("Could not read an overlay image.")
    }

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
      val index = activeIndex(presentationTimeUs)
      var alpha = if (index >= 0) opacity else 0f
      val bitmap = lockedBitmap
      if (index >= 0 && bitmap != null) {
        val (_, startUs, endUs) = frames[index]
        val elapsed = presentationTimeUs - startUs
        val remaining = endUs - presentationTimeUs
        if (pulsePeriodUs > 0) {
          alpha *= (0.82 + 0.18 * kotlin.math.cos(2 * Math.PI * (elapsed % pulsePeriodUs) / pulsePeriodUs)).toFloat()
        }
        if (fadeInUs > 0L && elapsed < fadeInUs) {
          alpha *= (elapsed.toFloat() / fadeInUs.toFloat()).coerceIn(0f, 1f)
        }
        if (fadeOutUs > 0L && remaining < fadeOutUs) {
          alpha *= (remaining.toFloat() / fadeOutUs.toFloat()).coerceIn(0f, 1f)
        }
      }
      val scaleX = if (bitmap != null && bitmap.width > 0 && videoWidth > 0) videoWidth.toFloat() / bitmap.width else 1f
      val scaleY = if (bitmap != null && bitmap.height > 0 && videoHeight > 0) videoHeight.toFloat() / bitmap.height else 1f
      return StaticOverlaySettings.Builder()
        .setAlphaScale(alpha)
        .setScale(scaleX, scaleY)
        .build()
    }

    @Synchronized
    override fun release() {
      super.release()
      loadedIndex = -1
      lockedBitmap?.recycle()
      lockedBitmap = null
    }
  }

  internal fun decodeBitmap(context: Context, uri: String): Bitmap? {
    val parsed = try {
      Uri.parse(uri)
    } catch (_: Throwable) {
      null
    }
    if (parsed != null && parsed.scheme == "file") {
      val path = parsed.path ?: return null
      return BitmapFactory.decodeFile(path)
    }
    if (parsed != null && parsed.scheme != null) {
      return runCatching {
        val stream: InputStream? = context.contentResolver.openInputStream(parsed)
        stream?.use { BitmapFactory.decodeStream(it) }
      }.getOrNull()
    }
    return BitmapFactory.decodeFile(uri)
  }

  private fun readDurationMs(context: Context, file: File): Long? {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(context, Uri.fromFile(file))
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
    } catch (_: Throwable) {
      null
    } finally {
      runCatching { retriever.release() }
    }
  }
}
