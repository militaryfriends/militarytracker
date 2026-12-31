package expo.modules.homewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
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

  /** 칸 높이(dp) 기준 — 두 줄 제목까지 들어가는 높이 · 제목 아래 글과 칼로리 고리가 들어가는 높이 · 'kcal' 글자까지 들어가는 높이 */
  private const val TALL = 158
  private const val LOW = 142
  private const val TINY = 134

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
    for (id in ids(c, m, TodayWidget::class.java)) put(c, m, id, false)
    for (id in ids(c, m, TodayWideWidget::class.java)) put(c, m, id, true)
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
    // 그냥 set 은 한 시간까지 늦을 수 있다. 10분은 권한 없이 정할 수 있는 가장 좁은 폭
    alarm.setWindow(AlarmManager.RTC, minOf(midnight, next ?: midnight), 10 * 60_000L, tick)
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

  fun put(c: Context, m: AppWidgetManager, id: Int, wide: Boolean) = m.updateAppWidget(id, build(c, wide, m.getAppWidgetOptions(id)))

  /**
   * 칸 크기는 폰 · 홈 화면 격자마다 다르다(2x2 가 118dp 인 폰도, 200dp 인 폰도 있다). 홈 화면이 알려 준 크기에 맞춰 그린다.
   * 안드로이드 12 부터는 세로 · 가로 크기를 다 받아 한꺼번에 맡기고, 그 전에는 지금 방향의 크기로 그린다
   */
  fun build(c: Context, wide: Boolean, opts: Bundle?): RemoteViews {
    if (Build.VERSION.SDK_INT >= 31) {
      @Suppress("DEPRECATION")
      val sizes = opts?.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)?.filter { it.width > 0 && it.height > 0 }?.distinct()?.take(8)
      if (!sizes.isNullOrEmpty()) return RemoteViews(sizes.associateWith { one(c, wide, it.width.toInt(), it.height.toInt()) })
    }
    val land = c.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    val w = opts?.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
    val h = opts?.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
    return one(c, wide, if (w > 0) w else if (wide) 320 else 150, if (h > 0) h else 150)
  }

  internal fun one(c: Context, wide: Boolean, w: Int, h: Int): RemoteViews = try {
    draw(c, wide, w, h)
  } catch (_: Exception) {
    // 저장된 내용이 깨졌으면 '앱을 열면 보여요'
    hello(c)
  }

  private fun hello(c: Context) = RemoteViews(c.packageName, R.layout.mt_widget_hello).apply {
    setOnClickPendingIntent(R.id.mt_hello, open(c, "tabs/home", 1))
  }

  /** 제목 크기 — 한 줄에 들어가면 20, 안 들어가면 17 로 줄이고 그래도 길면 두 줄 */
  private fun title(v: RemoteViews, text: String, room: Int, h: Int) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT_BOLD; textSize = 20f }
    val fits = p.measureText(text) <= room - 2
    p.textSize = 17f
    val two = !fits && p.measureText(text) > room - 2
    v.setTextViewText(R.id.mt_title, text)
    v.setTextViewTextSize(R.id.mt_title, TypedValue.COMPLEX_UNIT_DIP, if (fits) 20f else 17f)
    v.setInt(R.id.mt_title, "setMaxLines", if (h < TALL) 1 else 2)
    // 제목이 두 줄이면 그 아래는 한 줄만. 칸이 낮으면 아래 글은 빼고 이번 주 횟수를 남긴다
    v.setInt(R.id.mt_sub, "setMaxLines", if (two || h < TALL) 1 else 2)
    v.setViewVisibility(R.id.mt_sub, if (h < LOW) View.GONE else View.VISIBLE)
  }

  private fun draw(c: Context, wide: Boolean, w: Int, h: Int): RemoteViews {
    val data = load(c) ?: return hello(c)
    val f = frameAt(data.getJSONArray("frames"), System.currentTimeMillis()) ?: return hello(c)
    val words = data.getJSONObject("words")
    val v = RemoteViews(c.packageName, if (wide) R.layout.mt_widget_wide else R.layout.mt_widget_small)
    val today = (Calendar.getInstance().get(Calendar.DAY_OF_WEEK) + 5) % 7
    val week = f.getString("week")

    val food = if (wide) f.optJSONObject("food") else null

    v.setTextViewText(R.id.mt_label, f.getString("label"))
    // 글이 들어갈 너비 — 여백 15씩, 넓은 위젯은 가운데 선(29)과 오른쪽 칸을 뺀다
    val room = if (!wide) w - 30 else if (food != null) w - 30 - 29 - 118 else (w - 30 - 29) / 2
    title(v, f.getString("title"), room, h)
    // 일곱 점(73)과 둥근 표시(34)가 나란히 못 들어가는 좁은 칸에서는 점을 빼고 횟수만
    v.setViewVisibility(R.id.mt_dots, if (room < 109) View.GONE else View.VISIBLE)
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

    v.setViewVisibility(R.id.mt_food, if (food != null) View.VISIBLE else View.GONE)
    v.setViewVisibility(R.id.mt_week, if (food != null) View.GONE else View.VISIBLE)
    if (food != null) {
      val over = food.getBoolean("over")
      // 칸이 낮으면 고리가 숫자보다 작아진다 — 숫자만 크게
      val low = h < LOW
      v.setViewVisibility(R.id.mt_ring, if (low) View.GONE else View.VISIBLE)
      if (!low) v.setImageViewBitmap(R.id.mt_ring, ring(c, food.getDouble("pct").toFloat(), if (over) RED else WHITE))
      v.setTextViewTextSize(R.id.mt_kcal, TypedValue.COMPLEX_UNIT_DIP, if (low) 22f else if (h < TALL) 15f else 18f)
      v.setViewVisibility(R.id.mt_unit, if (h < TINY) View.GONE else View.VISIBLE)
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
