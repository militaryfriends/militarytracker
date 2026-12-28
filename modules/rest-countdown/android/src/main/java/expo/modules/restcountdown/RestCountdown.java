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
 * 끝나는 순간: 카운트다운은 0 아래(-0:05)로 계속 내려간다. 그래서 끝나면 이 한 줄을 지운다. 그 뒤는 같은 시각에 울리는
 * '휴식 끝' 알림([세트 완료] [+30초])이 이어받는다. 지우는 것은 같은 프로세스의 Handler 가 하고, 프로세스가 얼려졌거나
 * 죽었을 때를 위해 AlarmManager 에 예비 알람을 건다. '알람 및 리마인더' 허용이 없으면 예비 알람이 늦을 수 있고,
 * 그동안은 0 아래 숫자가 보인다(12/25 에뮬레이터: 프로세스를 죽인 뒤 2~22초 사이에 지워졌다. 허용이 있으면 2초 안).
 * 알림의 수명(setTimeoutAfter)으로 시스템에 맡기는 길은 쓰지 않는다. 수명이 적힌 알림을 수명 없는 알림으로 바꿔도
 * 옛 수명이 남아, 뒤따르는 '다음 세트 차례' 한 줄까지 지워졌다(12/25 에뮬레이터, 안드로이드 15).
 *
 * 일부러 안드로이드 기본 클래스만 쓴다(Expo · 코틀린 없음). 이 파일만 따로 묶어 에뮬레이터에서 시험한다.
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
  static final String ACTION_END = "expo.modules.restcountdown.END";
  static final String X_TAG = "tag";
  static final String X_ENDS = "endsAt";
  /** 0:00 을 한 번 보여 주고 지운다 */
  private static final long END_PAD_MS = 700;
  /**
   * expo-notifications 는 JS 에 물어본 뒤에 알림을 올리고(handleNotification), 떠 있는 알림 목록은 notify 보다 조금 늦게 바뀐다.
   * 그래서 한 번만 보지 않고 이 간격으로 여러 번 본다. 이미 얹었으면 아무것도 하지 않는다.
   */
  private static final long[] LOOKS_MS = {0, 150, 400, 800, 1400, 2200, 3200, 4500, 6000};

  private static final Handler MAIN = new Handler(Looper.getMainLooper());
  private static final Object TOKEN = new Object();
  private static int gen = 0;

  /** tag 알림 가운데 끝나는 시각이 endsAt 인 것에 카운트다운을 얹는다. 다시 부르면 앞의 것은 버린다([+30초]) */
  public static synchronized void start(Context context, final String tag, final long endsAt) {
    final Context ctx = context.getApplicationContext();
    final int g = ++gen;
    MAIN.removeCallbacksAndMessages(TOKEN);
    cancelAlarm(ctx);
    final long left = endsAt - System.currentTimeMillis();
    if (left <= 0) return;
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
    MAIN.removeCallbacksAndMessages(TOKEN);
    cancelAlarm(context.getApplicationContext());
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
    try {
      Bundle x = n.extras;
      String raw = x == null ? null : x.getString(EXTRA_DATA);
      if (raw == null || raw.length() == 0) return 0L;
      return new JSONObject(raw).optLong(key, 0L);
    } catch (Exception e) {
      return 0L;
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
      nm.notify(tag, NOTIFY_ID, b.build());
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
      nm.notify(tag, NOTIFY_ID, b.build());
      return true;
    } catch (RuntimeException e) {
      return false;
    }
  }

  /** 끝나는 시각이 지났다. 그 휴식의 한 줄이 아직 떠 있으면 지운다(다른 알림은 건드리지 않는다) */
  static boolean end(Context ctx, String tag, long endsAt) {
    try {
      if (System.currentTimeMillis() < endsAt) return false;
      NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if (nm == null) return false;
      StatusBarNotification s = find(nm, tag);
      if (s == null || endsOf(s.getNotification()) != endsAt) return false;
      nm.cancel(tag, NOTIFY_ID);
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

  private static void cancelAlarm(Context ctx) {
    try {
      AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (am != null) am.cancel(alarmIntent(ctx, null, 0L));
    } catch (RuntimeException e) {
      // 무시
    }
  }
}
