package expo.modules.homewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * 홈 화면 위젯 그리기(12/31). 셈은 하지 않는다. 앱이 맡긴 장면(src/utils/widgetFrames.ts) 가운데 지금 것을 그린다.
 * 아이폰 쪽은 modules/workout-live/widget/HomeWidget.swift. 두 쪽이 같은 내용 · 같은 자리를 보이게 한다.
 */
object TodayUi {
  const val TICK = "expo.modules.homewidget.TICK"
  private const val PREFS = "mt_home_widget"
  private const val KEY = "today"

  private const val RED = 0xFFD13848.toInt()
  private const val WHITE = 0xFFFFFFFF.toInt()
  private const val TRACK = 0x24FFFFFF

  private val DOTS = intArrayOf(R.id.mt_d0, R.id.mt_d1, R.id.mt_d2, R.id.mt_d3, R.id.mt_d4, R.id.mt_d5, R.id.mt_d6)
  private val BIG_DOTS = intArrayOf(R.id.mt_b0, R.id.mt_b1, R.id.mt_b2, R.id.mt_b3, R.id.mt_b4, R.id.mt_b5, R.id.mt_b6)
  private val DOW = intArrayOf(R.id.mt_w0, R.id.mt_w1, R.id.mt_w2, R.id.mt_w3, R.id.mt_w4, R.id.mt_w5, R.id.mt_w6)

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(c: Context, json: String?) {
    // 바로 다시 그리므로 디스크에 쓰는 것을 기다리지 않아도 같은 값을 읽는다
    prefs(c).edit().apply { if (json == null) remove(KEY) else putString(KEY, json) }.apply()
    refresh(c)
  }

  private fun load(c: Context): JSONObject? = try {
    prefs(c).getString(KEY, null)?.let { JSONObject(it) }
  } catch (_: Exception) {
    null
  }

  private fun ids(c: Context, m: AppWidgetManager, cls: Class<*>): IntArray = m.getAppWidgetIds(ComponentName(c, cls)) ?: IntArray(0)

  fun refresh(c: Context) {
    val m = AppWidgetManager.getInstance(c) ?: return
    for (id in ids(c, m, TodayWidget::class.java)) m.updateAppWidget(id, build(c, false))
    for (id in ids(c, m, TodayWideWidget::class.java)) m.updateAppWidget(id, build(c, true))
    schedule(c)
  }

  /** 다음에 바뀔 때(다음 장면 · 자정)에 한 번 깨운다. 정확한 알람이 아니라 권한이 필요 없고, 화면이 꺼져 있으면 켜질 때 온다 */
  fun schedule(c: Context) {
    val alarm = c.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val tick = PendingIntent.getBroadcast(
      c, 0, Intent(c, TodayWidget::class.java).setAction(TICK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val m = AppWidgetManager.getInstance(c)
    if (m == null || ids(c, m, TodayWidget::class.java).isEmpty() && ids(c, m, TodayWideWidget::class.java).isEmpty()) {
      alarm.cancel(tick)
      return
    }
    val now = System.currentTimeMillis()
    val midnight = Calendar.getInstance().apply {
      timeInMillis = now
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 2); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val frames = load(c)?.optJSONArray("frames")
    val next = frames?.let { a -> (0 until a.length()).map { a.getJSONObject(it).optDouble("at").toLong() }.firstOrNull { it > now } }
    alarm.set(AlarmManager.RTC, minOf(midnight, next ?: midnight), tick)
  }

  /** 지금 장면 — 아직 시각이 안 된 것은 건너뛴다. 폰 시계를 뒤로 돌렸으면 첫 장면 */
  private fun frameAt(frames: JSONArray, now: Long): JSONObject? {
    var hit: JSONObject? = null
    for (i in 0 until frames.length()) {
      val f = frames.getJSONObject(i)
      if (f.optDouble("at") <= now) hit = f
    }
    return hit ?: frames.optJSONObject(0)
  }

  private fun open(c: Context, path: String, code: Int): PendingIntent = PendingIntent.getActivity(
    c, code,
    Intent(Intent.ACTION_VIEW, Uri.parse("militarytracker://$path")).setPackage(c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )

  fun build(c: Context, wide: Boolean): RemoteViews = try {
    draw(c, wide)
  } catch (_: Exception) {
    // 저장된 내용이 깨졌으면 '앱을 열면 보여요'
    hello(c)
  }

  private fun hello(c: Context) = RemoteViews(c.packageName, R.layout.mt_widget_hello).apply {
    setOnClickPendingIntent(R.id.mt_hello, open(c, "tabs/home", 1))
  }

  private fun draw(c: Context, wide: Boolean): RemoteViews {
    val data = load(c) ?: return hello(c)
    val f = frameAt(data.getJSONArray("frames"), System.currentTimeMillis()) ?: return hello(c)
    val words = data.getJSONObject("words")
    val v = RemoteViews(c.packageName, if (wide) R.layout.mt_widget_wide else R.layout.mt_widget_small)
    val today = (Calendar.getInstance().get(Calendar.DAY_OF_WEEK) + 5) % 7
    val week = f.getString("week")

    v.setTextViewText(R.id.mt_label, f.getString("label"))
    v.setTextViewText(R.id.mt_title, f.getString("title"))
    v.setTextViewText(R.id.mt_sub, f.getString("sub"))
    v.setTextViewText(R.id.mt_count, "${f.getInt("did")} / ${f.getInt("goal")}")
    v.setContentDescription(R.id.mt_count, "${words.getString("week")} ${f.getInt("did")} / ${f.getInt("goal")}")
    DOTS.forEachIndexed { i, id -> v.setImageViewResource(id, dot(week, i, today)) }
    when (f.getString("mode")) {
      "go" -> badge(v, R.drawable.mt_badge_go)
      "done" -> badge(v, R.drawable.mt_badge_done)
      "none" -> badge(v, R.drawable.mt_badge_add)
      else -> v.setViewVisibility(R.id.mt_badge, View.GONE)
    }
    v.setOnClickPendingIntent(R.id.mt_workout, open(c, "tabs/home", 1))
    if (!wide) return v

    val food = f.optJSONObject("food")
    v.setViewVisibility(R.id.mt_food, if (food != null) View.VISIBLE else View.GONE)
    v.setViewVisibility(R.id.mt_week, if (food != null) View.GONE else View.VISIBLE)
    if (food != null) {
      val over = food.getBoolean("over")
      v.setImageViewBitmap(R.id.mt_ring, ring(c, food.getDouble("pct").toFloat(), if (over) RED else WHITE))
      v.setTextViewText(R.id.mt_kcal, food.getString("num"))
      v.setTextViewText(R.id.mt_food_label, food.getString("label"))
      v.setTextViewText(R.id.mt_protein_label, words.getString("protein"))
      v.setTextViewText(R.id.mt_protein, food.getString("protein"))
      v.setProgressBar(R.id.mt_protein_bar, 1000, (food.getDouble("proteinPct") * 1000).toInt(), false)
      v.setOnClickPendingIntent(R.id.mt_food, open(c, "tabs/diet", 2))
    } else {
      v.setTextViewText(R.id.mt_week_label, words.getString("week"))
      v.setTextViewText(R.id.mt_week_did, "${f.getInt("did")}")
      v.setTextViewText(R.id.mt_week_goal, "/ ${f.getInt("goal")}")
      val dow = words.getJSONArray("dow")
      BIG_DOTS.forEachIndexed { i, id -> v.setImageViewResource(id, dot(week, i, today)) }
      DOW.forEachIndexed { i, id -> v.setTextViewText(id, dow.optString(i)) }
      v.setOnClickPendingIntent(R.id.mt_week, open(c, "history", 3))
    }
    return v
  }

  private fun badge(v: RemoteViews, res: Int) {
    v.setViewVisibility(R.id.mt_badge, View.VISIBLE)
    v.setImageViewResource(R.id.mt_badge, res)
  }

  private fun dot(week: String, i: Int, today: Int): Int = when {
    week.getOrNull(i) == '1' -> R.drawable.mt_dot_on
    i == today -> R.drawable.mt_dot_today
    else -> R.drawable.mt_dot_off
  }

  private fun ring(c: Context, pct: Float, color: Int): Bitmap {
    val px = (78 * c.resources.displayMetrics.density).toInt().coerceIn(78, 312)
    val w = px * 0.102f
    val b = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val box = RectF(w / 2 + 1, w / 2 + 1, px - w / 2 - 1, px - w / 2 - 1)
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = w; this.color = TRACK }
    Canvas(b).apply {
      drawArc(box, 0f, 360f, false, p)
      if (pct > 0f) {
        p.color = color
        p.strokeCap = Paint.Cap.ROUND
        drawArc(box, -90f, 360f * pct.coerceAtMost(1f), false, p)
      }
    }
    return b
  }
}
