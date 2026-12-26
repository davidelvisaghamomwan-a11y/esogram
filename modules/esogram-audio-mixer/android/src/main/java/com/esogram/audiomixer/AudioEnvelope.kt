package com.esogram.audiomixer

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.SystemClock
import java.nio.ByteOrder
import kotlin.math.ceil
import kotlin.math.sqrt

/** Read short RMS windows from a bounded part of a song without changing it. */
internal object AudioEnvelope {
  private const val WINDOW_MS = 20
  private const val MAX_DURATION_MS = 30_000.0
  private const val CODEC_WAIT_US = 10_000L
  private const val DECODE_TIMEOUT_MS = 30_000L

  fun read(context: Context, source: String, startMs: Double, durationMs: Double): Map<String, Any> {
    require(startMs.isFinite() && startMs >= 0 && startMs <= 86_400_000 &&
      durationMs.isFinite() && durationMs >= 500 && durationMs <= MAX_DURATION_MS) {
      "Invalid audio analysis range"
    }
    val uri = Uri.parse(source)
    require(uri.scheme in setOf("file", "content", "http", "https")) { "Unsupported audio source" }
    val count = ceil(durationMs / WINDOW_MS).toInt()
    val sums = DoubleArray(count)
    val samples = IntArray(count)
    val startUs = (startMs * 1000).toLong()
    val endUs = startUs + (durationMs * 1000).toLong()
    val extractor = MediaExtractor()
    var decoder: MediaCodec? = null
    var started = false
    try {
      if (uri.scheme == "http" || uri.scheme == "https") extractor.setDataSource(source, emptyMap())
      else extractor.setDataSource(context, uri, null)
      val index = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: throw IllegalArgumentException("No audio track found")
      val format = extractor.getTrackFormat(index)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: throw IllegalArgumentException("Unknown audio format")
      extractor.selectTrack(index)
      extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      val codec = MediaCodec.createDecoderByType(mime)
      decoder = codec
      codec.configure(format, null, null, 0)
      codec.start()
      started = true
      var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      var encoding = AudioFormat.ENCODING_PCM_16BIT
      var inputEnded = false
      var outputEnded = false
      val info = MediaCodec.BufferInfo()
      val deadline = SystemClock.elapsedRealtime() + DECODE_TIMEOUT_MS
      while (!outputEnded && SystemClock.elapsedRealtime() < deadline) {
        if (!inputEnded) {
          val inputIndex = codec.dequeueInputBuffer(CODEC_WAIT_US)
          if (inputIndex >= 0) {
            val buffer = codec.getInputBuffer(inputIndex) ?: throw IllegalStateException("Missing audio input buffer")
            buffer.clear()
            val time = extractor.sampleTime
            val size = if (time < 0 || time >= endUs + 500_000) -1 else extractor.readSampleData(buffer, 0)
            if (size < 0) {
              codec.queueInputBuffer(inputIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputEnded = true
            } else {
              codec.queueInputBuffer(inputIndex, 0, size, time, 0)
              extractor.advance()
            }
          }
        }
        when (val outputIndex = codec.dequeueOutputBuffer(info, CODEC_WAIT_US)) {
          MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            val output = codec.outputFormat
            rate = output.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            channels = output.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            encoding = if (output.containsKey(MediaFormat.KEY_PCM_ENCODING)) output.getInteger(MediaFormat.KEY_PCM_ENCODING)
              else AudioFormat.ENCODING_PCM_16BIT
            require(rate in 1..384_000 && channels in 1..8 &&
              (encoding == AudioFormat.ENCODING_PCM_16BIT || encoding == AudioFormat.ENCODING_PCM_FLOAT)) {
              "Unsupported decoded audio format"
            }
          }
          MediaCodec.INFO_TRY_AGAIN_LATER, MediaCodec.INFO_OUTPUT_BUFFERS_CHANGED -> Unit
          else -> if (outputIndex >= 0) {
            val buffer = codec.getOutputBuffer(outputIndex)
            if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
              val bytesPerSample = if (encoding == AudioFormat.ENCODING_PCM_FLOAT) 4 else 2
              val frameBytes = channels * bytesPerSample
              buffer.order(ByteOrder.LITTLE_ENDIAN)
              buffer.position(info.offset)
              buffer.limit(info.offset + info.size)
              val frames = info.size / frameBytes
              for (frame in 0 until frames) {
                val timeUs = info.presentationTimeUs + frame.toLong() * 1_000_000L / rate
                var energy = 0.0
                for (channel in 0 until channels) {
                  val value = if (bytesPerSample == 4) buffer.float.toDouble() else buffer.short.toDouble() / 32768.0
                  energy += if (value.isFinite()) value * value else 0.0
                }
                if (timeUs >= startUs && timeUs < endUs) {
                  val bucket = ((timeUs - startUs) / (WINDOW_MS * 1000L)).toInt()
                  if (bucket in sums.indices) { sums[bucket] += energy / channels; samples[bucket] += 1 }
                }
              }
            }
            outputEnded = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
            codec.releaseOutputBuffer(outputIndex, false)
          }
        }
      }
      check(outputEnded) { "Audio analysis timed out" }
      check(samples.any { it > 0 }) { "Could not decode the selected audio" }
      return mapOf("intervalMs" to WINDOW_MS, "levels" to sums.indices.map { index ->
        if (samples[index] == 0) 0.0 else sqrt(sums[index] / samples[index])
      })
    } finally {
      if (started) runCatching { decoder?.stop() }
      runCatching { decoder?.release() }
      extractor.release()
    }
  }
}
