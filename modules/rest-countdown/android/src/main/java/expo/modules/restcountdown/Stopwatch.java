package expo.modules.restcountdown;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 운동 중 알림 = 스톱워치(12/28 대표: "휴식중 스탑워치로 바꾸라니깐", "상단바 알림, 잠금화면 상태바 등 전부 그리고 고급스럽게").
 *
 * 주인공은 숫자 하나다. 알림창 · 잠금 화면에는 큰 숫자, 상태 표시줄에는 작은 아이콘 자리에 같은 숫자.
 * 앞의 길(RestCountdown)은 expo-notifications 가 띄운 알림에 작은 시간만 얹었다. 여기서는 알림을 통째로 맡는다: 띄우기 · 고치기 · 지우기 · 버튼.
 *
 *  쉬는 중(rest)      남은 시간이 줄어든다 + 얇은 선 · [+30초] [휴식 끝내기]
 *  세트 차례(turn)    휴식이 끝난 때부터 올라간다, 숫자가 빨강 · [세트 완료] [+30초]
 *  세트 하는 중(doing) 시작한 때부터 올라간다 · [세트 완료]
 *  시간 없음(idle)    아직 시작한 세트도 쉰 적도 없다. 숫자 없이 다음에 할 것만
 *
 * 숫자는 폰이 센다(Chronometer). 앱이 얼려지거나 꺼져도 움직인다. 상태 표시줄 숫자와 얇은 선만 StopwatchService 가 1초마다 다시 그린다.
 * 상태를 바꾸는 글자는 앱이 세 상태 것을 한꺼번에 보내 둔다(show). 그래서 휴식이 끝나거나 버튼을 누르면 앱 코드를 기다리지 않고 바로 바뀐다.
 * 앱 코드에는 누른 것을 알려 주고(listener), 듣는 이가 없으면 적어 뒀다가 다음에 켤 때 준다(take).
 *
 * 일부러 안드로이드 기본 클래스만 쓴다(Expo · 코틀린 없음). 이 파일들만 따로 묶어 가상 폰에서 시험한다.
 */
public final class Stopwatch {
  private Stopwatch() {}

  /** 우리 알림의 번호. expo-notifications 는 0 번(과 tag)을 쓴다 */
  static final int ID = 7301;
  /** 앱이 꺼져 있는 동안 [+30초]로 늘린 휴식의 '휴식 끝' */
  private static final int BELL = 7302;
  static final String ACTION = "expo.modules.restcountdown.STOPWATCH";
  /** 알림을 눌러 앱을 열었다는 표시 */
  static final String X_OPEN = "mtStopwatchOpen";
  static final String X_DO = "do";
  static final String X_AT = "at";
  static final String MORE = "more", SKIP = "skip", DONE = "done", GONE = "gone", END = "end", KEEP = "keep", TICK = "tick";
  private static final int RED = 0xFFD13848;
  /** 상태 표시줄 숫자를 그리는 서비스는 3분까지만 돈다. 그 전에 알람으로 다시 켜 이어 간다 */
  private static final long RENEW_MS = 165_000L;
  private static final long GUARD_MS = 900L;
  private static final long MORE_MS = 30_000L;
  /** 올라가는 시간은 한 시간까지만. 앱을 꺼 버린 뒤에도 계속 흐르지 않게 거둔다 */
  static final long KEEP_MS = 60L * 60L * 1000L;
  private static final long KEEP_SLACK_MS = 10L * 60L * 1000L;

  /** 누른 버튼을 앱 코드에 전하는 자리. 듣고 있을 때만 있다 */
  public interface Listener { void onTap(String what, long at); }
  private static Listener listener;
  private static JSONObject cur;
  private static boolean read;
  private static StopwatchService service;
  /** 상태가 버튼 · 시간 때문에 바뀐 때 */
  private static long turned = -GUARD_MS;

  public static synchronized void listen(Listener l) { listener = l; }
  static synchronized void attach(StopwatchService s) { service = s; }

  // ─── 앱이 부르는 것 ───────────────────────────────────────────────────────

  /**
   * 띄우거나 고친다. s: mode(rest · turn · doing · idle) · endsAt · from(이번 휴식을 시작한 때) · since · channel ·
   *   rest · turn · doing · idle(상태마다의 작은 글씨. turn 이 비면 다음에 할 것이 없다 → 휴식이 끝나면 지운다) · name · detail(다음에 할 것: 종목, 무게와 횟수) ·
   *   id(어느 운동인가) · bell · bellTitle(앱이 꺼져 있을 때 휴식 끝을 알릴 통로와 제목) · more · skip · done(버튼) · oneTap([세트 완료] 한 번으로 기록되나) · later([세트 완료]를 받을 앱이 꺼져 있을 때의 한 줄)
   */
  public static synchronized void show(Context context, String s) throws JSONException {
    Context ctx = context.getApplicationContext();
    JSONObject o = new JSONObject(s);
    o.remove("busyAt");
    o.remove("note");
    // 버튼 자리가 바뀌는 순간이다. 앞의 버튼을 두 번째로 누른 것이 새 버튼에 떨어지지 않게(GUARD_MS)
    if (!o.optString("mode").equals(state(ctx) == null ? "" : mode())) turned = SystemClock.elapsedRealtime();
    put(ctx, o);
    nm(ctx).cancel(BELL);
    long now = System.currentTimeMillis();
    if ("rest".equals(mode()) && o.optLong("endsAt") <= now) { rested(ctx); return; }
    refresh(ctx);
  }

  /** 앱으로 돌아왔다 · 운동이 끝났다 */
  public static synchronized void clear(Context context) {
    Context ctx = context.getApplicationContext();
    prefs(ctx).edit().remove("taps").apply(); // 이어 가는 운동은 이보다 먼저 take 로 가져간다
    nm(ctx).cancel(BELL);
    drop(ctx);
  }

  /** 알림만 거둔다. 앱이 꺼져 있는 동안 눌려 적어 둔 버튼은 남긴다: "앱을 열면 기록돼요"라고 했다 */
  private static void drop(Context ctx) {
    put(ctx, null);
    alarm(ctx);
    nm(ctx).cancel(ID);
    if (service != null) service.finish();
  }

  /** 앱이 꺼져 있는 동안 눌린 버튼들과 지금 끝나는 시각. 한 번 주면 지운다. {taps:[{what,at}], mode, endsAt, since} */
  public static synchronized String take(Context context) {
    Context ctx = context.getApplicationContext();
    JSONObject o = state(ctx), out = new JSONObject();
    SharedPreferences p = prefs(ctx);
    try {
      out.put("taps", new JSONArray(p.getString("taps", "[]")));
      if (o != null) out.put("mode", o.optString("mode")).put("endsAt", o.optLong("endsAt")).put("since", o.optLong("since"));
    } catch (JSONException e) { /* 빈 것을 준다 */ }
    p.edit().remove("taps").apply();
    return out.toString();
  }

  // ─── 버튼 · 알람(StopwatchReceiver) ────────────────────────────────────────

  static synchronized void on(Context context, String what, long at) {
    Context ctx = context.getApplicationContext();
    JSONObject o = state(ctx);
    if (o == null || what == null) return;
    long now = System.currentTimeMillis();
    if (END.equals(what)) {
      if ("rest".equals(mode()) && o.optLong("endsAt") == at && now >= at) rested(ctx);
      return;
    }
    if (KEEP.equals(what)) {
      if (o.optLong("since") == at && !"rest".equals(mode())) drop(ctx);
      return;
    }
    if (GONE.equals(what)) { drop(ctx); return; }
    if (TICK.equals(what)) { if (timed()) refresh(ctx); return; }
    if (busy(o)) return; // 방금 누른 [세트 완료]를 앱이 적는 중이다. 두 번 눌러 다음 세트까지 기록되지 않게
    try {
      if (MORE.equals(what)) {
        boolean resting = "rest".equals(mode()) && o.optLong("endsAt") > now;
        o.put("endsAt", (resting ? o.optLong("endsAt") : now) + MORE_MS);
        if (!resting) o.put("mode", "rest").put("from", now);
      } else if (SKIP.equals(what)) {
        if (!"rest".equals(mode()) || SystemClock.elapsedRealtime() - turned < GUARD_MS) return;
        boolean next = o.optString("turn").length() > 0 && o.optBoolean("canStart");
        o.put("mode", next ? "doing" : "idle").put("since", next ? now : 0L);
      } else if (DONE.equals(what)) {
        // [휴식 끝내기]를 두 번 누르면 둘째는 그 자리에 막 나타난 [세트 완료]를 누른다. 하지도 않은 세트가 기록되지 않게.
        // 쉬는 중이면 앞의 [세트 완료]를 앱이 이미 적은 뒤에 옛 버튼의 둘째 누름이 온 것이다
        if ("rest".equals(mode()) || !o.optBoolean("oneTap") || SystemClock.elapsedRealtime() - turned < GUARD_MS) return;
        o.put("busyAt", now);
      } else return;
    } catch (JSONException e) { return; }
    if (!DONE.equals(what)) turned = SystemClock.elapsedRealtime();
    put(ctx, o);
    boolean heard = listener != null;
    if (heard) listener.onTap(what, now);
    else {
      try {
        SharedPreferences p = prefs(ctx);
        JSONArray a = new JSONArray(p.getString("taps", "[]"));
        a.put(new JSONObject().put("what", what).put("at", now).put("id", o.optString("id")));
        p.edit().putString("taps", a.toString()).commit();
        if (DONE.equals(what)) o.put("note", o.optString("later"));
        // 앱이 걸어 둔 '휴식 끝' 알림은 옛 시각의 것이다. 거두고, 늘린 휴식이면 여기서 직접 알린다
        dropRestAlert(ctx);
        o.put("ring", MORE.equals(what));
      } catch (JSONException e) { /* 못 적으면 앱에서 직접 기록한다 */ }
      put(ctx, o);
    }
    refresh(ctx);
  }

  /** 휴식이 끝났다. 소리는 같은 시각의 '휴식 끝' 알림이 낸다 */
  static synchronized void rested(Context ctx) {
    JSONObject o = state(ctx);
    if (o == null || !"rest".equals(mode())) return;
    long ends = o.optLong("endsAt");
    if (o.optString("turn").length() == 0 || System.currentTimeMillis() - ends > KEEP_MS) { drop(ctx); return; }
    boolean ring = o.optBoolean("ring");
    try { o.put("mode", "turn").put("since", ends).put("ring", false); } catch (JSONException e) { return; }
    turned = SystemClock.elapsedRealtime();
    put(ctx, o);
    refresh(ctx);
    // 1초마다 그리던 서비스가 스스로 여기 왔으면 3분을 새로 못 받았다. 곧바로 알람을 한 번 울려 그때 새로 받는다
    renew(ctx, 100L);
    if (ring) bell(ctx, o);
  }

  /** 앱이 꺼진 동안 늘린 휴식이 끝났다. 소리와 진동은 '휴식 끝' 통로의 것 */
  private static void bell(Context ctx, JSONObject o) {
    String ch = o.optString("bell");
    if (ch.length() == 0) return;
    try {
      nm(ctx).notify(BELL, new Notification.Builder(ctx, ch)
        .setSmallIcon(plainIcon(ctx)).setColor(RED)
        .setContentTitle(o.optString("bellTitle")).setContentText(o.optString("name") + (o.optString("detail").length() > 0 ? " · " + o.optString("detail") : ""))
        .setContentIntent(open(ctx)).setAutoCancel(true).setTimeoutAfter(60_000L).setGroup("mt.bell").build());
    } catch (RuntimeException e) { /* 알림을 끈 폰 */ }
  }

  /** expo-notifications 에 걸어 둔 '휴식 끝' · '3분 무응답'(services/reminders 의 REST_ID · NUDGE_ID)을 거둔다. 그 부품이 스스로에게 보내는 것과 같은 방송 */
  private static void dropRestAlert(Context ctx) {
    try {
      ctx.sendBroadcast(new Intent("expo.modules.notifications.NOTIFICATION_EVENT", Uri.parse("expo-notifications://notifications/scheduled"))
        .setClassName(ctx, "expo.modules.notifications.service.NotificationsService")
        .putExtra("type", "removeSelected").putExtra("identifiers", new String[] { "mt-rest-end", "mt-rest-nudge" }));
    } catch (RuntimeException e) { /* 없으면 옛 시각에 한 번 울릴 뿐이다 */ }
  }

  // ─── 상태 ────────────────────────────────────────────────────────────────

  private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences("mt_stopwatch", Context.MODE_PRIVATE); }

  /** 앱이 꺼졌다 버튼 때문에 새로 켜져도 이어 가게 폰에 적어 둔다 */
  static synchronized JSONObject state(Context ctx) {
    if (!read) {
      read = true;
      try {
        String s = prefs(ctx).getString("state", null);
        cur = s == null ? null : new JSONObject(s);
      } catch (JSONException e) { cur = null; }
    }
    return cur;
  }

  private static void put(Context ctx, JSONObject o) {
    read = true;
    cur = o;
    SharedPreferences.Editor e = prefs(ctx).edit();
    if (o == null) e.remove("state"); else e.putString("state", o.toString());
    e.apply();
  }

  private static String mode() { return cur == null ? "" : cur.optString("mode"); }

  /** 숫자가 있는 상태인가 */
  static synchronized boolean timed() {
    return cur != null && ("rest".equals(mode()) || (cur.optLong("since") > 0L && !"idle".equals(mode())));
  }

  /** 지금 보일 초. 줄어드는 쪽은 올림(0 이 되는 순간이 끝나는 순간), 올라가는 쪽은 내림 */
  static synchronized long seconds() {
    long now = System.currentTimeMillis();
    return "rest".equals(mode()) ? Math.max(0L, (cur.optLong("endsAt") - now + 999L) / 1000L) : Math.max(0L, (now - cur.optLong("since")) / 1000L);
  }

  /** 다음 숫자로 바뀔 때까지(ms) */
  static synchronized long untilNext() {
    long now = System.currentTimeMillis();
    if (cur == null) return 1000L;
    if ("rest".equals(mode())) return Math.max(0L, cur.optLong("endsAt") - now) % 1000L + 5L;
    return 1000L - Math.max(0L, now - cur.optLong("since")) % 1000L + 5L;
  }

  // ─── 그리기 ──────────────────────────────────────────────────────────────

  private static NotificationManager nm(Context ctx) { return (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE); }

  static boolean screenOn(Context ctx) {
    PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
    return pm == null || pm.isInteractive();
  }

  /** 지금 상태로 알림을 고치고 알람을 다시 건다. 숫자가 있으면 상태 표시줄에 그리는 서비스도 켠다(이미 돌면 3분을 새로 받는다) */
  private static void refresh(Context ctx) {
    alarm(ctx);
    boolean live = timed();
    if (live) try {
      // 앱을 막 나왔을 때 · 알림 버튼을 눌렀을 때 · 정확한 알람이 울렸을 때만 폰이 받아 준다. 안 받아 주면 숫자는 알림창 · 잠금 화면에만
      ctx.startForegroundService(new Intent(ctx, StopwatchService.class));
    } catch (RuntimeException e) { /* 아래에서 보통 알림으로 */ }
    if (service != null) { service.draw(); return; }
    try { nm(ctx).notify(ID, build(ctx, false)); } catch (RuntimeException e) { /* 알림을 끈 폰 */ }
  }

  static void post(Context ctx, boolean ticking) {
    try { nm(ctx).notify(ID, build(ctx, ticking)); } catch (RuntimeException e) { /* 다음 초에 다시 */ }
  }

  /** ticking: 1초마다 다시 그리는 중인가. 그럴 때만 아이콘에 숫자를, 카드에 줄어드는 선을 넣는다(멈춘 숫자 · 멈춘 선은 틀린 그림이다) */
  static synchronized Notification build(Context ctx, boolean ticking) {
    JSONObject o = state(ctx);
    boolean none = o == null;
    if (none) o = new JSONObject();
    String m = o.optString("mode"), label = o.optString(m.length() == 0 ? "idle" : m);
    boolean rest = "rest".equals(m), live = timed();
    String name = o.optString("name"), detail = o.optString("detail");
    if (o.optString("note").length() > 0) { name = o.optString("note"); detail = ""; }
    String line = name + (name.length() > 0 && detail.length() > 0 ? " · " : "") + detail;

    Notification.Builder b = new Notification.Builder(ctx, o.optString("channel", "workout-live-v2"))
      .setSmallIcon(ticking && live ? digits(seconds()) : plainIcon(ctx))
      .setColor(RED)
      // 카드 말고 글자만 읽는 곳(시계 · 화면 읽기)을 위한 것
      .setContentTitle(label).setContentText(line)
      .setShowWhen(false).setOnlyAlertOnce(true).setOngoing(true).setLocalOnly(true)
      // '휴식 끝' 알림이 같이 뜨면 폰이 둘을 한 묶음으로 접어 큰 숫자가 사라진다(가상 폰, 안드로이드 15). 제 묶음을 줘 따로 둔다
      .setGroup("mt.stopwatch")
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(open(ctx)).setDeleteIntent(tap(ctx, GONE, 0L))
      .setStyle(new Notification.DecoratedCustomViewStyle())
      .setCustomContentView(card(ctx, R.layout.mt_stopwatch_small, false, o, label, line, "", live, ticking))
      .setCustomBigContentView(card(ctx, R.layout.mt_stopwatch_big, true, o, label, name, detail, live, ticking));
    if (Build.VERSION.SDK_INT >= 31) {
      // 보통은 폰이 이런 알림을 10초까지 미룬다. 바로 띄우되, 그 사이 지운 것(붙였다 바로 뗀다)은 미루게 둬 번쩍이지 않게
      b.setForegroundServiceBehavior(none ? Notification.FOREGROUND_SERVICE_DEFERRED : Notification.FOREGROUND_SERVICE_IMMEDIATE);
      b.setCategory(Notification.CATEGORY_STOPWATCH);
    }
    return b.build();
  }

  /** [세트 완료]를 누른 뒤 앱이 적을 때까지. 앱이 못 적었으면(4초) 버튼을 돌려준다. 앱이 꺼져 있어 적어만 뒀으면 앱을 열 때까지 */
  private static boolean busy(JSONObject o) {
    return o.optString("note").length() > 0 || Math.abs(System.currentTimeMillis() - o.optLong("busyAt")) < 4000L;
  }

  /** 지금 누를 수 있는 것(왼쪽부터). [+30초]는 늘 왼쪽이다: 휴식이 끝나는 순간 누르던 자리가 [세트 완료]로 바뀌면 안 된다. 적는 중이면 없다 */
  private static String[] buttons(JSONObject o) {
    String m = o.optString("mode");
    boolean one = o.optBoolean("oneTap");
    if (busy(o)) return new String[0];
    if ("rest".equals(m)) return new String[] { MORE, SKIP };
    if ("turn".equals(m)) return one ? new String[] { MORE, DONE } : new String[] { MORE };
    return one ? new String[] { DONE } : new String[0];
  }

  private static RemoteViews card(Context ctx, int layout, boolean big, JSONObject o, String label, String line, String detail, boolean live, boolean ticking) {
    boolean rest = "rest".equals(o.optString("mode")), turn = "turn".equals(o.optString("mode"));
    RemoteViews v = new RemoteViews(ctx.getPackageName(), layout);
    // 폰의 큰 글자 설정을 따르되, 접힌 칸은 높이가 정해져 있어(안드로이드 12 이상 48dp) 넘치지 않는 데까지만
    float fs = Math.min(Math.max(ctx.getResources().getConfiguration().fontScale, 0.9f), big ? 1.5f : 1.15f);
    v.setTextViewText(R.id.mt_sw_label, label);
    v.setTextViewTextSize(R.id.mt_sw_label, TypedValue.COMPLEX_UNIT_DIP, (big ? 14f : 13f) * fs);
    v.setTextViewText(R.id.mt_sw_line, line);
    v.setTextViewTextSize(R.id.mt_sw_line, TypedValue.COMPLEX_UNIT_DIP, (big ? 15f : 14f) * fs);
    v.setViewVisibility(R.id.mt_sw_line, line.length() > 0 ? View.VISIBLE : View.GONE);
    // 색이 다른 숫자 둘을 두고 하나만 보인다. 색을 바꿔 칠하면 폰이 앞의 색을 그대로 둘 수 있다
    time(v, R.id.mt_sw_time, live && !turn, rest, o);
    time(v, R.id.mt_sw_time_red, live && turn, false, o);
    if (big) {
      v.setTextViewText(R.id.mt_sw_detail, detail);
      v.setTextViewTextSize(R.id.mt_sw_detail, TypedValue.COMPLEX_UNIT_DIP, 15f * fs);
      v.setViewVisibility(R.id.mt_sw_detail, detail.length() > 0 ? View.VISIBLE : View.GONE);
      long all = o.optLong("endsAt") - o.optLong("from"), left = o.optLong("endsAt") - System.currentTimeMillis();
      boolean bar = rest && ticking && all > 0L;
      v.setViewVisibility(R.id.mt_sw_bar, bar ? View.VISIBLE : View.GONE);
      String[] todo = buttons(o);
      int[] ids = { R.id.mt_sw_btn1, R.id.mt_sw_btn2 };
      v.setViewVisibility(R.id.mt_sw_buttons, todo.length > 0 ? View.VISIBLE : View.GONE);
      for (int i = 0; i < ids.length; i++) {
        String t = i < todo.length ? o.optString(todo[i]) : "";
        v.setViewVisibility(ids[i], t.length() > 0 ? View.VISIBLE : View.GONE);
        if (t.length() == 0) continue;
        v.setTextViewText(ids[i], t);
        v.setTextViewTextSize(ids[i], TypedValue.COMPLEX_UNIT_DIP, 14f * Math.min(fs, 1.3f));
        v.setOnClickPendingIntent(ids[i], tap(ctx, todo[i], 0L));
      }
      if (bar) v.setProgressBar(R.id.mt_sw_bar, 1000, (int) Math.max(0L, Math.min(1000L, left * 1000L / all)), false);
    }
    return v;
  }

  private static void time(RemoteViews v, int id, boolean on, boolean down, JSONObject o) {
    v.setViewVisibility(id, on ? View.VISIBLE : View.GONE);
    long now = System.currentTimeMillis(), up = SystemClock.elapsedRealtime();
    // 폰의 시계 칸은 초를 버림으로 센다. 줄어드는 쪽에 0.95초를 더해 0:00 이 되는 순간을 끝나는 순간에 맞춘다
    long base = down ? up + (o.optLong("endsAt") - now) + 950L : up - (now - o.optLong("since"));
    v.setChronometerCountDown(id, down);
    v.setChronometer(id, on ? base : up, null, on);
  }

  private static Icon plainIcon(Context ctx) {
    int id = ctx.getResources().getIdentifier("notification_icon", "drawable", ctx.getPackageName());
    if (id == 0) id = ctx.getApplicationInfo().icon;
    return id == 0 ? digits(0L) : Icon.createWithResource(ctx, id);
  }

  /** 상태 표시줄 아이콘 자리(24dp 네모)에 꽉 차게 그린 시간. 폰이 글자색을 바탕에 맞춰 준다(흰 모양만 쓴다) */
  static Icon digits(long s) {
    int n = 96;
    String t = s >= 6000L ? "99+" : s / 60L + ":" + (s % 60L < 10L ? "0" : "") + s % 60L;
    Bitmap bm = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    p.setColor(Color.WHITE);
    p.setTypeface(Typeface.create("sans-serif-condensed", Typeface.BOLD));
    p.setFontFeatureSettings("tnum");
    p.setTextAlign(Paint.Align.CENTER);
    p.setTextSize(84f);
    float w = p.measureText(t);
    if (w > n) p.setTextScaleX(n / w);
    // 높이는 늘 같은 글자로 잰다. 숫자마다 재면 1초마다 위아래로 떤다
    Rect r = new Rect();
    p.getTextBounds("0", 0, 1, r);
    new Canvas(bm).drawText(t, n / 2f, n / 2f - r.exactCenterY(), p);
    return Icon.createWithBitmap(bm);
  }

  // ─── 눌렀을 때 · 알람 ──────────────────────────────────────────────────────

  private static PendingIntent open(Context ctx) {
    Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
    if (i == null) i = new Intent();
    i.putExtra(X_OPEN, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    return PendingIntent.getActivity(ctx, ID, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  private static PendingIntent tap(Context ctx, String what, long at) {
    Intent i = new Intent(ctx, StopwatchReceiver.class).setAction(ACTION + "." + what).putExtra(X_DO, what).putExtra(X_AT, at);
    // 버튼은 바로 받아야 한다. 뒤에서 도는 방송은 폰이 바쁘면 몇 초 밀린다
    i.addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
    return PendingIntent.getBroadcast(ctx, ID, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  /** 앱이 얼려졌거나 꺼진 동안에도: 휴식이 끝나는 순간 바꾸기, 올라가는 시간은 한 시간 뒤 거두기 */
  private static void alarm(Context ctx) {
    try {
      AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (am == null) return;
      am.cancel(tap(ctx, END, 0L));
      am.cancel(tap(ctx, KEEP, 0L));
      am.cancel(tap(ctx, TICK, 0L));
      if (cur == null) return;
      if (timed()) renew(ctx, RENEW_MS);
      if ("rest".equals(mode())) {
        long at = cur.optLong("endsAt");
        PendingIntent pi = tap(ctx, END, at);
        // 안드로이드 12+ 는 '알람 및 리마인더' 허용이 있을 때만 정한 시각에 울린다. 없으면 조금 늦을 수 있는 쪽으로
        if (exact(am)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at + 50L, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at + 50L, pi);
      } else {
        long since = cur.optLong("since");
        am.setWindow(AlarmManager.RTC, (since > 0L ? since : System.currentTimeMillis()) + KEEP_MS, KEEP_SLACK_MS, tap(ctx, KEEP, since));
      }
    } catch (RuntimeException e) {
      // 예비 길일 뿐이다. 앱이 살아 있으면 서비스가 먼저 한다
    }
  }

  private static boolean exact(AlarmManager am) { return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms(); }

  /** 폰을 깨우지 않는 알람(RTC). 화면을 꺼 둔 사이의 것은 다음에 켤 때 울려, 그때 숫자가 돌아온다. 정확한 알람만 뒤에서 서비스를 켤 수 있다 */
  private static void renew(Context ctx, long ms) {
    AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    try { if (am != null && exact(am)) am.setExact(AlarmManager.RTC, System.currentTimeMillis() + ms, tap(ctx, TICK, 0L)); }
    catch (RuntimeException e) { /* 숫자는 알림창 · 잠금 화면에 그대로 있다 */ }
  }

}
