package com.esogram.audiomixer

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.AudioSink
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@androidx.annotation.OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
class VoicePreviewRenderersTest {
  @Test fun previewSupportsPcmAndRejectsEncodedPassthrough() {
    val pcm = Format.Builder().setSampleMimeType(MimeTypes.AUDIO_RAW)
      .setPcmEncoding(C.ENCODING_PCM_16BIT).setChannelCount(2).setSampleRate(48000).build()
    val aac = Format.Builder().setSampleMimeType(MimeTypes.AUDIO_AAC)
      .setChannelCount(2).setSampleRate(48000).build()
    for (effect in listOf("original", "robot", "megaphone", "echo", "vibrato")) {
      val sink = voicePreviewAudioSink(effect)
      assertEquals(AudioSink.SINK_FORMAT_SUPPORTED_DIRECTLY, sink.getFormatSupport(pcm))
      assertEquals(AudioSink.SINK_FORMAT_UNSUPPORTED, sink.getFormatSupport(aac))
      assertFalse(sink.getFormatOffloadSupport(aac).isFormatSupported)
    }
  }

  @Test fun previewRejectsUnknownEffects() {
    assertThrows(IllegalArgumentException::class.java) { voicePreviewAudioSink("unknown") }
  }
}
