package com.esogram.audiomixer

import android.content.Context
import android.graphics.ImageFormat
import android.media.ImageReader
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicBoolean
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Runs on a device with synthetic, local media and never opens the Esogram app or network. */
@androidx.annotation.OptIn(UnstableApi::class)
@RunWith(AndroidJUnit4::class)
class VoicePreviewPlaybackTest {
  private val instrumentation = InstrumentationRegistry.getInstrumentation()

  private fun <T> onMain(block: () -> T): T {
    val result = AtomicReference<T>()
    val error = AtomicReference<Throwable>()
    instrumentation.runOnMainSync {
      try { result.set(block()) } catch (cause: Throwable) { error.set(cause) }
    }
    error.get()?.let { throw it }
    return result.get()
  }

  private fun waitUntil(message: String, failure: AtomicReference<PlaybackException>, condition: () -> Boolean) {
    val deadline = SystemClock.elapsedRealtime() + 12000
    while (SystemClock.elapsedRealtime() < deadline) {
      failure.get()?.let { throw AssertionError("Playback failed", it) }
      if (onMain(condition)) return
      Thread.sleep(50)
    }
    throw AssertionError(message)
  }

  @Test fun filteredPlaybackSeeksPausesAndReleasesEachPlayer() {
    val context: Context = instrumentation.targetContext
    val sample = File.createTempFile("voice-preview-", ".mp4", context.cacheDir)
    try {
      instrumentation.context.assets.open("voice-preview-sample.mp4").use { input ->
        sample.outputStream().use { output -> input.copyTo(output) }
      }
      for (effect in listOf("original", "robot", "megaphone", "echo", "vibrato")) {
        val failure = AtomicReference<PlaybackException>()
        val rendered = AtomicBoolean(false)
        val frames = ImageReader.newInstance(160, 284, ImageFormat.YUV_420_888, 3)
        frames.setOnImageAvailableListener({ reader -> reader.acquireLatestImage()?.close() }, Handler(Looper.getMainLooper()))
        var created: ExoPlayer? = null
        try {
          val player = onMain {
            ExoPlayer.Builder(context, voicePreviewRenderers(context, effect)).build().also { next ->
              created = next
              next.addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) { failure.set(error) }
                override fun onRenderedFirstFrame() { rendered.set(true) }
              })
              next.volume = 0f
              next.setVideoSurface(frames.surface)
              val clipping = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(1000).setEndPositionMs(3000).build()
              next.setMediaItem(MediaItem.Builder().setUri(Uri.fromFile(sample)).setClippingConfiguration(clipping).build())
              next.prepare()
              next.play()
            }
          }
          waitUntil("$effect did not start", failure) { player.isPlaying && player.currentPosition >= 250 }
          waitUntil("$effect did not render video", failure) { rendered.get() }
          assertTrue("$effect did not select audio", onMain { player.currentTracks.groups.any { it.type == C.TRACK_TYPE_AUDIO && it.isSelected } })
          assertEquals("$effect clipped duration", 2000L, onMain { player.duration })
          onMain { player.pause() }
          val pausedAt = onMain { player.currentPosition }
          Thread.sleep(250)
          assertTrue("$effect continued after pause", onMain { player.currentPosition } - pausedAt < 150)
          onMain { player.seekTo(1200) }
          waitUntil("$effect seek failed", failure) { player.currentPosition in 1100..1300 }
        } finally {
          onMain {
            created?.clearVideoSurface()
            created?.release()
            frames.setOnImageAvailableListener(null, null)
            frames.close()
          }
        }
      }
    } finally {
      sample.delete()
    }
  }
}
