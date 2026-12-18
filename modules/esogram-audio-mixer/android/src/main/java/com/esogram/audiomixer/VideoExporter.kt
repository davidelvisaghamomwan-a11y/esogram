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

    val segments = options.segments.orEmpty()
      .filter { it.startMs >= 0.0 && it.endMs - it.startMs > 10.0 && it.speed >= 0.25 && it.speed <= 4.0 }
    if (segments.isEmpty()) {
      promise.reject("ERR_VIDEO_EXPORT", "Nothing to export. Keep at least one clip.", null)
      return
    }

    val overlays = mutableListOf<TextureOverlay>()
    val bitmapCache = HashMap<String, Bitmap>()
    try {
      options.overlays.orEmpty().forEach { overlay ->
        if (overlay.imageUri.isBlank()) return@forEach
        val startMs = max(0.0, overlay.startMs)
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
            opacity = overlay.opacity.coerceIn(0.0, 1.0).toFloat(),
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
      val sourceStartMs = track.sourceStartMs.toLong()
      val requestedDurationMs = (track.sourceEndMs - track.sourceStartMs).toLong()
      val availableMs = readDurationMs(context, track.uri)?.let { max(0L, it - sourceStartMs) } ?: requestedDurationMs
      val clipDurationMs = min(requestedDurationMs, min(availableMs, expectedDurationMs - track.startAtMs.toLong()))
      if (clipDurationMs <= 0L) {
        promise.reject("ERR_VIDEO_EXPORT", "An audio track trim is outside its source file.", null)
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
        !transition.durationMs.isFinite() || transition.durationMs < 100.0 ||
        transition.durationMs > 2000.0) {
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
            val actualDurationMs = readDurationMs(context, Uri.fromFile(outputFile).toString()) ?: expectedDurationMs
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
      if (videoSize.width > 0 && videoSize.height > 0) {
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
      return StaticOverlaySettings.Builder().setAlphaScale(if (visible) opacity else 0f)
        .setScale(scaleX, scaleY).build()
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
