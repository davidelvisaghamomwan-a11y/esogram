package com.esogram.theme

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ThemeModule : Module() {
  private val prefs
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost())
      .getSharedPreferences("esogram.theme", Context.MODE_PRIVATE)

  override fun definition() = ModuleDefinition {
    Name("EsogramTheme")

    Function("setTheme") { mode: String ->
      val normalized = if (mode == "dark") "dark" else "light"
      prefs.edit().putString("mode", normalized).commit()
    }

    Function("getTheme") {
      prefs.getString("mode", "light") ?: "light"
    }
  }
}
