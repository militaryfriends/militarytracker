package expo.modules.restcountdown

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS 에서 부르는 얇은 문. 하는 일은 전부 RestCountdown(자바, 안드로이드 기본 클래스만)에 있다.
 * 쓰는 곳: src/services/restCountdown.ts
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
  }
}
