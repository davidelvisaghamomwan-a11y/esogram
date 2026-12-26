package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.math.sin

/** A duration-preserving PCM filter matching the web audition signal paths. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class VoiceFilterProcessor(private val effect: String) : BaseAudioProcessor() {
  private var phase = 0.0
  private var delay = IntArray(0)
  private var delayIndex = 0
  private var x1 = DoubleArray(0)
  private var x2 = DoubleArray(0)
  private var y1 = DoubleArray(0)
  private var y2 = DoubleArray(0)
  private var b0 = 0.0
  private var b2 = 0.0
  private var a1 = 0.0
  private var a2 = 0.0

  init { require(effect in setOf("robot", "megaphone", "echo", "vibrato")) }

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.sampleRate !in 8000..192000 ||
      inputAudioFormat.channelCount !in 1..8) throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
    return inputAudioFormat
  }

  override fun onFlush(streamMetadata: AudioProcessor.StreamMetadata) {
    phase = 0.0
    delayIndex = 0
    val channels = inputAudioFormat.channelCount
    val rate = inputAudioFormat.sampleRate
    val delayFrames = when (effect) {
      "echo" -> (rate * 0.24).roundToInt().coerceAtLeast(1)
      "vibrato" -> ceil(rate * 0.018).toInt() + 2
      else -> 0
    }
    delay = IntArray(delayFrames * channels)
    x1 = DoubleArray(channels); x2 = DoubleArray(channels); y1 = DoubleArray(channels); y2 = DoubleArray(channels)
    val omega = 2.0 * PI * 1300.0 / rate
    val alpha = sin(omega) / (2.0 * 0.8)
    val norm = 1.0 + alpha
    b0 = alpha / norm; b2 = -b0; a1 = -2.0 * cos(omega) / norm; a2 = (1.0 - alpha) / norm
  }

  override fun onReset() {
    phase = 0.0
    delayIndex = 0
    delay = IntArray(0)
    x1 = DoubleArray(0); x2 = DoubleArray(0); y1 = DoubleArray(0); y2 = DoubleArray(0)
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = inputAudioFormat.channelCount
    val frameBytes = channels * 2
    val byteCount = inputBuffer.remaining() / frameBytes * frameBytes
    val output = replaceOutputBuffer(byteCount)
    repeat(byteCount / frameBytes) {
      val gain = if (effect == "robot") sin(phase) else 1.0
      val delayedFrames = if (effect == "vibrato") (0.012 + 0.006 * sin(phase)) * inputAudioFormat.sampleRate else 0.0
      val wholeFrames = floor(delayedFrames).toInt()
      val fraction = delayedFrames - wholeFrames
      repeat(channels) { channel ->
        val input = inputBuffer.short.toInt()
        val sample = when (effect) {
          "robot" -> input * gain
          "echo" -> {
            val previous = delay[delayIndex]
            delay[delayIndex] = input
            delayIndex = (delayIndex + 1) % delay.size
            input + previous * 0.42
          }
          "vibrato" -> {
            val frames = delay.size / channels
            val writeFrame = delayIndex / channels
            delay[delayIndex] = input
            val recent = ((writeFrame - wholeFrames + frames) % frames) * channels + channel
            val older = ((writeFrame - wholeFrames - 1 + frames) % frames) * channels + channel
            delayIndex = (delayIndex + 1) % delay.size
            delay[recent] * (1.0 - fraction) + delay[older] * fraction
          }
          else -> {
            val filtered = b0 * input + b2 * x2[channel] - a1 * y1[channel] - a2 * y2[channel]
            x2[channel] = x1[channel]; x1[channel] = input.toDouble()
            y2[channel] = y1[channel]; y1[channel] = filtered
            filtered
          }
        }
        output.putShort(sample.roundToInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      }
      if (effect == "robot" || effect == "vibrato") {
        val frequency = if (effect == "robot") 42.0 else 5.0
        phase += 2.0 * PI * frequency / inputAudioFormat.sampleRate
        if (phase >= 2.0 * PI) phase -= 2.0 * PI
      }
    }
    output.flip()
  }
}
