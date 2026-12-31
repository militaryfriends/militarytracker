package expo.modules.restcountdown

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS 에서 부르는 얇은 문. 하는 일은 전부 RestCountdown · Stopwatch(자바, 안드로이드 기본 클래스만)에 있다.
 * 쓰는 곳: src/services/restCountdown.ts(옛 길 start · startUp · stop), src/services/stopwatch.ts(12/28 show · clear · take)
 */
class RestCountdownModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MtRestCountdown")

    // endsAt 은 epoch ms. JS 숫자라 Double 로 받는다
    AsyncFunction("start") { tag: String, endsAt: Double ->
      RestCountdown.start(
        appContext.reactContext ?: throw Exceptions.ReactContextLost(),
        tag,
        endsAt.toLong()
      )
    }

    // 세트를 하는 중 — since(epoch ms)부터 올라가는 시간
    AsyncFunction("startUp") { tag: String, since: Double ->
      RestCountdown.startUp(
        appContext.reactContext ?: throw Exceptions.ReactContextLost(),
        tag,
        since.toLong()
      )
    }

    AsyncFunction<Unit>("stop") {
      RestCountdown.stop(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }

    // ── 스톱워치 알림(12/28) ──
    Events("onTap")

    // 운동 화면이 듣는 동안만 누른 버튼을 바로 전한다. 아무도 안 들으면 부품이 적어 뒀다가 take 로 준다
    OnStartObserving("onTap") {
      Stopwatch.listen { what, at -> sendEvent("onTap", mapOf("what" to what, "at" to at.toDouble())) }
    }
    OnStopObserving("onTap") { Stopwatch.listen(null) }
    OnDestroy { Stopwatch.listen(null) }

    AsyncFunction("show") { state: String ->
      Stopwatch.show(appContext.reactContext ?: throw Exceptions.ReactContextLost(), state)
    }
    AsyncFunction<Unit>("clear") {
      Stopwatch.clear(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }
    AsyncFunction<String>("take") {
      Stopwatch.take(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }

    // 알림을 눌러 앱을 열었다. 접어 둔 운동 화면을 다시 편다
    OnNewIntent { intent ->
      if (intent.getBooleanExtra(Stopwatch.X_OPEN, false)) {
        sendEvent("onTap", mapOf("what" to "open", "at" to System.currentTimeMillis().toDouble()))
      }
    }
  }
}
