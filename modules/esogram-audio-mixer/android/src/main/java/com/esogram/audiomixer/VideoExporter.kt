package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.OverlaySettings
import androidx.media3.common.audio.DefaultGainProvider
import androidx.media3.common.audio.GainProcessor
import androidx.media3.common.audio.ToInt16PcmAudioProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.C
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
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
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

/** Exports kept source segments, timed PNG overlays and an optional soundtrack. */
@androidx.annotation.OptIn(UnstableApi::class)
object VideoExporter {
  fun export(
    context: Context,
    videoUri: String,
    options: VideoExportOptions,
    promise: Promise,
  ) {
    if (videoUri.isBlank()) {
      promise.reject("ERR_VIDEO_EXPORT", "Choose a video first.", null)
      return
    }

    val sourceDurationMs = readDurationMs(context, videoUri)
    if (sourceDurationMs == null || sourceDurationMs <= 0L) {
      promise.reject("ERR_VIDEO_EXPORT", "Could not read the selected video's duration.", null)
      return
    }
    val segments = options.segments.orEmpty()
      .filter {
        it.startMs.isFinite() && it.endMs.isFinite() && it.speed.isFinite() &&
          it.startMs >= 0.0 && it.endMs <= sourceDurationMs.toDouble() &&
          it.endMs - it.startMs > 10.0 && it.speed >= 0.25 && it.speed <= 4.0
      }
    if (segments.isEmpty()) {
      promise.reject("ERR_VIDEO_EXPORT", "Nothing to export. Keep at least one valid clip inside the source video.", null)
      return
    }

    val overlays = mutableListOf<TextureOverlay>()
    try {
      options.overlays.orEmpty().forEach { overlay ->
        if (overlay.imageUri.isBlank()) return@forEach
        val startMs = max(0.0, overlay.startMs)
        val endMs = overlay.endMs
        if (endMs <= startMs) return@forEach
        val keyframes = overlay.keyframes.orEmpty()
        val supportedEasing = setOf("linear", "ease-in", "ease-out", "ease-in-out")
        keyframes.forEach { frame ->
          if (!frame.timeMs.isFinite() || frame.timeMs < 0.0 ||
            frame.x?.isFinite() == false || frame.y?.isFinite() == false ||
            frame.scale?.let { !it.isFinite() || it <= 0.0 } == true ||
            frame.rotation?.isFinite() == false ||
            frame.opacity?.let { !it.isFinite() || it < 0.0 || it > 1.0 } == true ||
            frame.easing !in supportedEasing) {
            throw IllegalStateException("An overlay contains an invalid animation keyframe.")
          }
        }
        val bitmap = decodeBitmap(context, overlay.imageUri)
          ?: throw IllegalStateException("Could not read an overlay image.")
        overlays.add(
          TimedBitmapOverlay(
            bitmap = bitmap,
            startUs = (startMs * 1000.0).toLong(),
            endUs = (endMs * 1000.0).toLong(),
            opacity = overlay.opacity.coerceIn(0.0, 1.0).toFloat(),
            baseX = overlay.x.coerceIn(0.0, 1.0).toFloat(),
            baseY = overlay.y.coerceIn(0.0, 1.0).toFloat(),
            baseScale = overlay.scale.coerceIn(0.01, 20.0).toFloat(),
            baseRotation = overlay.rotation.toFloat(),
            overlayWidth = overlay.width,
            overlayHeight = overlay.height,
            keyframes = keyframes,
          )
        )
      }
    } catch (error: Throwable) {
      promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not read an overlay image.", error)
      return
    }

    val editedItems = segments.map { segment ->
      val mediaItem = MediaItem.Builder()
        .setUri(Uri.parse(videoUri))
        .setClippingConfiguration(
          MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(segment.startMs.toLong())
            .setEndPositionMs(segment.endMs.toLong())
            .build()
        )
        .build()
      val speed = segment.speed.toFloat()
      EditedMediaItem.Builder(mediaItem)
        .setRemoveAudio(options.muted)
        .setSpeed(object : SpeedProvider {
          override fun getSpeed(presentationTimeUs: Long): Float = speed
          override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
        })
        .build()
    }

    val visualSequence = EditedMediaItemSequence.withAudioAndVideoFrom(editedItems)
    val sequences = mutableListOf(visualSequence)
    val expectedDurationMs = segments.sumOf { max(1.0, (it.endMs - it.startMs) / it.speed).toLong() }

    // Each soundtrack/voiceover is an independent audio-only sequence mixed
    // alongside the visual sequence. Legacy music fields remain supported.
    val requestedTracks = options.audioTracks.orEmpty().toMutableList()
    if (requestedTracks.isEmpty() && options.musicUri.isNotBlank() && options.musicDurationMs > 0.0) {
      requestedTracks.add(VideoAudioTrackOption().apply {
        id = "legacy-music"
        uri = options.musicUri
        sourceStartMs = options.musicStartMs
        sourceEndMs = options.musicStartMs + options.musicDurationMs
        volume = options.musicVolume
      })
    }
    val audioIds = HashSet<String>()
    for (track in requestedTracks) {
      if (track.id.isBlank() || !audioIds.add(track.id) || track.uri.isBlank() ||
        !track.startAtMs.isFinite() || !track.sourceStartMs.isFinite() || !track.sourceEndMs.isFinite() ||
        track.startAtMs < 0.0 || track.startAtMs >= expectedDurationMs ||
        track.sourceStartMs < 0.0 || track.sourceEndMs <= track.sourceStartMs ||
        !track.volume.isFinite() || track.volume < 0.0 || track.volume > 1.0) {
        promise.reject("ERR_VIDEO_EXPORT", "An audio track has invalid identity, source trim, or volume.", null)
        return
      }
      val sourceDurationMs = readDurationMs(context, track.uri)
      if (sourceDurationMs == null || sourceDurationMs <= 0L) {
        promise.reject("ERR_VIDEO_EXPORT", "Could not read the selected audio track.", null)
        return
      }
      if (track.sourceEndMs > sourceDurationMs.toDouble()) {
        promise.reject("ERR_VIDEO_EXPORT", "An audio track trim extends beyond the source file.", null)
        return
      }
      val sourceStartMs = track.sourceStartMs.toLong()
      val requestedDurationMs = (track.sourceEndMs - track.sourceStartMs).toLong()
      val remainingTimelineMs = expectedDurationMs - track.startAtMs.toLong()
      val clipDurationMs = min(requestedDurationMs, remainingTimelineMs)
      if (clipDurationMs <= 0L) {
        promise.reject("ERR_VIDEO_EXPORT", "An audio track trim is outside the export timeline.", null)
        return
      }
      val audioItem = MediaItem.Builder()
        .setUri(Uri.parse(track.uri))
        .setClippingConfiguration(
          MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(sourceStartMs)
            .setEndPositionMs(sourceStartMs + clipDurationMs)
            .build()
        )
        .build()
      val gain = GainProcessor(
        DefaultGainProvider.Builder(track.volume.toFloat()).build()
      )
      val audioEdited = EditedMediaItem.Builder(audioItem)
        .setRemoveVideo(true)
        .setEffects(Effects(listOf(ToInt16PcmAudioProcessor(), gain), emptyList()))
        .build()
      val sequenceItems = mutableListOf<EditedMediaItem>()
      if (track.startAtMs > 0.0) {
        val silenceFile = createSilenceWav(context, track.startAtMs.toLong())
        val silenceItem = MediaItem.fromUri(Uri.fromFile(silenceFile))
        sequenceItems.add(EditedMediaItem.Builder(silenceItem).setRemoveVideo(true).build())
      }
      sequenceItems.add(audioEdited)
      sequences.add(EditedMediaItemSequence.withAudioFrom(sequenceItems))
    }

    // Fade-through-black transitions are timed against the assembled output timeline.
    options.transitions.orEmpty().forEach { transition ->
      if (transition.style != "fade-black" || !transition.atMs.isFinite() ||
        !transition.durationMs.isFinite() || transition.atMs < 0.0 ||
        transition.atMs > expectedDurationMs.toDouble() ||
        transition.durationMs < 100.0 || transition.durationMs > 2000.0) {
        promise.reject("ERR_VIDEO_EXPORT", "A video transition has invalid timing or style.", null)
        return
      }
      val halfUs = (transition.durationMs * 500.0).toLong() * 1000L
      val centerUs = (transition.atMs * 1000.0).toLong()
      val black = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.BLACK) }
      overlays.add(FadeBlackOverlay(black, max(0L, centerUs - halfUs), centerUs + halfUs))
    }
    val compositionBuilder = Composition.Builder(sequences)
    if (overlays.isNotEmpty()) {
      val videoEffects: List<Effect> = listOf(OverlayEffect(overlays))
      compositionBuilder.setEffects(Effects(emptyList(), videoEffects))
    }
    val composition = compositionBuilder.build()
    val outputFile = File(context.cacheDir, "esogram-video-export-${System.currentTimeMillis()}.mp4")

    Handler(Looper.getMainLooper()).post {
      val transformer = Transformer.Builder(context)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            if (!outputFile.exists() || outputFile.length() <= 0L) {
              promise.reject("ERR_VIDEO_EXPORT", "The exported video is empty.", null)
              return
            }
            val actualDurationMs = readDurationMs(context, Uri.fromFile(outputFile).toString())
            if (actualDurationMs == null || actualDurationMs <= 0L) {
              outputFile.delete()
              promise.reject("ERR_VIDEO_EXPORT", "The exported MP4 could not be decoded or has no valid duration.", null)
              return
            }
            promise.resolve(mapOf("uri" to Uri.fromFile(outputFile).toString(), "durationMs" to actualDurationMs))
          }

          override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            outputFile.delete()
            val message = exportException.message ?: "Video export failed"
            promise.reject("ERR_VIDEO_EXPORT", "$message (${exportException.errorCodeName})", exportException)
          }
        })
        .build()

      try {
        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Throwable) {
        outputFile.delete()
        promise.reject("ERR_VIDEO_EXPORT", error.message ?: "Could not start video export.", error)
      }
    }
  }

  private class FadeBlackOverlay(
    private val bitmap: Bitmap,
    private val startUs: Long,
    private val endUs: Long,
  ) : BitmapOverlay() {
    private var scaleX = 1f
    private var scaleY = 1f
    override fun configure(videoSize: Size) {
      if (videoSize.width > 0 && videoSize.height > 0 && bitmap.width > 0 && bitmap.height > 0) {
        // The fade layer is a full-frame black bitmap; fit it to the output frame.
        scaleX = videoSize.width.toFloat() / bitmap.width.toFloat()
        scaleY = videoSize.height.toFloat() / bitmap.height.toFloat()
      }
    }
    override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap
    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
      val duration = (endUs - startUs).coerceAtLeast(1L).toFloat()
      val progress = ((presentationTimeUs - startUs).toFloat() / duration).coerceIn(0f, 1f)
      val alpha = if (progress <= 0.5f) progress * 2f else (1f - progress) * 2f
      return StaticOverlaySettings.Builder().setAlphaScale(alpha).setScale(scaleX, scaleY).build()
    }
  }

  private class TimedBitmapOverlay(
    private val bitmap: Bitmap,
    private val startUs: Long,
    private val endUs: Long,
    private val opacity: Float,
    private val baseX: Float,
    private val baseY: Float,
    private val baseScale: Float,
    private val baseRotation: Float,
    private val overlayWidth: Double,
    private val overlayHeight: Double,
    private val keyframes: List<VideoOverlayKeyframeOption>,
  ) : BitmapOverlay() {
    private var scaleX = 1f
    private var scaleY = 1f

    override fun configure(videoSize: Size) {
      if (videoSize.width > 0 && videoSize.height > 0 && bitmap.width > 0 && bitmap.height > 0) {
        scaleX = if (overlayWidth > 0.0) overlayWidth.toFloat() / videoSize.width.toFloat() else videoSize.width.toFloat() / bitmap.width.toFloat()
        scaleY = if (overlayHeight > 0.0) overlayHeight.toFloat() / videoSize.height.toFloat() else videoSize.height.toFloat() / bitmap.height.toFloat()
      }
    }

    override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap

    private data class Transform(val x: Float, val y: Float, val scale: Float, val rotation: Float, val opacity: Float)
    private fun resolve(timeMs: Double): Transform {
      val frames = keyframes.sortedBy { it.timeMs }
      fun value(frame: VideoOverlayKeyframeOption, selector: (VideoOverlayKeyframeOption) -> Double?): Double? = selector(frame)
      fun read(frame: VideoOverlayKeyframeOption, selector: (VideoOverlayKeyframeOption) -> Double?, fallback: Double) = value(frame, selector) ?: fallback
      if (frames.isEmpty()) return Transform(baseX, baseY, baseScale, baseRotation, opacity)
      val first = frames.first()
      val last = frames.last()
      if (timeMs <= first.timeMs) return Transform(
        read(first, { it.x }, baseX.toDouble()).toFloat(), read(first, { it.y }, baseY.toDouble()).toFloat(),
        read(first, { it.scale }, baseScale.toDouble()).toFloat(), read(first, { it.rotation }, baseRotation.toDouble()).toFloat(),
        read(first, { it.opacity }, opacity.toDouble()).toFloat())
      if (timeMs >= last.timeMs) return Transform(
        read(last, { it.x }, baseX.toDouble()).toFloat(), read(last, { it.y }, baseY.toDouble()).toFloat(),
        read(last, { it.scale }, baseScale.toDouble()).toFloat(), read(last, { it.rotation }, baseRotation.toDouble()).toFloat(),
        read(last, { it.opacity }, opacity.toDouble()).toFloat())
      val rightIndex = frames.indexOfFirst { it.timeMs >= timeMs }.coerceAtLeast(1)
      val left = frames[rightIndex - 1]
      val right = frames[rightIndex]
      var t = ((timeMs - left.timeMs) / (right.timeMs - left.timeMs).coerceAtLeast(1.0)).toFloat().coerceIn(0f, 1f)
      t = when (left.easing) {
        "ease-in" -> t * t
        "ease-out" -> 1f - (1f - t) * (1f - t)
        "ease-in-out" -> if (t < 0.5f) 2f * t * t else 1f - (-2f * t + 2f).let { it * it } / 2f
        else -> t
      }
      fun lerp(a: Double, b: Double) = (a + (b - a) * t).toFloat()
      val ax = read(left, { it.x }, baseX.toDouble()); val bx = read(right, { it.x }, baseX.toDouble())
      val ay = read(left, { it.y }, baseY.toDouble()); val by = read(right, { it.y }, baseY.toDouble())
      val ascale = read(left, { it.scale }, baseScale.toDouble()); val bscale = read(right, { it.scale }, baseScale.toDouble())
      val ar = read(left, { it.rotation }, baseRotation.toDouble()); val br = read(right, { it.rotation }, baseRotation.toDouble())
      val delta = ((br - ar + 540.0) % 360.0) - 180.0
      val ao = read(left, { it.opacity }, opacity.toDouble()); val bo = read(right, { it.opacity }, opacity.toDouble())
      return Transform(lerp(ax, bx), lerp(ay, by), lerp(ascale, bscale), (ar + delta * t).toFloat(), lerp(ao, bo))
    }

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
      val visible = presentationTimeUs >= startUs && presentationTimeUs < endUs
      val transform = resolve((presentationTimeUs - startUs).coerceAtLeast(0L) / 1000.0)
      val relativeScale = (transform.scale / baseScale).coerceIn(0.01f, 20f)
      val rotationDelta = transform.rotation - baseRotation
      return StaticOverlaySettings.Builder()
        .setAlphaScale(if (visible) transform.opacity.coerceIn(0f, 1f) else 0f)
        .setScale(scaleX * relativeScale, scaleY * relativeScale)
        .setRotationDegrees(-rotationDelta)
        .setOverlayFrameAnchor(0f, 0f)
        .setBackgroundFrameAnchor(transform.x * 2f - 1f, 1f - transform.y * 2f)
        .build()
    }
  }

  /** Create a short PCM silence prefix so Media3 can place an audio sequence on the timeline. */
  private fun createSilenceWav(context: Context, durationMs: Long): File {
    val sampleRate = 48000
    val channels = 2
    val bitsPerSample = 16
    val dataSize = (durationMs.coerceAtLeast(1L) * sampleRate * channels * (bitsPerSample / 8) / 1000L).toInt()
    val file = File(context.cacheDir, "esogram-silence-${durationMs}-${System.currentTimeMillis()}.wav")
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    header.put("RIFF".toByteArray(Charsets.US_ASCII))
    header.putInt(36 + dataSize)
    header.put("WAVE".toByteArray(Charsets.US_ASCII))
    header.put("fmt ".toByteArray(Charsets.US_ASCII))
    header.putInt(16)
    header.putShort(1.toShort())
    header.putShort(channels.toShort())
    header.putInt(sampleRate)
    header.putInt(sampleRate * channels * bitsPerSample / 8)
    header.putShort((channels * bitsPerSample / 8).toShort())
    header.putShort(bitsPerSample.toShort())
    header.put("data".toByteArray(Charsets.US_ASCII))
    header.putInt(dataSize)
    FileOutputStream(file).use { output ->
      output.write(header.array())
      val zeros = ByteArray(8192)
      var remaining = dataSize
      while (remaining > 0) {
        val count = min(remaining, zeros.size)
        output.write(zeros, 0, count)
        remaining -= count
      }
    }
    return file
  }

  private fun decodeBitmap(context: Context, uri: String): Bitmap? {
    val parsed = try { Uri.parse(uri) } catch (_: Throwable) { null }
    if (parsed != null && parsed.scheme == "file") return BitmapFactory.decodeFile(parsed.path ?: return null)
    if (parsed != null && parsed.scheme != null) {
      return runCatching { context.contentResolver.openInputStream(parsed)?.use { BitmapFactory.decodeStream(it) } }.getOrNull()
    }
    return BitmapFactory.decodeFile(uri)
  }

  private fun readDurationMs(context: Context, uri: String): Long? {
    val retriever = MediaMetadataRetriever()
    return try {
      val parsed = Uri.parse(uri)
      if (parsed.scheme == "http" || parsed.scheme == "https") retriever.setDataSource(uri, emptyMap())
      else retriever.setDataSource(context, parsed)
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
    } catch (_: Throwable) { null }
    finally { runCatching { retriever.release() } }
  }
}
