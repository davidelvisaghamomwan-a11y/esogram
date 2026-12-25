package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

@androidx.annotation.OptIn(UnstableApi::class)
class VoicePitchProcessorTest {
  @Test fun shiftsASyntheticToneWithoutChangingItsDuration() {
    val rate = 44100
    val sampleCount = rate * 2
    val input = ByteBuffer.allocateDirect(sampleCount * 2).order(ByteOrder.nativeOrder())
    repeat(sampleCount) { i -> input.putShort((12000 * sin(2 * PI * 440 * i / rate)).toInt().toShort()) }
    input.flip()

    val processor = voicePitchProcessor(1.5)
    processor.configure(AudioProcessor.AudioFormat(rate, 1, C.ENCODING_PCM_16BIT))
    assertTrue(processor.isActive)
    processor.flush(AudioProcessor.StreamMetadata.DEFAULT)
    processor.queueInput(input)
    processor.queueEndOfStream()
    val buffer = processor.output.order(ByteOrder.nativeOrder()).asShortBuffer()
    val samples = ShortArray(buffer.remaining())
    buffer.get(samples)
    assertTrue("output length should stay near two seconds", samples.size in (rate * 19 / 10)..(rate * 21 / 10))
    val from = samples.size / 10
    val to = samples.size * 9 / 10
    val crossings = (from + 1 until to).count { samples[it - 1] <= 0 && samples[it] > 0 }
    val frequency = crossings.toDouble() * rate / (to - from)
    assertTrue("expected approximately 660 Hz but got $frequency", frequency in 630.0..690.0)
  }

  @Test fun rejectsInvalidPitchesAndLeavesUnityInactive() {
    listOf(Double.NaN, Double.POSITIVE_INFINITY, 0.49, 2.01).forEach { pitch ->
      assertThrows(IllegalArgumentException::class.java) { voicePitchProcessor(pitch) }
    }
    val processor = voicePitchProcessor(1.0)
    processor.configure(AudioProcessor.AudioFormat(44100, 1, C.ENCODING_PCM_16BIT))
    assertFalse(processor.isActive)
  }
}
