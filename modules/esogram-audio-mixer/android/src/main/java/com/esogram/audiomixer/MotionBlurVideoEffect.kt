package com.esogram.audiomixer

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect

/** Blends successive video frames to produce a motion trail. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class MotionBlurVideoEffect(private val strength: Float) : GlEffect {
  init { require(strength.isFinite() && strength in 0f..1f) }

  override fun toGlShaderProgram(context: Context, useHdr: Boolean): BaseGlShaderProgram {
    // Copying the current framebuffer into an RGBA8 history texture is only
    // supported here for SDR. Never silently change the colors of HDR media.
    if (useHdr) throw VideoFrameProcessingException(IllegalArgumentException("Motion blur is unavailable for HDR video."))
    return try { MotionBlurProgram(strength) } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error)
    }
  }
}

@androidx.annotation.OptIn(UnstableApi::class)
private class MotionBlurProgram(private val strength: Float) : BaseGlShaderProgram(false, 1) {
  private val program = GlProgram(VERTEX, FRAGMENT).apply {
    setBufferAttribute("position", GlUtil.getNormalizedCoordinateBounds(), 4)
    setFloatUniform("historyWeight", 0f)
  }
  private var historyTexture = 0
  private var width = 0
  private var height = 0
  private var previousTimeUs = Long.MIN_VALUE

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    try {
      if (historyTexture != 0) GlUtil.deleteTexture(historyTexture)
      historyTexture = GlUtil.createTexture(inputWidth, inputHeight, false)
      width = inputWidth
      height = inputHeight
      previousTimeUs = Long.MIN_VALUE
      return Size(width, height)
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error)
    }
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      val elapsed = if (previousTimeUs == Long.MIN_VALUE) 0L else presentationTimeUs - previousTimeUs
      // Avoid carrying a trail across seeks, clip changes or large frame gaps.
      val historyWeight = if (elapsed in 1L..200_000L) strength * 0.65f else 0f
      program.use()
      program.setSamplerTexIdUniform("frame", inputTexId, 0)
      program.setSamplerTexIdUniform("history", historyTexture, 1)
      program.setFloatUniform("historyWeight", historyWeight)
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
      // BaseGlShaderProgram has already focused its output framebuffer here.
      // Keep that result for the next frame; do not change the source media.
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, historyTexture)
      GLES20.glCopyTexSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, 0, 0, width, height)
      GlUtil.checkGlError()
      previousTimeUs = presentationTimeUs
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error, presentationTimeUs)
    }
  }

  override fun release() {
    try {
      if (historyTexture != 0) GlUtil.deleteTexture(historyTexture)
      program.delete()
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error)
    } finally {
      super.release()
    }
  }

  companion object {
    private val VERTEX = """
      attribute vec4 position;
      varying highp vec2 uv;
      void main() { gl_Position = position; uv = position.xy * 0.5 + 0.5; }
    """.trimIndent()
    private val FRAGMENT = """
      precision highp float;
      uniform sampler2D frame;
      uniform sampler2D history;
      uniform float historyWeight;
      varying vec2 uv;
      void main() {
        vec4 current = texture2D(frame, uv);
        if (historyWeight <= 0.0) gl_FragColor = current;
        else gl_FragColor = mix(current, texture2D(history, uv), historyWeight);
      }
    """.trimIndent()
  }
}
