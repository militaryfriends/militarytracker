package expo.modules.homewidget

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** 앱이 위젯에 보일 장면들을 맡기는 문(12/31). 내용은 src/utils/widgetFrames.ts, 그리는 일은 TodayUi */
class HomeWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MtHomeWidget")

    Function("set") { json: String ->
      TodayUi.save(appContext.reactContext ?: throw Exceptions.ReactContextLost(), json)
    }

    Function("clear") {
      TodayUi.save(appContext.reactContext ?: throw Exceptions.ReactContextLost(), null)
    }
  }
}
