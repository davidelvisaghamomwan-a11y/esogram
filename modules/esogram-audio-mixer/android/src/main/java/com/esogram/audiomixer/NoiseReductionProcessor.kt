package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Reduces steady background noise in 16-bit PCM audio without changing length.
 * A high-pass filter removes low rumble, then an adaptive gate lowers sounds
 * near the tracked noise floor while leaving speech and music above it intact.
 */
@androidx.annotation.OptIn(UnstableApi::class)
internal class NoiseReductionProcessor(private val strength: Double) : BaseAudioProcessor() {
  init { require(strength.isFinite() && strength in 0.0..1.0) }

  private var highPassAlpha = 0.0
  private var lowPass = DoubleArray(0)
  private var envelope = DoubleArray(0)
  private var noiseFloor = DoubleArray(0)
  private var gate = DoubleArray(0)

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.sampleRate !in 8000..192000 ||
      inputAudioFormat.channelCount !in 1..8) throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
    return inputAudioFormat
  }

  override fun onFlush(streamMetadata: AudioProcessor.StreamMetadata) {
    val channels = inputAudioFormat.channelCount
    val rate = inputAudioFormat.sampleRate
    highPassAlpha = 2.0 * PI * 85.0 / (rate + 2.0 * PI * 85.0)
    lowPass = DoubleArray(channels)
    envelope = DoubleArray(channels)
    noiseFloor = DoubleArray(channels)
    gate = DoubleArray(channels) { 0.0 }
  }

  override fun onReset() {
    lowPass = DoubleArray(0)
    envelope = DoubleArray(0)
    noiseFloor = DoubleArray(0)
    gate = DoubleArray(0)
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = inputAudioFormat.channelCount
    val frameBytes = channels * 2
    val byteCount = inputBuffer.remaining() / frameBytes * frameBytes
    val output = replaceOutputBuffer(byteCount)
    repeat(byteCount / frameBytes) {
      repeat(channels) { channel ->
        val input = inputBuffer.short / 32768.0
        lowPass[channel] += highPassAlpha * (input - lowPass[channel])
        val filtered = input - lowPass[channel]

        val level = abs(filtered)
        val envelopeCoefficient = if (level > envelope[channel]) 0.004 else 0.00015
        envelope[channel] += (level - envelope[channel]) * envelopeCoefficient

        // Learn background quickly, then keep the threshold capped so speech and music still pass.
        val floorCoefficient = if (envelope[channel] <= noiseFloor[channel]) 0.0008 else 0.0002
        noiseFloor[channel] += (envelope[channel] - noiseFloor[channel]) * floorCoefficient

        val threshold = (noiseFloor[channel] * 2.0).coerceIn(0.0008, 0.025)
        val ratio = envelope[channel] / threshold
        val target = if (ratio >= 1.0) 1.0 else {
          val expansion = (ratio * ratio).coerceIn(0.0, 1.0)
          1.0 - strength * (1.0 - expansion)
        }
        val gateCoefficient = if (target < gate[channel]) 0.004 else 0.05
        gate[channel] += (target - gate[channel]) * gateCoefficient

        val sample = filtered * gate[channel]
        output.putShort((sample * 32768.0).roundToInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      }
    }
    output.flip()
  }
}
