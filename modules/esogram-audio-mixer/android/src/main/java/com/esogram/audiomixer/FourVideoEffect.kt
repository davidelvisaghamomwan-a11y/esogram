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

internal fun fourEffectStrengthAt(windows: List<Triple<Long, Long, Float>>, timeUs: Long): Float =
  windows.firstOrNull { timeUs >= it.first && timeUs < it.second }?.third ?: 0f

/** Tiles the current frame four times only during the selected output-time windows. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class FourVideoEffect(windows: List<FourEffectWindow>) : GlEffect {
  private val windows = windows.map { Triple((it.startMs * 1000).toLong(), (it.endMs * 1000).toLong(), it.strength.toFloat()) }

  override fun toGlShaderProgram(context: Context, useHdr: Boolean): BaseGlShaderProgram = try {
    FourProgram(useHdr, windows)
  } catch (error: GlUtil.GlException) {
    throw VideoFrameProcessingException(error)
  }
}

@androidx.annotation.OptIn(UnstableApi::class)
private class FourProgram(useHdr: Boolean, private val windows: List<Triple<Long, Long, Float>>) :
  BaseGlShaderProgram(useHdr, 1) {
  private val program = GlProgram(VERTEX, FRAGMENT).apply {
    setBufferAttribute("position", GlUtil.getNormalizedCoordinateBounds(), 4)
    setFloatUniform("strength", 0f)
  }

  override fun configure(inputWidth: Int, inputHeight: Int) = Size(inputWidth, inputHeight)

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      program.use()
      program.setSamplerTexIdUniform("frame", inputTexId, 0)
      program.setFloatUniform("strength", fourEffectStrengthAt(windows, presentationTimeUs))
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error, presentationTimeUs)
    }
  }

  override fun release() {
    try { program.delete() } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error)
    } finally { super.release() }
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
      uniform float strength;
      varying vec2 uv;
      void main() {
        vec4 original = texture2D(frame, uv);
        vec4 tiled = texture2D(frame, fract(uv * 2.0));
        gl_FragColor = mix(original, tiled, strength);
      }
    """.trimIndent()
  }
}
