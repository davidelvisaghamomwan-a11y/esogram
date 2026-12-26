package com.esogram.audiomixer

import android.content.Context
import android.graphics.Bitmap
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import java.nio.ByteBuffer

private const val MAX_VIDEO_BACKGROUND_PIXELS = 1920L * 1920L

/** Convert OpenGL's bottom-up RGBA bytes into Android's upright ARGB pixels. */
internal fun uprightArgbFromRgba(bytes: ByteBuffer, width: Int, height: Int): IntArray {
  require(width > 0 && height > 0 && width.toLong() * height <= MAX_VIDEO_BACKGROUND_PIXELS)
  require(bytes.limit().toLong() >= width.toLong() * height * 4L)
  return IntArray(width * height) { index ->
    val x = index % width
    val y = index / width
    val offset = ((height - 1 - y) * width + x) * 4
    val red = bytes.get(offset).toInt() and 255
    val green = bytes.get(offset + 1).toInt() and 255
    val blue = bytes.get(offset + 2).toInt() and 255
    val alpha = bytes.get(offset + 3).toInt() and 255
    (alpha shl 24) or (red shl 16) or (green shl 8) or blue
  }
}

/**
 * CPU readback is intentionally limited to 1080p-class frames. This adapter is
 * gated from the JS API until real-device export and performance are verified.
 */
@androidx.annotation.OptIn(UnstableApi::class)
internal class PersonBackgroundVideoEffect(
  private val context: Context,
  private val backgroundUri: String,
  private val transform: PersonTransform = PersonTransform(),
) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): BaseGlShaderProgram {
    if (useHdr) throw VideoFrameProcessingException("Video backgrounds do not support HDR yet.")
    val background = try {
      PersonPhotoCompositor.decodeLocal(this.context, backgroundUri)
    } catch (error: Exception) {
      throw VideoFrameProcessingException("Could not read the background photo.", error)
    }
    return try {
      PersonBackgroundProgram(background, transform)
    } catch (error: Exception) {
      background.recycle()
      throw VideoFrameProcessingException("Could not prepare the video background.", error)
    }
  }
}

@androidx.annotation.OptIn(UnstableApi::class)
private class PersonBackgroundProgram(private val background: Bitmap, private val transform: PersonTransform) : BaseGlShaderProgram(false, 1) {
  private val program: GlProgram
  private val processor: VideoPersonFrameProcessor
  private var width = 0
  private var height = 0

  init {
    val shader = GlProgram(VERTEX, FRAGMENT)
    try {
      shader.setBufferAttribute("position", GlUtil.getNormalizedCoordinateBounds(), 4)
      processor = VideoPersonFrameProcessor.onDevice(background)
      program = shader
    } catch (error: Exception) {
      shader.delete()
      throw error
    }
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    if (inputWidth <= 0 || inputHeight <= 0 ||
      inputWidth.toLong() * inputHeight > MAX_VIDEO_BACKGROUND_PIXELS) {
      throw VideoFrameProcessingException("Video backgrounds currently support up to 1080p-class frames.")
    }
    width = inputWidth
    height = inputHeight
    return Size(width, height)
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    val destination = IntArray(1)
    GLES20.glGetIntegerv(GLES20.GL_FRAMEBUFFER_BINDING, destination, 0)
    var inputFbo = 0
    var texture = 0
    var foreground: Bitmap? = null
    var composited: Bitmap? = null
    try {
      inputFbo = GlUtil.createFboForTexture(inputTexId)
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, inputFbo)
      GlUtil.checkGlError()
      val rgba = ByteBuffer.allocateDirect(width * height * 4)
      GLES20.glReadPixels(0, 0, width, height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, rgba)
      GlUtil.checkGlError()
      val input = Bitmap.createBitmap(uprightArgbFromRgba(rgba, width, height), width, height, Bitmap.Config.ARGB_8888)
      foreground = input
      val output = processor.process(input, transform)
      composited = output
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, destination[0])
      texture = GlUtil.createTexture(output)
      program.use()
      program.setSamplerTexIdUniform("frame", texture, 0)
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: Exception) {
      throw VideoFrameProcessingException("Could not render the video background.", error, presentationTimeUs)
    } finally {
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, destination[0])
      try {
        if (texture != 0) GlUtil.deleteTexture(texture)
      } finally {
        try {
          if (inputFbo != 0) GlUtil.deleteFbo(inputFbo)
        } finally {
          foreground?.recycle()
          composited?.recycle()
        }
      }
    }
  }

  override fun release() {
    try {
      program.delete()
    } finally {
      try {
        processor.close()
      } finally {
        background.recycle()
        super.release()
      }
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
      varying vec2 uv;
      void main() {
        gl_FragColor = texture2D(frame, vec2(uv.x, 1.0 - uv.y));
      }
    """.trimIndent()
  }
}
