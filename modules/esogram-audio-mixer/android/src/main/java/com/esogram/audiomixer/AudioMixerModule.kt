package com.esogram.audiomixer

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AudioMixerModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("EsogramAudioMixer")

    AsyncFunction("narrate") { text: String, promise: Promise ->
      Narration.write(context, text, promise)
    }

    AsyncFunction("mix") { videoUri: String, musicUri: String, options: AudioMixOptions, promise: Promise ->
      AudioMixer.mix(context, videoUri, musicUri, options, promise)
    }

    AsyncFunction("exportTimeline") { options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, null, options, promise)
    }

    AsyncFunction("exportVideo") { videoUri: String, options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, videoUri, options, promise)
    }
  }
}
