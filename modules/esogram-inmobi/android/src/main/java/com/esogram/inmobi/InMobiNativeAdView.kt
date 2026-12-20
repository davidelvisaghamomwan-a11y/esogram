package com.esogram.inmobi

import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.setPadding
import com.inmobi.ads.AdMetaInfo
import com.inmobi.ads.InMobiAdRequestStatus
import com.inmobi.ads.InMobiNative
import com.inmobi.media.ads.nativeAd.InMobiNativeViewData
import com.inmobi.ads.listeners.NativeAdEventListener
import com.inmobi.sdk.InMobiSdk
import com.inmobi.sdk.SdkInitializationListener
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import expo.modules.kotlin.viewevent.EventDispatcher

class InMobiNativeAdView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var accountId: String = ""
    set(value) { field = value; maybeLoad() }
  var placementId: Long = 0L
    set(value) { field = value; maybeLoad() }

  private val title = TextView(context).apply {
    textSize = 15f; setTextColor(Color.WHITE); setTypeface(typeface, android.graphics.Typeface.BOLD)
  }
  private val advertiser = TextView(context).apply { textSize = 11f; setTextColor(Color.LTGRAY) }
  private val description = TextView(context).apply { textSize = 13f; setTextColor(Color.LTGRAY) }
  private val media = FrameLayout(context)
  private val adChoice = FrameLayout(context)
  private val cta = Button(context).apply { isAllCaps = false }
  private val content = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    setPadding(14)
    setBackgroundColor(Color.rgb(25, 25, 25))
    addView(LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(TextView(context).apply { text = "Sponsored · Ad"; textSize = 11f; setTextColor(Color.LTGRAY) }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(adChoice, LinearLayout.LayoutParams(32, 24))
    })
    addView(title)
    addView(advertiser)
    addView(description)
    addView(media, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 360).apply { topMargin = 10 })
    addView(cta, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = 8; gravity = Gravity.END })
  }

  private var nativeAd: InMobiNative? = null
  private var initializing = false
  private var initialized = false
  private var requested = false

  init {
    addView(content, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
  }

  private fun maybeLoad() {
    if (requested || accountId.isBlank() || placementId <= 0L) return
    requested = true
    if (initialized) loadAd() else initialize()
  }

  private fun initialize() {
    if (initializing) return
    initializing = true
    post {
      InMobiSdkInitializer.initialize(context.applicationContext, accountId) { error ->
        initializing = false
        if (error != null) {
          requested = false
          emit("onAdFailed", mapOf("message" to error.toString()))
        } else {
          initialized = true
          loadAd()
        }
      }
    }
  }

  private fun loadAd() {
    if (!initialized || nativeAd != null) return
    val ad = InMobiNative(context, placementId, object : NativeAdEventListener() {
      override fun onAdLoadSucceeded(ad: InMobiNative, info: AdMetaInfo) {
        nativeAd = ad
        title.text = ad.adTitle ?: ""
        advertiser.text = ad.advertiserName ?: "Advertiser"
        description.text = ad.adDescription ?: ""
        cta.text = ad.ctaText ?: "Learn more"
        adChoice.removeAllViews()
        ad.adChoiceIcon?.let { choice ->
          (choice.parent as? ViewGroup)?.removeView(choice)
          adChoice.addView(choice, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        media.removeAllViews()
        ad.mediaView?.let { view ->
          (view.parent as? ViewGroup)?.removeView(view)
          media.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        val tracking = InMobiNativeViewData.Builder(content)
          .setTitleView(title)
          .setDescriptionView(description)
          .setCTAView(cta)
          .setExtraViews(listOf(advertiser))
          .build()
        ad.registerViewForTracking(tracking)
        emit("onAdLoaded", mapOf("title" to (ad.adTitle ?: ""), "advertiser" to (ad.advertiserName ?: ""), "description" to (ad.adDescription ?: "")))
      }
      override fun onAdLoadFailed(ad: InMobiNative, status: InMobiAdRequestStatus) {
        nativeAd = null
        requested = false
        emit("onAdFailed", mapOf("message" to status.message))
      }
      override fun onAdImpression(ad: InMobiNative) { emit("onAdImpression", emptyMap<String, Any>()) }
      override fun onAdClicked(ad: InMobiNative) { emit("onAdClicked", emptyMap<String, Any>()) }
    })
    nativeAd = ad
    ad.load()
  }

  private fun emit(event: String, payload: Map<String, Any>) {
    when (event) {
      "onAdLoaded" -> onAdLoaded(payload)
      "onAdFailed" -> onAdFailed(payload)
      "onAdImpression" -> onAdImpression(payload)
      "onAdClicked" -> onAdClicked(payload)
    }
  }

  val onAdLoaded by EventDispatcher()
  val onAdFailed by EventDispatcher()
  val onAdImpression by EventDispatcher()
  val onAdClicked by EventDispatcher()

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    maybeLoad()
  }

  override fun onDetachedFromWindow() {
    nativeAd?.destroy()
    nativeAd = null
    requested = false
    super.onDetachedFromWindow()
  }
}

private object InMobiSdkInitializer {
  private var initializedAccountId: String? = null
  private var initializingAccountId: String? = null
  private val waiting = mutableListOf<(Any?) -> Unit>()

  fun initialize(context: Context, accountId: String, callback: (Any?) -> Unit) {
    if (initializedAccountId == accountId) {
      callback(null)
      return
    }
    if (initializedAccountId != null && initializedAccountId != accountId) {
      callback(IllegalStateException("InMobi SDK is already initialized with another account ID"))
      return
    }
    if (initializingAccountId == accountId) {
      waiting.add(callback)
      return
    }
    initializingAccountId = accountId
    waiting.add(callback)
    InMobiSdk.init(context, accountId, null, SdkInitializationListener { error ->
      if (error == null) initializedAccountId = accountId
      initializingAccountId = null
      val callbacks = waiting.toList()
      waiting.clear()
      callbacks.forEach { it(error) }
    })
  }
}
