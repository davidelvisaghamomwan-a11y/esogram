package com.esogram.inmobi

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class EsogramInMobiModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EsogramInMobi")
    View(InMobiNativeAdView::class) {
      Events("onAdLoaded", "onAdFailed", "onAdImpression", "onAdClicked")
      Prop("accountId") { view: InMobiNativeAdView, value: String -> view.accountId = value }
      Prop("placementId") { view: InMobiNativeAdView, value: Long -> view.placementId = value }
    }
  }
}