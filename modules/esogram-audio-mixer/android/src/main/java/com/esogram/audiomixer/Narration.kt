package com.esogram.audiomixer

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import expo.modules.kotlin.Promise
import java.io.File

object Narration {
  fun write(context: Context, text: String, promise: Promise) {
    val file = File.createTempFile("narration-", ".wav", context.cacheDir)
    val main = Handler(Looper.getMainLooper())
    main.post {
      var engine: TextToSpeech? = null
      var finished = false
      fun finish(success: Boolean) {
        if (finished) return
        finished = true
        main.removeCallbacksAndMessages(file)
        engine?.shutdown()
        if (success && file.length() > 44) {
          promise.resolve(Uri.fromFile(file).toString())
        } else {
          file.delete()
          promise.reject("ERR_NARRATION", "Could not generate speech. Check the phone’s speech engine.", null)
        }
      }
      main.postAtTime({ finish(false) }, file, android.os.SystemClock.uptimeMillis() + 60000)
      engine = TextToSpeech(context.applicationContext) { status ->
        main.post init@{
          if (finished) return@init
          val tts = engine
          if (status != TextToSpeech.SUCCESS || tts == null) {
            finish(false)
            return@init
          }
          tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) {}
            override fun onDone(id: String) { main.post { finish(true) } }
            @Deprecated("Android callback")
            override fun onError(id: String) { main.post { finish(false) } }
          })
          if (tts.synthesizeToFile(text, android.os.Bundle(), file, file.name) != TextToSpeech.SUCCESS) finish(false)
        }
      }
    }
  }
}
