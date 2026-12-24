package com.esogram.audiomixer

import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AudioMixerModule : Module() {
  private val reelPrefetch = ReelHeadPrefetch()

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("EsogramAudioMixer")

    Function("reserveReelHeadPrefetch") { reelPrefetch.reserve() }
    Function("cancelReelHeadPrefetch") { id: String -> reelPrefetch.cancel(id) }
    AsyncFunction("cacheReelHead") Coroutine { id: String, url: String, headBytes: Int, headers: Map<String, String> ->
      withContext(Dispatchers.IO) { reelPrefetch.cache(id, url, headBytes, headers) }
    }

    AsyncFunction("hasAudioTrack") { videoUri: String ->
      val extractor = MediaExtractor()
      try {
        extractor.setDataSource(context, Uri.parse(videoUri), null)
        (0 until extractor.trackCount).any { index ->
          extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        }
      } finally {
        extractor.release()
      }
    }

    Function("supportsMusicDucking") { true }

    AsyncFunction("mix") { videoUri: String, musicUri: String, options: AudioMixOptions, promise: Promise ->
      AudioMixer.mix(context, videoUri, musicUri, options, promise)
    }

    Function("supportsVideoAdjustments") { true }
    Function("supportsVideoDetailAdjustments") { true }

    AsyncFunction("exportTimeline") { options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, null, options, promise)
    }

    AsyncFunction("exportVideo") { videoUri: String, options: VideoExportOptions, promise: Promise ->
      VideoExporter.export(context, videoUri, options, promise)
    }
  }
}
