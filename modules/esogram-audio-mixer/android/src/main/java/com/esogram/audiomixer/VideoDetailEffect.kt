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

@androidx.annotation.OptIn(UnstableApi::class)
internal class VideoDetailEffect(private val sharpen: Float, private val vignette: Float) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): BaseGlShaderProgram {
    try {
      return DetailProgram(useHdr, sharpen, vignette)
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error)
    }
  }
}

@androidx.annotation.OptIn(UnstableApi::class)
private class DetailProgram(useHdr: Boolean, sharpen: Float, vignette: Float) :
  BaseGlShaderProgram(useHdr, 1) {

  private val program = GlProgram(VERTEX, FRAGMENT).apply {
    setBufferAttribute("position", GlUtil.getNormalizedCoordinateBounds(), 4)
    setFloatUniform("sharpen", sharpen)
    setFloatUniform("vignette", vignette)
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    program.setFloatsUniform("texel", floatArrayOf(1f / inputWidth, 1f / inputHeight))
    return Size(inputWidth, inputHeight)
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      program.use()
      program.setSamplerTexIdUniform("frame", inputTexId, 0)
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: GlUtil.GlException) {
      throw VideoFrameProcessingException(error, presentationTimeUs)
    }
  }

  override fun release() {
    try {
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
      void main() {
        gl_Position = position;
        uv = position.xy * 0.5 + 0.5;
      }
    """.trimIndent()
    private val FRAGMENT = """
      precision highp float;
      uniform sampler2D frame;
      uniform vec2 texel;
      uniform float sharpen;
      uniform float vignette;
      varying vec2 uv;
      void main() {
        vec4 c = texture2D(frame, uv);
        vec3 rgb = c.rgb;
        if (sharpen > 0.0) {
          vec2 dx = vec2(texel.x, 0.0);
          vec2 dy = vec2(0.0, texel.y);
          vec3 neighbors = texture2D(frame, uv-dx).rgb + texture2D(frame, uv+dx).rgb
                         + texture2D(frame, uv-dy).rgb + texture2D(frame, uv+dy).rgb;
          rgb = max(vec3(0.0), rgb + sharpen * (4.0 * rgb - neighbors));
        }
        float distanceToCenter = length((uv - 0.5) * 1.41421356);
        float attenuation = 1.0 - vignette * smoothstep(0.28, 1.0, distanceToCenter);
        gl_FragColor = vec4(rgb * attenuation, c.a);
      }
    """.trimIndent()
  }
}
