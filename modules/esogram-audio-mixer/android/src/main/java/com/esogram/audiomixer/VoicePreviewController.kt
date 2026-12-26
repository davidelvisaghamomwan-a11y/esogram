package com.esogram.audiomixer

internal data class VoicePreviewConfig(val uri: String, val effect: String, val startMs: Long, val endMs: Long) {
  fun validate() {
    require(uri.startsWith("file://") || uri.startsWith("content://"))
    require(effect in setOf("original", "robot", "megaphone", "echo", "vibrato"))
    require(startMs >= 0 && endMs > startMs)
  }
}

internal interface VoicePreviewEngine {
  fun seekTo(positionMs: Long)
  fun setPlaying(playing: Boolean)
  fun release()
}

/** Owns one player. A new source, trim or effect always gets a fresh audio chain. */
internal class VoicePreviewController(private val create: (VoicePreviewConfig) -> VoicePreviewEngine) {
  private var config: VoicePreviewConfig? = null
  private var engine: VoicePreviewEngine? = null
  private var seekToken: Int? = null

  fun apply(next: VoicePreviewConfig, sourcePositionMs: Long, token: Int, playing: Boolean) {
    try {
      next.validate()
      if (next != config) {
        release()
        engine = create(next)
        config = next
      }
      val player = requireNotNull(engine)
      if (seekToken != token) {
        player.seekTo(sourcePositionMs.coerceIn(next.startMs, next.endMs) - next.startMs)
        seekToken = token
      }
      player.setPlaying(playing)
    } catch (error: Exception) {
      release()
      throw error
    }
  }

  fun release() {
    val old = engine
    engine = null
    config = null
    seekToken = null
    old?.release()
  }
}
