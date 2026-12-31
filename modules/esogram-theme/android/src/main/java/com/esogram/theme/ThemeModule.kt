package com.esogram.theme

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ThemeModule : Module() {
  private val prefs
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost())
      .getSharedPreferences("esogram.theme", Context.MODE_PRIVATE)

  override fun definition() = ModuleDefinition {
    Name("EsogramTheme")

    Function("setTheme") { mode: String ->
      val normalized = if (mode == "dark") "dark" else "light"
      prefs.edit().putString("mode", normalized).commit()
    }

    Function("getTheme") {
      prefs.getString("mode", "light") ?: "light"
    }

    // Temporary resume probe: time slow main-thread (Looper) messages.
    Function("resumeProbeArm") {
      val context = appContext.reactContext?.applicationContext
      if (context != null) {
        Handler(Looper.getMainLooper()).post { MainThreadProbe.arm(context) }
      }
    }

    Function("resumeProbeDisarm") {
      Handler(Looper.getMainLooper()).post { MainThreadProbe.disarm() }
    }
  }
}

/**
 * Temporary resume probe. It records main-thread Looper messages that take
 * more than 15 ms to the app cache file resume-ui.log. JS reads this file at
 * the end of a resume to show where a freeze spends its time. Remove it
 * together with the JS probe.
 */
internal object MainThreadProbe {
  private val stack = ArrayDeque<Pair<Long, String>>()
  private var enabled = false
  private var installed = false
  private var context: Context? = null

  fun arm(context: Context) {
    this.context = context.applicationContext
    if (!installed) {
      Looper.getMainLooper().setMessageLogging { line -> onLine(line) }
      installed = true
    }
    synchronized(stack) {
      stack.clear()
      enabled = true
    }
    try {
      File(context.applicationContext.cacheDir, LOG_NAME).writeText("")
    } catch (_: Exception) {
      // The probe is best effort.
    }
  }

  fun disarm() {
    synchronized(stack) {
      enabled = false
      stack.clear()
    }
  }

  private fun onLine(line: String) {
    synchronized(stack) {
      if (!enabled) return
      if (line.startsWith(">>>>> Dispatching to ")) {
        stack.addLast(SystemClock.elapsedRealtime() to line.removePrefix(">>>>> Dispatching to "))
        if (stack.size > 8) stack.removeFirst()
        return
      }
      if (line.startsWith("<<<<< Finished to ")) {
        val entry = stack.removeLastOrNull() ?: return
        val elapsed = SystemClock.elapsedRealtime() - entry.first
        if (elapsed >= 15) {
          val ctx = context ?: return
          val desc = entry.second.replace('\n', ' ').replace('\r', ' ').replace('|', ' ').take(160)
          try {
            File(ctx.cacheDir, LOG_NAME).appendText("${System.currentTimeMillis()} $elapsed $desc\n")
          } catch (_: Exception) {
            // The probe is best effort.
          }
        }
      }
    }
  }

  private const val LOG_NAME = "resume-ui.log"
}
