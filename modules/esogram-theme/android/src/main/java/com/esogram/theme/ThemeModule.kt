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

    Function("resumeProbeStack") {
      MainThreadProbe.summary()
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
  private val samples = HashMap<String, Int>()
  @Volatile private var enabled = false
  @Volatile private var busySamples = 0
  private var installed = false
  private var sampler: Thread? = null
  private var context: Context? = null

  fun arm(context: Context) {
    this.context = context.applicationContext
    if (!installed) {
      Looper.getMainLooper().setMessageLogging { line -> onLine(line) }
      installed = true
    }
    synchronized(stack) {
      stack.clear()
    }
    synchronized(samples) {
      samples.clear()
      busySamples = 0
    }
    enabled = true
    ensureSampler()
    try {
      File(context.applicationContext.cacheDir, LOG_NAME).writeText("")
    } catch (_: Exception) {
      // The probe is best effort.
    }
  }

  fun disarm() {
    enabled = false
    synchronized(stack) {
      stack.clear()
    }
  }

  /** Top main-thread stack samples taken while armed. */
  fun summary(): String {
    val busy = busySamples
    val top = synchronized(samples) {
      samples.entries.sortedByDescending { it.value }.take(2).map { "${it.value}x ${it.key}" }
    }
    if (top.isEmpty()) return "hot=none"
    return "hot=${busy} ${top.joinToString(" | ")}"
  }

  private fun ensureSampler() {
    if (sampler?.isAlive == true) return
    val main = Looper.getMainLooper().thread
    sampler = Thread({
      while (true) {
        try {
          Thread.sleep(60)
        } catch (_: InterruptedException) {
          continue
        }
        if (!enabled) continue
        val frames = try {
          main.stackTrace
        } catch (_: Exception) {
          continue
        }
        if (frames.isEmpty()) continue
        val busy = frames.any { it.className == "android.os.MessageQueue" && it.methodName == "nativePollOnce" }
        if (busy) continue
        val parts = ArrayList<String>(3)
        for (frame in frames) {
          val name = frame.className
          if (name.startsWith("java.lang.Thread") || name.startsWith("com.esogram.theme.MainThreadProbe")) continue
          parts.add("${name.substringAfterLast('.')}.${frame.methodName}")
          if (parts.size == 3) break
        }
        if (parts.isEmpty()) continue
        val key = parts.joinToString(" <-")
        synchronized(samples) {
          busySamples += 1
          samples[key] = (samples[key] ?: 0) + 1
        }
      }
    }, "esogram-resume-sampler").also {
      it.isDaemon = true
      it.start()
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
