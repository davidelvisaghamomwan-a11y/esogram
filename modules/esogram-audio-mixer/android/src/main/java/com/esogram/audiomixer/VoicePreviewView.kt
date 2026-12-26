package com.esogram.audiomixer

import android.content.Context
import android.view.LayoutInflater
import android.view.View
import androidx.media3.common.AudioAttributes
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/** Local media preview; the view remains gated until tested on a device. */
@androidx.annotation.OptIn(UnstableApi::class)
class VoicePreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  val onStatus by EventDispatcher()
  var sourceUri: String? = null
  var effect: String = "original"
  var startMs: Double = 0.0
  var endMs: Double = 0.0
  var seekMs: Double = 0.0
  var seekToken: Int = 0
  var revision: Int = 0
  var playing: Boolean = false
  private var player: ExoPlayer? = null
  private var activeStartMs: Long = 0
  private var suspendedRevision = -1
  private val surface = LayoutInflater.from(context).inflate(R.layout.esogram_voice_preview, this, false) as PlayerView
  private val controller = VoicePreviewController(::createEngine)
  private val progress = object : Runnable {
    override fun run() {
      val current = player ?: return
      emitStatus()
      if (current.isPlaying && isAttachedToWindow) postDelayed(this, 150)
    }
  }

  init { addView(surface, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)) }

  private fun emitStatus(error: Boolean = false, suspended: Boolean = false) {
    val current = player
    onStatus(mapOf(
      "revision" to revision,
      "positionMs" to ((current?.currentPosition ?: 0L) + activeStartMs).toDouble(),
      "playing" to (current?.isPlaying == true),
      "ended" to (current?.playbackState == Player.STATE_ENDED),
      "error" to error,
      "suspended" to suspended,
    ))
  }

  private fun createEngine(config: VoicePreviewConfig): VoicePreviewEngine {
    val next = ExoPlayer.Builder(context, voicePreviewRenderers(context, config.effect)).build()
    try {
      player = next
      activeStartMs = config.startMs
      surface.player = next
      next.setAudioAttributes(AudioAttributes.DEFAULT, true)
      next.addListener(object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
          if (player !== next) return
          removeCallbacks(progress)
          emitStatus()
          if (isPlaying && isAttachedToWindow) post(progress)
        }
        override fun onPlaybackStateChanged(playbackState: Int) {
          if (player === next) emitStatus()
        }
        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
          if (player === next && !playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) {
            suspendedRevision = revision
            emitStatus(suspended = true)
          }
        }
        override fun onPlayerError(error: PlaybackException) {
          if (player === next) emitStatus(error = true)
        }
      })
      val clipping = MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(config.startMs).setEndPositionMs(config.endMs).build()
      next.setMediaItem(MediaItem.Builder().setUri(config.uri).setClippingConfiguration(clipping).build())
      next.prepare()
      return object : VoicePreviewEngine {
        override fun seekTo(positionMs: Long) { next.seekTo(positionMs) }
        override fun setPlaying(playing: Boolean) { next.playWhenReady = playing }
        override fun release() {
          removeCallbacks(progress)
          if (player === next) { surface.player = null; player = null }
          next.release()
        }
      }
    } catch (error: Exception) {
      if (player === next) { surface.player = null; player = null }
      next.release()
      throw error
    }
  }

  fun updatePreview() {
    if (!isAttachedToWindow || sourceUri == null) return
    try {
      require(startMs.isFinite() && endMs.isFinite() && seekMs.isFinite())
      require(startMs >= 0 && endMs <= Long.MAX_VALUE.toDouble() && seekMs >= 0)
      val config = VoicePreviewConfig(requireNotNull(sourceUri), effect, startMs.toLong(), endMs.toLong())
      controller.apply(config, seekMs.toLong(), seekToken,
        playing && windowVisibility == View.VISIBLE && revision > suspendedRevision)
    } catch (_: Exception) {
      controller.release()
      emitStatus(error = true)
    }
  }

  override fun onAttachedToWindow() { super.onAttachedToWindow(); updatePreview() }
  override fun onDetachedFromWindow() {
    if (player != null) { suspendedRevision = revision; player?.pause(); emitStatus(suspended = true) }
    releasePreview()
    super.onDetachedFromWindow()
  }
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility != View.VISIBLE && player != null) {
      suspendedRevision = revision
      player?.pause()
      emitStatus(suspended = true)
    } else if (visibility == View.VISIBLE) updatePreview()
  }

  fun releasePreview() { removeCallbacks(progress); controller.release() }
}
