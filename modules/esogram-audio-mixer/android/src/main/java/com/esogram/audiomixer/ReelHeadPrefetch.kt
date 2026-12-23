package com.esogram.audiomixer

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import expo.modules.video.VideoManager
import okhttp3.Call
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/** Use the same Media3 cache and URI key as expo-video's progressive source. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class ReelHeadPrefetch {
  private class Request {
    val cancelled = AtomicBoolean()
    @Volatile var call: Call? = null
  }
  private val requests = ConcurrentHashMap<String, Request>()
  private val http = OkHttpClient.Builder().callTimeout(5, TimeUnit.SECONDS).build()

  fun reserve(): String = UUID.randomUUID().toString().also { requests[it] = Request() }

  fun cancel(id: String) {
    requests.remove(id)?.let { it.cancelled.set(true); it.call?.cancel() }
  }

  fun cache(id: String, url: String, headBytes: Int, headers: Map<String, String>) {
    val request = requests[id] ?: return
    val cancelled = request.cancelled
    try {
      val uri = Uri.parse(url)
      if (uri.scheme !in listOf("http", "https") || headBytes !in 1..786432 || cancelled.get()) return
      val length = headBytes.toLong()
      val upstream = OkHttpDataSource.Factory(Call.Factory { httpRequest ->
        http.newCall(httpRequest).also {
          request.call = it
          if (cancelled.get()) it.cancel()
        }
      }).setDefaultRequestProperties(headers)
      val source = CacheDataSource.Factory()
        .setCache(VideoManager.cache.instance)
        .setUpstreamDataSourceFactory(upstream)
        .createDataSource()
      // A bounded DataSpec sends Range: bytes=0-(length-1) on Android. A close
      // commits read spans only; Media3 tracks them independently of full MP4s.
      val spec = DataSpec.Builder().setUri(uri).setLength(length).build()
      try {
        if (cancelled.get()) return
        source.open(spec)
        val buffer = ByteArray(32 * 1024)
        var remaining = headBytes
        while (!cancelled.get() && remaining > 0) {
          val count = source.read(buffer, 0, minOf(remaining, buffer.size))
          if (count == C.RESULT_END_OF_INPUT || count <= 0) break
          remaining -= count
        }
      } finally {
        source.close()
      }
    } finally {
      requests.remove(id)
    }
  }
}
