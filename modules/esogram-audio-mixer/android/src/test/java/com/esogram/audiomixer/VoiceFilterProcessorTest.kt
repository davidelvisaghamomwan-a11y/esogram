package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

@androidx.annotation.OptIn(UnstableApi::class)
class VoiceFilterProcessorTest {
  private fun configured(effect: String, channels: Int = 1, rate: Int = 48000): VoiceFilterProcessor {
    val processor = VoiceFilterProcessor(effect)
    processor.configure(AudioProcessor.AudioFormat(rate, channels, C.ENCODING_PCM_16BIT))
    processor.flush(AudioProcessor.StreamMetadata.DEFAULT)
    return processor
  }

  private fun process(processor: VoiceFilterProcessor, samples: ShortArray, blockSize: Int): ShortArray {
    val output = ArrayList<Short>()
    samples.toList().chunked(blockSize).forEach { block ->
      val input = ByteBuffer.allocateDirect(block.size * 2).order(ByteOrder.nativeOrder())
      block.forEach { input.putShort(it) }
      input.flip()
      processor.queueInput(input)
      assertEquals(0, input.remaining())
      val result = processor.output.order(ByteOrder.nativeOrder()).asShortBuffer()
      while (result.hasRemaining()) output.add(result.get())
    }
    processor.queueEndOfStream()
    assertTrue(processor.isEnded)
    return output.toShortArray()
  }

  @Test fun echoPreservesDurationAndChannelIsolationAcrossBlocks() {
    val sampleRate = 48000
    val delayFrames = (sampleRate * 0.24).toInt()
    val input = ShortArray((delayFrames + 10) * 2)
    input[0] = 20000
    val output = process(configured("echo", 2), input, 200)
    assertEquals(input.size, output.size)
    assertEquals(20000, output[0].toInt())
    assertEquals(8400, output[delayFrames * 2].toInt())
    assertEquals(0, output[delayFrames * 2 + 1].toInt())
    assertArrayEquals(output, process(configured("echo", 2), input, input.size))
  }

  @Test fun echoClipsAndFlushClearsHistory() {
    val rate = 8000
    val delayFrames = (rate * 0.24).toInt()
    val input = ShortArray(delayFrames + 1)
    input[0] = 30000
    input[delayFrames] = 30000
    val processor = configured("echo", rate = rate)
    val output = process(processor, input, 100)
    assertEquals(Short.MAX_VALUE.toInt(), output.last().toInt())
    processor.flush(AudioProcessor.StreamMetadata.DEFAULT)
    assertArrayEquals(output, process(processor, input, input.size))
  }

  @Test fun robotChangesFrequencyWithoutChangingLength() {
    val rate = 48000
    val input = ShortArray(rate) { i -> (12000 * sin(2 * PI * 440 * i / rate)).toInt().toShort() }
    val output = process(configured("robot"), input, 1000)
    assertEquals(input.size, output.size)
    fun amplitude(frequency: Double): Double {
      var real = 0.0; var imaginary = 0.0
      output.forEachIndexed { i, sample ->
        real += sample * cos(2 * PI * frequency * i / rate)
        imaginary += sample * sin(2 * PI * frequency * i / rate)
      }
      return kotlin.math.sqrt(real * real + imaginary * imaginary) / output.size
    }
    assertTrue(amplitude(398.0) > 2500)
    assertTrue(amplitude(482.0) > 2500)
    assertTrue(amplitude(440.0) < 50)
  }

  @Test fun megaphoneAttenuatesLowFrequencyAndRetainsVoiceBand() {
    val rate = 48000
    fun power(frequency: Int): Double {
      val input = ShortArray(rate) { i -> (10000 * sin(2 * PI * frequency * i / rate)).toInt().toShort() }
      val output = process(configured("megaphone"), input, 1000)
      assertEquals(input.size, output.size)
      return output.drop(rate / 10).sumOf { abs(it.toDouble()) } / (output.size - rate / 10)
    }
    assertTrue(power(1300) > power(100) * 6)
  }

  @Test fun vibratoModulatesStereoWithoutChangingLengthOrMixingChannels() {
    val rate = 48000
    val input = ShortArray(rate * 2) { i ->
      if (i % 2 == 0) (12000 * sin(2 * PI * 440 * (i / 2) / rate)).toInt().toShort() else 0
    }
    val processor = configured("vibrato", channels = 2, rate = rate)
    val output = process(processor, input, 1000)
    assertEquals(input.size, output.size)
    assertTrue(output.indices.filter { it % 2 == 1 }.all { output[it].toInt() == 0 })
    val meanDifference = (rate / 10 until rate).sumOf { frame -> abs(output[frame * 2].toDouble() - input[frame * 2]) } / (rate * 0.9)
    assertTrue(meanDifference > 1000)
    processor.flush(AudioProcessor.StreamMetadata.DEFAULT)
    assertArrayEquals(output, process(processor, input, input.size))
  }

  @Test fun rejectsUnknownEffectsAndUnsupportedFormats() {
    assertThrows(IllegalArgumentException::class.java) { VoiceFilterProcessor("unknown") }
    val processor = VoiceFilterProcessor("robot")
    assertThrows(AudioProcessor.UnhandledAudioFormatException::class.java) {
      processor.configure(AudioProcessor.AudioFormat(48000, 2, C.ENCODING_PCM_FLOAT))
    }
  }
}
