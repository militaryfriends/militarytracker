package expo.modules.restcountdown;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.List;

import org.json.JSONObject;

/**
 * 알림 목록의 '휴식 중' 한 줄에 스스로 줄어드는 남은 시간을 얹는다(2026-12-25 대표: "남은 시간 그냥 타이머처럼").
 *
 * 그 한 줄은 expo-notifications 가 띄운다(버튼 [+30초] [휴식 끝내기]와 눌렀을 때 처리까지). 여기서는 떠 있는 그 알림을 찾아
 * 그대로 되살린 뒤(Notification.Builder.recoverBuilder) 카운트다운만 켜서 같은 자리(tag, 번호 0)에 다시 올린다.
 * 버튼 · 색 · 아이콘 · 누름 처리는 원래 것 그대로다.
 *
 * 어느 알림에 얹나: 앱이 알림 data 에 넣은 restEndsAt(끝나는 시각)이 같은 것에만. 라이브러리는 알림을 조금 늦게 올리고
 * 그 사이에는 앞의 알림('다음 세트 차례' · 앞 휴식)이 그 자리에 있다. 값이 같은 것만 건드리면 옛 알림을 새 알림 위에 덮어쓸 일이 없다.
 *
 * 끝나는 순간: 카운트다운은 0 아래(-0:05)로 계속 내려간다. 그래서 끝나면 이 한 줄을 '3세트 차례'와 끝난 뒤 흐른 시간으로 바꾼다
 * (12/28, 앱이 그 제목을 data 에 같이 보냈을 때. 안 보냈으면 예전처럼 지운다). 소리와 [세트 완료]는 같은 시각의 '휴식 끝' 알림이 맡는다.
 * 바꾸는 것은 같은 프로세스의 Handler 가 하고, 프로세스가 얼려졌거나 죽었을 때를 위해 AlarmManager 에 예비 알람을 건다.
 * '알람 및 리마인더' 허용이 없으면 예비 알람이 늦을 수 있고, 그동안은 알림창에 0 아래 숫자가 보인다
 * (12/25 에뮬레이터: 프로세스를 죽인 뒤 2~22초 사이에 끝났다. 허용이 있으면 2초 안).
 * 알림의 수명(setTimeoutAfter)으로 시스템에 맡기는 길은 안드로이드 15 이하에서 쓰지 않는다. 수명이 적힌 알림을 수명 없는 알림으로
 * 바꿔도 옛 수명이 남아, 뒤따르는 '다음 세트 차례' 한 줄까지 지워졌다(12/25 에뮬레이터, 안드로이드 15).
 *
 * 상태 표시줄 · 잠금 화면(12/28 대표: "백그라운드 상단 바알림창 여전히 스톱워치가 아니야"): 알림창을 내리지 않아도 시간이 보이는 자리는
 * 안드로이드 16 의 '실시간 알림'(Live Updates)뿐이다. 앱이 data 에 statusTime 을 넣었고 폰이 이 알림을 올려 줄 수 있다고 답할 때만
 * 부탁한다(finish). 그 밖의 폰에서는 올리는 알림이 예전과 똑같다. 포그라운드 서비스는 필요 없다.
 * 실제로 올릴지는 폰이 정한다: 사람이 설정에서 끌 수 있고, 삼성은 올려 줄 앱을 따로 고른다. 안 올려 줘도 알림창의 한 줄은 남는다.
 * 다만 부탁한 폰에서는 그 줄이 '계속 떠 있는 알림'이 된다: '모두 지우기'에 안 지워지고 잠금 화면에서 밀어 지울 수 없으며, 한 시간 뒤 시스템이 거둔다.
 *
 * 일부러 안드로이드 기본 클래스만 쓴다(Expo · 코틀린 없음). 이 파일만 따로 묶어 에뮬레이터에서 시험한다(안드로이드 15 로 묶으니
 * 16 에서 생긴 이름은 글자나 이름 찾기로 부른다).
 */
public final class RestCountdown {
  private RestCountdown() {}

  /** expo-notifications 가 notify 할 때 쓰는 번호(ExpoPresentationDelegate.ANDROID_NOTIFICATION_ID) */
  static final int NOTIFY_ID = 0;
  /** expo-notifications 가 알림 data(JSON)를 남기는 extras 열쇠(ExpoNotificationBuilder.EXTRAS_BODY_KEY) */
  static final String EXTRA_DATA = "body";
  /** 앱이 data 에 넣는 끝나는 시각(epoch ms). src/services/reminders.ts 의 showWorkoutNotice */
  static final String DATA_ENDS = "restEndsAt";
  /** 앱이 data 에 넣는 세트 시작 시각(epoch ms, 12/28). 이 한 줄에는 0:00 부터 올라가는 시간을 얹는다 */
  static final String DATA_SINCE = "setSince";
  /** 앱이 data 에 넣는 표시(12/28). 1 이면 이 시간을 상태 표시줄 · 잠금 화면에도 띄워 달라고 부탁한다. 없으면 예전 그대로 */
  static final String DATA_STATUS = "statusTime";
  /**
   * 앱이 data 에 넣는, 휴식이 끝난 뒤의 제목(12/28, 예: '3세트 차례'). 있으면 끝나는 순간 한 줄을 지우지 않고 이 제목과 올라가는 시간으로 바꾼다.
   * 없으면(옛 앱 코드) 예전처럼 지운다
   */
  static final String DATA_NEXT = "nextTitle";
  /** 그때 뺄 버튼의 글자('휴식 끝내기'). 끝난 휴식을 끝내는 버튼은 말이 안 된다 */
  static final String DATA_DROP = "nextDrop";
  static final String ACTION_END = "expo.modules.restcountdown.END";
  static final String X_TAG = "tag";
  static final String X_ENDS = "endsAt";
  /** 0:00 을 한 번 보여 주고 바꾼다(또는 지운다) */
  private static final long END_PAD_MS = 700;
  /** '실시간 알림'을 부탁할 수 있는 첫 안드로이드(16). 같은 16 이라도 첫 판은 못 하니 실제로는 폰에 물어보고 정한다(promotable) */
  private static final int LIVE_SDK = 36;
  /** '실시간 알림'으로 올려 달라는 부탁(Notification.EXTRA_REQUEST_PROMOTED_ONGOING 의 값) */
  private static final String X_PROMOTE = "android.requestPromotedOngoing";
  /** 올라가는 시간은 이만큼까지만. 앱을 꺼 버린 뒤에도 계속 흐르지 않게 거둔다(상태 표시줄에 올린 것 · 휴식이 끝나 '세트 차례'로 바뀐 것) */
  private static final long SET_KEEP_MS = 60L * 60L * 1000L;
  /** 거두는 알람은 이만큼 늦어도 된다. 이 정도면 정확한 알람 허용이 없어도 걸 수 있다(안드로이드 12+ 가 받아 주는 가장 짧은 폭) */
  private static final long KEEP_SLACK_MS = 10L * 60L * 1000L;
  /**
   * expo-notifications 는 JS 에 물어본 뒤에 알림을 올리고(handleNotification), 떠 있는 알림 목록은 notify 보다 조금 늦게 바뀐다.
   * 그래서 한 번만 보지 않고 이 간격으로 여러 번 본다. 이미 얹었으면 아무것도 하지 않는다.
   */
  private static final long[] LOOKS_MS = {0, 150, 400, 800, 1400, 2200, 3200, 4500, 6000};

  private static final Handler MAIN = new Handler(Looper.getMainLooper());
  private static final Object TOKEN = new Object();
  private static int gen = 0;
  /** 이 프로세스에서 지금 세고 있는 휴식이 끝나는 시각. 그만뒀거나 세트 하는 중이면 0 */
  private static long current = 0L;

  /** tag 알림 가운데 끝나는 시각이 endsAt 인 것에 카운트다운을 얹는다. 다시 부르면 앞의 것은 버린다([+30초]) */
  public static synchronized void start(Context context, final String tag, final long endsAt) {
    final Context ctx = context.getApplicationContext();
    final int g = ++gen;
    current = endsAt;
    MAIN.removeCallbacksAndMessages(TOKEN);
    cancelAlarm(ctx);
    // 앱이 알림을 올리는 사이에 끝났을 수 있다. 그래도 아래에서 한 번은 바꾸거나 지운다
    final long left = Math.max(0L, endsAt - System.currentTimeMillis());
    final long base = SystemClock.uptimeMillis();
    for (final long d : LOOKS_MS) {
      if (d > left) break;
      MAIN.postAtTime(new Runnable() {
        @Override public void run() {
          synchronized (RestCountdown.class) {
            if (g == gen) apply(ctx, tag, endsAt);
          }
        }
      }, TOKEN, base + d);
    }
    // 끝나는 순간과, 알림이 늦게 올라온 경우를 위해 조금 뒤에 한 번 더
    for (final long d : new long[] {left + END_PAD_MS, left + END_PAD_MS + 3000}) {
      MAIN.postAtTime(new Runnable() {
        @Override public void run() {
          synchronized (RestCountdown.class) {
            if (g == gen) end(ctx, tag, endsAt);
          }
        }
      }, TOKEN, base + d);
    }
    setAlarm(ctx, tag, endsAt);
  }

  /**
   * 세트를 하는 중(12/28 대표: "세트 들어가도 만약에 백그라운드 나가면 상단바에 띄워줘"). 시작한 때부터 흐른 시간이 올라간다.
   * 끝나는 시각이 없어 지우는 일도 알람도 없다. 앱이 한 줄을 새로 올리거나 지울 때 같이 사라진다.
   */
  public static synchronized void startUp(Context context, final String tag, final long since) {
    final Context ctx = context.getApplicationContext();
    final int g = ++gen;
    current = 0L;
    MAIN.removeCallbacksAndMessages(TOKEN);
    cancelAlarm(ctx);
    if (since <= 0) return;
    final long base = SystemClock.uptimeMillis();
    for (final long d : LOOKS_MS) {
      MAIN.postAtTime(new Runnable() {
        @Override public void run() {
          synchronized (RestCountdown.class) {
            if (g == gen) applyUp(ctx, tag, since);
          }
        }
      }, TOKEN, base + d);
    }
  }

  /** 카운트다운을 그만둔다(다음 세트 차례로 바뀌었다 · 알림을 지웠다). 떠 있는 알림은 건드리지 않는다. 곧 앱이 새로 올리거나 지운다 */
  public static synchronized void stop(Context context) {
    gen++;
    current = 0L;
    MAIN.removeCallbacksAndMessages(TOKEN);
    cancelAlarm(context.getApplicationContext());
  }

  /**
   * 예비 알람이 왔다(휴식이 끝났다 · '세트 차례'를 거둘 때다). 늦게 온 알람이 그 사이 앱이 지운 한 줄을 되살리거나 새 휴식의 알람을 덮지 않게,
   * 이 프로세스에서 앱이 그 뒤에 한 일이 있으면(돌아와서 지움 · 새 휴식 · 세트 시작) 아무것도 하지 않는다.
   * 알람 때문에 막 깨어난 프로세스(gen 0)는 아는 것이 없으니 알림에 적힌 끝나는 시각만 보고 한다.
   */
  static synchronized void onAlarm(Context context, String tag, long endsAt) {
    if (gen != 0 && current != endsAt) return;
    end(context.getApplicationContext(), tag, endsAt);
  }

  private static StatusBarNotification find(NotificationManager nm, String tag) {
    StatusBarNotification[] all;
    try {
      all = nm.getActiveNotifications();
    } catch (RuntimeException e) {
      return null;
    }
    if (all == null) return null;
    for (StatusBarNotification s : all) {
      if (s.getId() == NOTIFY_ID && tag.equals(s.getTag())) return s;
    }
    return null;
  }

  /** 이 알림에 적힌 끝나는 시각. 없으면(다음 세트 차례 · 다른 알림) 0 */
  private static long endsOf(Notification n) {
    return dataLong(n, DATA_ENDS);
  }

  private static long dataLong(Notification n, String key) {
    return data(n).optLong(key, 0L);
  }

  /** 앱이 알림에 같이 넣은 data. 없거나 깨졌으면 빈 것 */
  private static JSONObject data(Notification n) {
    try {
      Bundle x = n.extras;
      String raw = x == null ? null : x.getString(EXTRA_DATA);
      return raw == null || raw.length() == 0 ? new JSONObject() : new JSONObject(raw);
    } catch (Exception e) {
      return new JSONObject();
    }
  }

  /** 떠 있는 '휴식 중' 한 줄(끝나는 시각이 같은 것)에 카운트다운을 얹는다. 얹었으면 true */
  static boolean apply(Context ctx, String tag, long endsAt) {
    try {
      NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return false;
      StatusBarNotification s = find(nm, tag);
      if (s == null) return false;
      Notification n = s.getNotification();
      if (endsOf(n) != endsAt) return false; // 앞의 알림이다. 새 알림이 올라오면 다음 들여다보기가 얹는다
      if (n.when == endsAt && n.extras != null && n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false)) return false; // 이미 얹었다
      long left = endsAt - System.currentTimeMillis();
      if (left < 1000) return false;
      Notification.Builder b = Notification.Builder.recoverBuilder(ctx, n);
      b.setWhen(endsAt);
      b.setShowWhen(true);
      b.setUsesChronometer(true);
      b.setChronometerCountDown(true);
      // 같은 자리에 다시 올려도 소리 · 진동 · 배너가 다시 나오지 않게
      b.setOnlyAlertOnce(true);
      // 수명은 끝나고 한 시간 뒤. 끝나는 순간에 맞추면 예비 알람이 늦을 때 바꿀 한 줄이 먼저 사라진다
      nm.notify(tag, NOTIFY_ID, finish(b, left + SET_KEEP_MS));
      return true;
    } catch (RuntimeException e) {
      return false; // 못 얹어도 원래 알림은 그대로 떠 있다
    }
  }

  /** 떠 있는 '세트 하는 중' 한 줄(시작 시각이 같은 것)에 올라가는 시간을 얹는다. 얹었으면 true */
  static boolean applyUp(Context ctx, String tag, long since) {
    try {
      NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return false;
      StatusBarNotification s = find(nm, tag);
      if (s == null) return false;
      Notification n = s.getNotification();
      if (dataLong(n, DATA_SINCE) != since) return false;
      if (n.when == since && n.extras != null && n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false)) return false;
      Notification.Builder b = Notification.Builder.recoverBuilder(ctx, n);
      b.setWhen(since);
      b.setShowWhen(true);
      b.setUsesChronometer(true);
      b.setChronometerCountDown(false);
      b.setOnlyAlertOnce(true);
      nm.notify(tag, NOTIFY_ID, finish(b, since + SET_KEEP_MS - System.currentTimeMillis()));
      return true;
    } catch (RuntimeException e) {
      return false;
    }
  }

  /**
   * 시간을 얹은 알림을 올릴 모양으로 마무리한다. 앱이 부탁했고 폰이 할 수 있으면 '실시간 알림'으로, 아니면 예전 그대로.
   * 줄어드는 · 올라가는 시간은 시스템이 when 과 카운트다운 표시를 보고 스스로 그린다(글자를 따로 넣으면 그 글자로 멈춰 있게 된다).
   *
   * keepMs: 이만큼 지나면 시스템이 거둔다(휴식이 끝나고 한 시간, 세트를 시작하고 한 시간). 앱이 꺼진 뒤 상태 표시줄에 남지 않게.
   * 여기서만 수명을 쓰는 까닭: 이 부탁을 받는 폰(AOSP android-16.0.0_r3 부터)은 알림을 바꿔 올릴 때 앞의 수명도 같이 바꾼다
   * (TimeToLiveHelper 소스에서 읽었다. 실기기에서는 아직 못 봤다). 같은 소스에서, 앱이 같은 순간에 지우면 남의 알림이 대신 거둬질 수
   * 있었다. 그래서 수명은 부품이 바꾸거나 지우는 때와 겹치지 않게 잡는다.
   */
  private static Notification finish(Notification.Builder b, long keepMs) {
    Notification out = b.build();
    if (Build.VERSION.SDK_INT < LIVE_SDK || keepMs <= 0L || dataLong(out, DATA_STATUS) != 1L) return out;
    // 먼저 베낀 것으로 물어본다. 안 된다는 폰에서는 원래 모양 그대로 올린다
    Notification ask = out.clone();
    ask.flags |= Notification.FLAG_ONGOING_EVENT;
    ask.extras.putBoolean(X_PROMOTE, true);
    if (!promotable(ask)) return out;
    b.setOngoing(true);
    b.getExtras().putBoolean(X_PROMOTE, true);
    b.setTimeoutAfter(keepMs);
    return b.build();
  }

  /** 폰에 묻는다: 이 알림이 '실시간 알림'으로 올려 줄 수 있는 모양인가. 16 에서 생긴 물음이라 이름으로 부른다 */
  private static boolean promotable(Notification n) {
    try {
      return Boolean.TRUE.equals(Notification.class.getMethod("hasPromotableCharacteristics").invoke(n));
    } catch (Exception e) {
      return false;
    }
  }

  /**
   * 끝나는 시각이 지났다. 그 휴식의 한 줄이 아직 떠 있으면(다른 알림은 건드리지 않는다)
   *  · 앱이 끝난 뒤의 제목을 같이 보냈으면 '세트 차례 + 올라가는 시간'으로 바꾼다(toTurn). 한 시간이 지나면 지운다
   *  · 안 보냈으면(옛 앱 코드) 또는 못 바꾸면 지운다
   */
  static boolean end(Context ctx, String tag, long endsAt) {
    try {
      long now = System.currentTimeMillis();
      if (now < endsAt) return false;
      NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return false;
      StatusBarNotification s = find(nm, tag);
      if (s == null || endsOf(s.getNotification()) != endsAt) return false;
      Notification n = s.getNotification();
      long keep = endsAt + SET_KEEP_MS - now;
      if (keep > 0L && data(n).optString(DATA_NEXT).length() > 0) {
        if (n.when == endsAt && n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false)
          && !n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN, false)) return false; // 이미 바꿨다
        if (toTurn(ctx, nm, tag, n, endsAt, keep)) return true;
      }
      nm.cancel(tag, NOTIFY_ID);
      return true;
    } catch (RuntimeException e) {
      return false;
    }
  }

  /**
   * '휴식 중' 한 줄을 같은 자리에서 '3세트 차례'로 바꾼다. 시간은 휴식이 끝난 때부터 올라간다.
   * 쉬는 동안 폰을 잠그고 '휴식 끝' 알림에 바로 세트를 시작하면, 앱은 얼려져 있어 새 한 줄을 못 올린다. 그동안에도 시간이 보이게(12/28 대표:
   * "세트 들어가도 만약에 백그라운드 나가면 상단바에 띄워줘"). 앱이 돌아오면 앱이 지운다.
   */
  private static boolean toTurn(Context ctx, NotificationManager nm, String tag, Notification n, long endsAt, long keepMs) {
    try {
      JSONObject d = data(n);
      String drop = d.optString(DATA_DROP);
      List<Notification.Action> left = new ArrayList<>();
      if (n.actions != null) {
        for (Notification.Action a : n.actions) if (a.title == null || !drop.contentEquals(a.title)) left.add(a);
      }
      Notification.Builder b = Notification.Builder.recoverBuilder(ctx, n);
      b.setContentTitle(d.optString(DATA_NEXT));
      b.setActions(left.toArray(new Notification.Action[0]));
      b.setWhen(endsAt);
      b.setShowWhen(true);
      b.setUsesChronometer(true);
      b.setChronometerCountDown(false);
      b.setOnlyAlertOnce(true);
      Notification turn = finish(b, keepMs);
      nm.notify(tag, NOTIFY_ID, turn);
      // 실시간 알림으로 부탁한 것은 시스템이 거둔다(finish 의 수명). 그 밖에는 알람으로
      if (!turn.extras.getBoolean(X_PROMOTE, false)) setKeepAlarm(ctx, tag, endsAt);
      return true;
    } catch (RuntimeException e) {
      return false;
    }
  }

  private static PendingIntent alarmIntent(Context ctx, String tag, long endsAt) {
    Intent i = new Intent(ctx, RestCountdownReceiver.class).setAction(ACTION_END);
    if (tag != null) {
      i.putExtra(X_TAG, tag);
      i.putExtra(X_ENDS, endsAt);
    }
    return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  private static void setAlarm(Context ctx, String tag, long endsAt) {
    try {
      AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (am == null) return;
      PendingIntent pi = alarmIntent(ctx, tag, endsAt);
      long at = endsAt + END_PAD_MS;
      // 안드로이드 12+ 는 '알람 및 리마인더' 허용이 있을 때만 정한 시각에 울릴 수 있다. 없으면 조금 늦을 수 있는 쪽으로(권한을 여기서 묻지 않는다)
      boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
      if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
      else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    } catch (RuntimeException e) {
      // 예비 길일 뿐이다. 같은 프로세스의 Handler 가 먼저 한다
    }
  }

  /** '세트 차례'로 바꾼 한 줄을 한 시간 뒤에 거둘 알람(end 가 지운다). 급하지 않아 폰을 깨우지 않는다. 앞의 예비 알람을 대신한다 */
  private static void setKeepAlarm(Context ctx, String tag, long endsAt) {
    try {
      AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (am != null) am.setWindow(AlarmManager.RTC, endsAt + SET_KEEP_MS, KEEP_SLACK_MS, alarmIntent(ctx, tag, endsAt));
    } catch (RuntimeException e) {
      // 못 걸면 앱을 다시 켤 때 앱이 지운다
    }
  }

  private static void cancelAlarm(Context ctx) {
    try {
      AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (am != null) am.cancel(alarmIntent(ctx, null, 0L));
    } catch (RuntimeException e) {
      // 무시
    }
  }
}
