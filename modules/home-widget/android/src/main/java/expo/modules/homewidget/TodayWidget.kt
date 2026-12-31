package expo.modules.homewidget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** 작은 위젯(2x2) — 오늘 운동 · 이번 주 */
open class TodayWidget : AppWidgetProvider() {
  protected open val wide = false

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) TodayUi.put(context, manager, id, wide)
    TodayUi.schedule(context)
  }

  /** 크기를 바꾸면 그 크기에 맞게 다시 */
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    TodayUi.put(context, manager, id, wide)

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    // 자정 · 월요일처럼 앱을 안 열어도 바뀌어야 하는 시각(TodayUi.schedule)
    if (intent.action == TodayUi.TICK) TodayUi.refresh(context)
  }
}

/** 넓은 위젯(4x2) — 오늘 운동 + 남은 칼로리 · 단백질 */
class TodayWideWidget : TodayWidget() {
  override val wide = true
}
