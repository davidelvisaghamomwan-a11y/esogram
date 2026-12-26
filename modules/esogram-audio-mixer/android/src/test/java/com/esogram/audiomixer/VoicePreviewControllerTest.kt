package com.esogram.audiomixer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class VoicePreviewControllerTest {
  private class Engine(private val label: String, private val events: MutableList<String>) : VoicePreviewEngine {
    override fun seekTo(positionMs: Long) { events.add("$label seek $positionMs") }
    override fun setPlaying(playing: Boolean) { events.add("$label play $playing") }
    override fun release() { events.add("$label release") }
  }
  private val events = mutableListOf<String>()
  private val controller = VoicePreviewController { config ->
    events.add("create ${config.effect}")
    Engine(config.effect, events)
  }
  private val clip = VoicePreviewConfig("file:///clip.mp4", "echo", 2000, 6000)

  @Test fun seeksInSourceTimeAndReusesThePlayer() {
    controller.apply(clip, 4500, 1, true)
    controller.apply(clip, 4500, 1, false)
    controller.apply(clip, 9000, 2, false)
    controller.apply(clip, 0, 3, true)
    assertEquals(listOf("create echo", "echo seek 2500", "echo play true", "echo play false",
      "echo seek 4000", "echo play false", "echo seek 0", "echo play true"), events)
  }

  @Test fun changingEffectReleasesTheOldPlayerAndResetsSeek() {
    controller.apply(clip, 3000, 1, true)
    controller.apply(clip.copy(effect = "robot"), 3000, 1, true)
    controller.release()
    controller.release()
    assertEquals(listOf("create echo", "echo seek 1000", "echo play true", "echo release",
      "create robot", "robot seek 1000", "robot play true", "robot release"), events)
  }

  @Test fun invalidConfigStopsTheOldPlayerAndNeverCreatesANewOne() {
    controller.apply(clip, 2000, 1, true)
    assertThrows(IllegalArgumentException::class.java) { controller.apply(clip.copy(uri = "https://bad.example/video"), 2000, 2, true) }
    assertEquals("echo release", events.last())
    assertEquals(1, events.count { it.startsWith("create") })
    assertThrows(IllegalArgumentException::class.java) { controller.apply(clip.copy(endMs = 2000), 2000, 3, true) }
    assertThrows(IllegalArgumentException::class.java) { controller.apply(clip.copy(effect = "unknown"), 2000, 4, true) }
  }

  @Test fun failedPlayerCreationDoesNotKeepThePreviousPlayer() {
    val broken = VoicePreviewController { config ->
      if (config.effect == "robot") throw IllegalStateException("failed")
      Engine(config.effect, events)
    }
    broken.apply(clip, 2000, 1, true)
    assertThrows(IllegalStateException::class.java) { broken.apply(clip.copy(effect = "robot"), 2000, 2, true) }
    broken.release()
    assertEquals(1, events.count { it == "echo release" })
  }
}
