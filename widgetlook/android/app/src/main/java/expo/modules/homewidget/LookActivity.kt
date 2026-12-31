package expo.modules.homewidget

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.LinearLayout
import org.json.JSONObject

/** 진짜 위젯 길(AppWidgetHost)로 두 위젯을 띄운다. 내용은 앱과 같은 TodayUi.save 로 바꾼다 */
class LookActivity : Activity() {
  private lateinit var host: AppWidgetHost
  private fun px(d: Int) = (d * resources.displayMetrics.density).toInt()

  override fun onCreate(b: Bundle?) {
    super.onCreate(b)
    host = AppWidgetHost(this, 77)
    host.deleteHost()
    host = AppWidgetHost(this, 77)
    val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(0xFF8A8F98.toInt()) }
    val m = AppWidgetManager.getInstance(this)
    val sizes = listOf(Triple(TodayWidget::class.java, 160, 160), Triple(TodayWideWidget::class.java, 344, 160), Triple(TodayWidget::class.java, 130, 118), Triple(TodayWideWidget::class.java, 286, 118))
    for ((cls, w, h) in sizes) {
      val id = host.allocateAppWidgetId()
      val ok = m.bindAppWidgetIdIfAllowed(id, ComponentName(this, cls))
      Log.i("LOOK", "bind ${cls.simpleName} $ok")
      if (!ok) continue
      val v = host.createView(this, id, m.getAppWidgetInfo(id))
      v.setPadding(0, 0, 0, 0)
      v.updateAppWidgetSize(Bundle(), listOf(android.util.SizeF(w.toFloat(), h.toFloat())))
      col.addView(v, LinearLayout.LayoutParams(px(w), px(h)).apply { topMargin = px(14) })
    }
    setContentView(FrameLayout(this).apply { addView(col, FrameLayout.LayoutParams(-1, -1)) })
    host.startListening()
    show(intent)
  }

  override fun onNewIntent(i: Intent) { super.onNewIntent(i); show(i) }

  private fun show(i: Intent) {
    val name = i.getStringExtra("name")
    val all = JSONObject(assets.open("data.json").bufferedReader().readText())
    TodayUi.save(this, if (name == null) null else all.getJSONObject(name).toString())
    Log.i("LOOK", "show $name")
  }
}
