package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.util.Log
import java.io.File
import java.io.RandomAccessFile
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Builds a reversed, silent video for one trimmed clip range.
 *
 * Media3 Transformer 1.9 has no reverse time effect. A native pre-pass decodes
 * the source clip forward once into raw YUV frames in a temporary cache file,
 * then encodes them backward into an H.264 MP4. The normal export pipeline
 * then applies filters, overlays and transitions to this temporary file.
 */
object ReverseVideo {
  private const val MIME = "video/avc"
  private const val FPS = 30
  private const val FRAME_INTERVAL_US = 1_000_000L / FPS
  private const val MAX_FRAMES = 900
  private const val MAX_RAW_BYTES = 800L * 1024L * 1024L

  fun create(
    context: Context,
    sourceUri: String,
    startMs: Double,
    endMs: Double,
    playbackSpeed: Double,
    outputFile: File,
  ): Long {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
      throw IllegalStateException("Reverse needs Android 5 or newer.")
    }
    if (!startMs.isFinite() || !endMs.isFinite() || endMs <= startMs ||
      !playbackSpeed.isFinite() || playbackSpeed !in 0.25..4.0
    ) {
      throw IllegalArgumentException("Invalid reverse range.")
    }
    val retriever = MediaMetadataRetriever()
    var extractor = MediaExtractor()
    var decoder: MediaCodec? = null
    var codec: MediaCodec? = null
    var muxer: MediaMuxer? = null
    var rawFile = File(context.cacheDir, "esogram-reverse-raw-${UUID.randomUUID()}.tmp")
    var raw: RandomAccessFile? = null
    var muxerStarted = false
    try {
      retriever.setDataSource(context, Uri.parse(sourceUri))
      val startUs = (startMs * 1000).roundToLong()
      val endUs = (endMs * 1000).roundToLong()
      val first = retriever.getFrameAtTime(startUs.coerceAtMost(endUs - 1), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        ?: throw IllegalStateException("Could not read a frame to reverse.")
      val width = evenDimension(first.width)
      val height = evenDimension(first.height)
      first.recycle()
      if (width < 16 || height < 16) throw IllegalStateException("This video is too small to reverse.")
      val frameSize = width * height * 3 / 2
      val maxFrames = minOf(MAX_FRAMES.toLong(), (MAX_RAW_BYTES / frameSize).coerceAtLeast(1L)).toInt()

      // Decode the clip forward once into raw YUV frames on disk. Seeking with
      // MediaMetadataRetriever for every frame is very slow on some codecs, and
      // per-pixel RGB conversion is slow too, so copy the decoder planes as is.
      val source = Uri.parse(sourceUri)
      fun openExtractor() {
        val opened = runCatching {
          when (source.scheme) {
            "content" -> {
              val fd = context.contentResolver.openFileDescriptor(source, "r")
                ?: throw IllegalStateException("Could not open the video file.")
              fd.use { extractor.setDataSource(it.fileDescriptor) }
            }
            "file" -> extractor.setDataSource(source.path!!)
            null -> extractor.setDataSource(sourceUri)
            else -> extractor.setDataSource(context, source, null)
          }
        }.isSuccess
        if (opened && extractor.trackCount > 0) return
        runCatching { extractor.release() }
        extractor = MediaExtractor()
        extractor.setDataSource(context, source, null)
      }
      openExtractor()
      var trackIndex = -1
      var trackFormat: MediaFormat? = null
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        val mime = format.getString(MediaFormat.KEY_MIME)
        if (mime == null || !mime.startsWith("video/")) continue
        trackIndex = index
        trackFormat = format
        break
      }
      if (trackIndex < 0 || trackFormat == null) throw IllegalStateException("Could not find a video track to reverse.")
      val rotation = if (trackFormat.containsKey(MediaFormat.KEY_ROTATION)) {
        trackFormat.getInteger(MediaFormat.KEY_ROTATION)
      } else {
        0
      }
      extractor.selectTrack(trackIndex)
      extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      decoder = MediaCodec.createDecoderByType(trackFormat.getString(MediaFormat.KEY_MIME)!!)
      decoder.configure(trackFormat, null, null, 0)
      decoder.start()

      val frameTimes = ArrayList<Long>()
      val frameBytes = ByteArray(frameSize)
      raw = RandomAccessFile(rawFile, "rw")
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var lastStoredUs = Long.MIN_VALUE
      while (!outputDone) {
        if (!inputDone) {
          val inputIndex = decoder.dequeueInputBuffer(20_000L)
          if (inputIndex >= 0) {
            val input = decoder.getInputBuffer(inputIndex)!!
            val sampleTime = extractor.sampleTime
            if (sampleTime < 0 || sampleTime >= endUs) {
              decoder.queueInputBuffer(inputIndex, 0, 0, sampleTime.coerceAtLeast(0), MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              val sampleSize = extractor.readSampleData(input, 0)
              if (sampleSize < 0) {
                decoder.queueInputBuffer(inputIndex, 0, 0, sampleTime.coerceAtLeast(0), MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                inputDone = true
              } else {
                decoder.queueInputBuffer(inputIndex, 0, sampleSize, sampleTime, 0)
                extractor.advance()
              }
            }
          }
        }
        while (true) {
          val outputIndex = decoder.dequeueOutputBuffer(info, 20_000L)
          if (outputIndex == MediaCodec.INFO_TRY_AGAIN_LATER) break
          if (outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) continue
          if (outputIndex < 0) continue
          val endOfStream = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
          if (info.size > 0 && info.presentationTimeUs >= startUs && info.presentationTimeUs < endUs &&
            (lastStoredUs == Long.MIN_VALUE || info.presentationTimeUs - lastStoredUs >= FRAME_INTERVAL_US - 4_000L)
          ) {
            if (frameTimes.size >= maxFrames) throw IllegalStateException("This clip is too long to reverse. Use a shorter clip.")
            val image = decoder.getOutputImage(outputIndex)
            if (image != null) {
              readYuvFrame(image, frameBytes, width, height, rotation)
              image.close()
              raw.write(frameBytes)
              frameTimes.add(info.presentationTimeUs)
              lastStoredUs = info.presentationTimeUs
            }
          }
          decoder.releaseOutputBuffer(outputIndex, false)
          if (endOfStream) {
            outputDone = true
            break
          }
        }
      }
      runCatching { decoder.stop() }
      runCatching { decoder.release() }
      decoder = null
      Log.d("ReverseVideo", "decoded ${frameTimes.size} frames")
      if (frameTimes.isEmpty()) throw IllegalStateException("Could not decode frames to reverse.")

      val outputDurationMs = max(1L, ((endMs - startMs) / playbackSpeed).roundToLong())
      val frameCount = max(1, (outputDurationMs / 1000.0 * FPS).roundToInt())
      val format = MediaFormat.createVideoFormat(MIME, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        setInteger(MediaFormat.KEY_BIT_RATE, max(2_000_000, width * height * 4))
        setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      }
      codec = MediaCodec.createEncoderByType(MIME)
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      var muxerTrack = -1
      val bufferInfo = MediaCodec.BufferInfo()

      fun drain(waitMs: Long): Boolean {
        while (true) {
          val outIndex = codec.dequeueOutputBuffer(bufferInfo, waitMs)
          if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) return false
          if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            if (!muxerStarted) {
              muxerTrack = muxer!!.addTrack(codec.outputFormat)
              muxer!!.start()
              muxerStarted = true
            }
            continue
          }
          if (outIndex < 0) continue
          val output = codec.getOutputBuffer(outIndex)
          if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
            bufferInfo.size = 0
          }
          if (output != null && bufferInfo.size > 0 && muxerStarted) {
            output.position(bufferInfo.offset)
            output.limit(bufferInfo.offset + bufferInfo.size)
            muxer!!.writeSampleData(muxerTrack, output, bufferInfo)
          }
          codec.releaseOutputBuffer(outIndex, false)
          if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return true
        }
      }

      fun nearestFrame(targetUs: Long): Int {
        var low = 0
        var high = frameTimes.size - 1
        while (low < high) {
          val mid = (low + high) / 2
          if (frameTimes[mid] < targetUs) low = mid + 1 else high = mid
        }
        if (low > 0 && abs(frameTimes[low - 1] - targetUs) <= abs(frameTimes[low] - targetUs)) {
          low -= 1
        }
        return low
      }

      for (index in 0 until frameCount) {
        val outputSeconds = index.toDouble() / FPS
        val sourceUs = ((endMs - outputSeconds * playbackSpeed * 1000.0) * 1000.0)
          .roundToLong().coerceIn(startUs, max(startUs, endUs - 1000L))
        val sourceIndex = nearestFrame(sourceUs)
        raw.seek(sourceIndex.toLong() * frameSize)
        raw.readFully(frameBytes)
        var inputIndex = -1
        var attempts = 0
        while (inputIndex < 0) {
          drain(10_000L)
          inputIndex = codec.dequeueInputBuffer(10_000L)
          attempts += 1
          if (attempts > 6000) throw IllegalStateException("Reverse encoder did not accept the frame.")
        }
        val capacity = runCatching { codec.getInputBuffer(inputIndex)?.capacity() ?: frameSize }.getOrDefault(frameSize)
        val image = codec.getInputImage(inputIndex)
          ?: throw IllegalStateException("Reverse encoder has no input image.")
        writeYuvFrame(image, frameBytes, width, height)
        codec.queueInputBuffer(inputIndex, 0, minOf(frameSize, capacity), index * FRAME_INTERVAL_US, 0)
        drain(0L)
      }
      var eosIndex = -1
      var attempts = 0
      while (eosIndex < 0) {
        drain(10_000L)
        eosIndex = codec.dequeueInputBuffer(10_000L)
        attempts += 1
        if (attempts > 6000) throw IllegalStateException("Reverse encoder did not finish.")
      }
      codec.queueInputBuffer(eosIndex, 0, 0, frameCount * FRAME_INTERVAL_US, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
      var finished = false
      var waits = 0
      while (!finished && waits < 6000) {
        finished = drain(10_000L)
        waits += 1
      }
      if (!finished) throw IllegalStateException("Reverse encoder did not finish.")
      Log.d("ReverseVideo", "encoded $frameCount frames")
      return (frameCount * FRAME_INTERVAL_US) / 1000L
    } catch (error: Throwable) {
      outputFile.delete()
      throw error
    } finally {
      runCatching { raw?.close() }
      runCatching { rawFile.delete() }
      rawFile = File("/nonexistent")
      runCatching { decoder?.stop() }
      runCatching { decoder?.release() }
      runCatching { codec?.stop() }
      runCatching { codec?.release() }
      if (muxer != null) {
        if (muxerStarted) runCatching { muxer.stop() }
        runCatching { muxer.release() }
      }
      runCatching { extractor.release() }
      runCatching { retriever.release() }
    }
  }

  private fun evenDimension(value: Int): Int = if (value % 2 == 0) value else max(2, value - 1)

  /** Copies one decoded frame into I420 bytes, or converts it when rotation or size differs. */
  private fun readYuvFrame(image: Image, dest: ByteArray, width: Int, height: Int, rotation: Int) {
    val normalized = ((rotation % 360) + 360) % 360
    if (normalized == 0 && image.width == width && image.height == height && width % 2 == 0 && height % 2 == 0 && readYuvFast(image, dest, width, height)) return
    val decoded = yuvImageToBitmap(image)
    val ready = rotateAndScale(decoded, rotation, width, height)
    if (ready !== decoded) decoded.recycle()
    bitmapToYuv(ready, dest, width, height)
    ready.recycle()
  }

  private fun readYuvFast(image: Image, dest: ByteArray, width: Int, height: Int): Boolean {
    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]
    if (yPlane.pixelStride != 1) return false
    val yBuffer = yPlane.buffer
    val ySize = width * height
    for (y in 0 until height) {
      yBuffer.position(y * yPlane.rowStride)
      yBuffer.get(dest, y * width, width)
    }
    val uvWidth = width / 2
    val uvHeight = height / 2
    val uOffset = ySize
    val vOffset = ySize + uvWidth * uvHeight
    val uBuffer = uPlane.buffer
    val vBuffer = vPlane.buffer
    if (uPlane.pixelStride == 1 && vPlane.pixelStride == 1) {
      for (y in 0 until uvHeight) {
        uBuffer.position(y * uPlane.rowStride)
        uBuffer.get(dest, uOffset + y * uvWidth, uvWidth)
        vBuffer.position(y * vPlane.rowStride)
        vBuffer.get(dest, vOffset + y * uvWidth, uvWidth)
      }
      return true
    }
    if (uPlane.pixelStride == 2 && vPlane.pixelStride == 2) {
      val row = ByteArray(uvWidth * 2)
      for (y in 0 until uvHeight) {
        uBuffer.position(y * uPlane.rowStride)
        uBuffer.get(row, 0, uvWidth * 2)
        val uRow = uOffset + y * uvWidth
        val vRow = vOffset + y * uvWidth
        for (x in 0 until uvWidth) {
          dest[uRow + x] = row[x * 2]
          dest[vRow + x] = row[x * 2 + 1]
        }
      }
      return true
    }
    return false
  }

  /** Writes I420 bytes into the encoder's flexible YUV image planes with bulk row copies. */
  private fun writeYuvFrame(image: Image, src: ByteArray, width: Int, height: Int) {
    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]
    val yBuffer = yPlane.buffer
    val uBuffer = uPlane.buffer
    val vBuffer = vPlane.buffer
    val ySize = width * height
    val uvWidth = width / 2
    val uvHeight = height / 2
    val uOffset = ySize
    val vOffset = ySize + uvWidth * uvHeight
    if (yPlane.pixelStride == 1) {
      for (y in 0 until height) {
        yBuffer.position(y * yPlane.rowStride)
        yBuffer.put(src, y * width, width)
      }
    } else {
      for (y in 0 until height) {
        for (x in 0 until width) yBuffer.put(y * yPlane.rowStride + x * yPlane.pixelStride, src[y * width + x])
      }
    }
    if (uPlane.pixelStride == 1 && vPlane.pixelStride == 1) {
      for (y in 0 until uvHeight) {
        uBuffer.position(y * uPlane.rowStride)
        uBuffer.put(src, uOffset + y * uvWidth, uvWidth)
        vBuffer.position(y * vPlane.rowStride)
        vBuffer.put(src, vOffset + y * uvWidth, uvWidth)
      }
      return
    }
    if (uPlane.pixelStride == 2 && vPlane.pixelStride == 2) {
      val row = ByteArray(uvWidth * 2)
      for (y in 0 until uvHeight) {
        val uRow = uOffset + y * uvWidth
        val vRow = vOffset + y * uvWidth
        for (x in 0 until uvWidth) {
          row[x * 2] = src[uRow + x]
          row[x * 2 + 1] = src[vRow + x]
        }
        uBuffer.position(y * uPlane.rowStride)
        uBuffer.put(row, 0, uvWidth * 2)
      }
      return
    }
    for (y in 0 until uvHeight) {
      for (x in 0 until uvWidth) {
        uBuffer.put(y * uPlane.rowStride + x * uPlane.pixelStride, src[uOffset + y * uvWidth + x])
        vBuffer.put(y * vPlane.rowStride + x * vPlane.pixelStride, src[vOffset + y * uvWidth + x])
      }
    }
  }

  private fun bitmapToYuv(bitmap: Bitmap, dest: ByteArray, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
    val ySize = width * height
    val uvWidth = width / 2
    val uvHeight = height / 2
    val uOffset = ySize
    val vOffset = ySize + uvWidth * uvHeight
    for (y in 0 until height) {
      for (x in 0 until width) {
        val pixel = pixels[y * width + x]
        val r = (pixel shr 16) and 0xff
        val g = (pixel shr 8) and 0xff
        val b = pixel and 0xff
        dest[y * width + x] = ((((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).coerceIn(0, 255)).toByte()
        if (y % 2 == 0 && x % 2 == 0) {
          dest[uOffset + (y / 2) * uvWidth + x / 2] = ((((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).coerceIn(0, 255)).toByte()
          dest[vOffset + (y / 2) * uvWidth + x / 2] = ((((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).coerceIn(0, 255)).toByte()
        }
      }
    }
  }

  private fun rotateAndScale(bitmap: Bitmap, rotation: Int, width: Int, height: Int): Bitmap {
    val normalized = ((rotation % 360) + 360) % 360
    if (normalized == 0 && bitmap.width == width && bitmap.height == height) return bitmap
    val rotatedWidth = if (normalized == 90 || normalized == 270) bitmap.height else bitmap.width
    val rotatedHeight = if (normalized == 90 || normalized == 270) bitmap.width else bitmap.height
    val matrix = Matrix()
    if (normalized != 0) matrix.postRotate(normalized.toFloat())
    matrix.postScale(width.toFloat() / rotatedWidth, height.toFloat() / rotatedHeight)
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
  }

  /** Fallback decoder-to-bitmap conversion for rotated or padded frames. */
  private fun yuvImageToBitmap(image: Image): Bitmap {
    val width = image.width
    val height = image.height
    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]
    val yBuffer = yPlane.buffer
    val uBuffer = uPlane.buffer
    val vBuffer = vPlane.buffer
    val pixels = IntArray(width * height)
    for (y in 0 until height) {
      for (x in 0 until width) {
        val yValue = (yBuffer.get(y * yPlane.rowStride + x * yPlane.pixelStride).toInt() and 0xff) - 16
        val uValue = (uBuffer.get((y / 2) * uPlane.rowStride + (x / 2) * uPlane.pixelStride).toInt() and 0xff) - 128
        val vValue = (vBuffer.get((y / 2) * vPlane.rowStride + (x / 2) * vPlane.pixelStride).toInt() and 0xff) - 128
        val r = ((298 * yValue + 409 * vValue + 128) shr 8).coerceIn(0, 255)
        val g = ((298 * yValue - 100 * uValue - 208 * vValue + 128) shr 8).coerceIn(0, 255)
        val b = ((298 * yValue + 516 * uValue + 128) shr 8).coerceIn(0, 255)
        pixels[y * width + x] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
  }
}
