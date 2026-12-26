package com.esogram.audiomixer

import android.content.Context
import android.speech.tts.TextToSpeech
import java.io.Closeable
import java.util.Locale

/**
 * Reads editor text aloud for preview. Exported video audio is not changed.
 * This is a device-verification path, gated from release builds in AudioMixerModule.
 */
internal class TextSpeaker(context: Context) : Closeable {
  private val appContext = context.applicationContext
  private val lock = Any()
  private var engine: TextToSpeech? = null
  private var ready = false
  private var pending: Pair<String, Float>? = null

  fun speak(text: String, rate: Float): Boolean {
    synchronized(lock) {
      val current = engine
      if (current != null && ready) {
        current.language = Locale.US
        current.setSpeechRate(rate)
        return current.speak(text, TextToSpeech.QUEUE_FLUSH, null, "esogram-text") == TextToSpeech.SUCCESS
      }
      pending = text to rate
      if (current == null) {
        engine = TextToSpeech(appContext) { status ->
          synchronized(lock) {
            if (status == TextToSpeech.SUCCESS) {
              ready = true
              engine?.language = Locale.US
              pending?.let { (queuedText, queuedRate) ->
                engine?.setSpeechRate(queuedRate)
                engine?.speak(queuedText, TextToSpeech.QUEUE_FLUSH, null, "esogram-text")
              }
            }
            pending = null
          }
        }
      }
      return true
    }
  }

  fun stop() {
    synchronized(lock) {
      pending = null
      engine?.stop()
    }
  }

  override fun close() {
    synchronized(lock) {
      ready = false
      pending = null
      engine?.stop()
      engine?.shutdown()
      engine = null
    }
  }
}
