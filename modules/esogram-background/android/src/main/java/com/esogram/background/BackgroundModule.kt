package com.esogram.background

import android.content.Intent
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackgroundModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("EsogramBackground")

    Function("start") { kind: String, title: String, body: String ->
      BackgroundWorkService.start(context, kind, title, body)
    }

    Function("stop") { kind: String ->
      BackgroundWorkService.stop(context, kind)
    }
  }
}
