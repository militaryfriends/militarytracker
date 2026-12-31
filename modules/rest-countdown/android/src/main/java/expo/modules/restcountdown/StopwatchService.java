package expo.modules.restcountdown;

import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/**
 * 상태 표시줄 아이콘 자리에 시간을 1초마다 그린다(12/28 대표: "상단바에 띄워줘"). 폰이 앱에 글자 자리를 주지 않아, 아이콘을 숫자 그림으로 바꾸는 길이다.
 * 뒤에 있는 앱은 몇 초 뒤 얼려지므로 그동안만 포그라운드 서비스로 산다.
 *  · 종류는 shortService: 따로 허락받을 권한이 없고 약 3분까지. 버튼을 누를 때마다 3분을 새로 받는다(Stopwatch.refresh).
 *  · 시간이 다 되면(onTimeout) 알림은 그대로 두고 아이콘만 보통 것으로 돌린다. 알림창 · 잠금 화면의 숫자는 폰이 세니 계속 움직인다.
 *  · 화면이 꺼져 있으면 그리지 않는다.
 */
public final class StopwatchService extends Service {
  /** 안드로이드 13 이하는 제한이 없다. 혼자 오래 돌지 않게 스스로 멈춘다 */
  private static final long OWN_LIMIT_MS = 10L * 60L * 1000L;
  private final Handler h = new Handler(Looper.getMainLooper());
  private final Runnable tick = new Runnable() { @Override public void run() { draw(); } };
  private final Runnable limit = new Runnable() { @Override public void run() { fold(); } };
  private final BroadcastReceiver screen = new BroadcastReceiver() {
    @Override public void onReceive(Context c, Intent i) { draw(); }
  };
  private boolean over;
  /** 마지막으로 켜 달라고 한 번호. 이것으로 끝내야, 끝내는 사이에 새로 켜 달라고 한 것까지 같이 꺼지지 않는다 */
  private int startId;

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public void onCreate() {
    super.onCreate();
    IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
    f.addAction(Intent.ACTION_SCREEN_OFF);
    registerReceiver(screen, f);
    Stopwatch.attach(this);
  }

  @Override public void onDestroy() {
    over = true;
    h.removeCallbacksAndMessages(null);
    Stopwatch.attach(null);
    try { unregisterReceiver(screen); } catch (RuntimeException e) { /* 이미 뗐다 */ }
    super.onDestroy();
  }

  @Override public int onStartCommand(Intent i, int flags, int id) {
    over = false;
    startId = id;
    Stopwatch.attach(this);
    // 켜 달라고 한 사이에 앱으로 돌아와 지웠어도, 켜진 이상 한 번은 알림을 붙여야 한다(안 그러면 폰이 앱을 끈다). 붙이고 바로 뗀다
    try {
      Notification n = Stopwatch.build(this, Stopwatch.screenOn(this));
      if (Build.VERSION.SDK_INT >= 34) startForeground(Stopwatch.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
      else startForeground(Stopwatch.ID, n);
    } catch (RuntimeException e) {
      fold();
      return START_NOT_STICKY;
    }
    h.removeCallbacks(limit);
    h.postDelayed(limit, OWN_LIMIT_MS);
    draw();
    return START_NOT_STICKY;
  }

  /** 지금 상태로 다시 그리고 다음 초를 건다. 어느 실에서 불러도 된다 */
  void draw() {
    if (Looper.myLooper() != Looper.getMainLooper()) { h.post(tick); return; }
    h.removeCallbacks(tick);
    if (over) return;
    synchronized (Stopwatch.class) {
      if (Stopwatch.state(this) == null) { finish(); return; }
      if (!Stopwatch.timed()) { fold(); return; }
      if ("rest".equals(Stopwatch.state(this).optString("mode")) && Stopwatch.seconds() <= 0L) { Stopwatch.rested(this); return; }
      boolean on = Stopwatch.screenOn(this);
      Stopwatch.post(this, on);
      // 화면이 꺼져 있으면 휴식이 끝나는 순간에만 깬다
      if (on) h.postDelayed(tick, Stopwatch.untilNext());
      else if ("rest".equals(Stopwatch.state(this).optString("mode"))) h.postDelayed(tick, Math.max(0L, Stopwatch.state(this).optLong("endsAt") - System.currentTimeMillis()) + 5L);
    }
  }

  /** 그만 그린다. 알림은 남긴다 */
  private void fold() {
    if (over) return;
    over = true;
    h.removeCallbacksAndMessages(null);
    stopForeground(STOP_FOREGROUND_DETACH);
    synchronized (Stopwatch.class) {
      Stopwatch.attach(null);
      if (Stopwatch.state(this) != null) Stopwatch.post(this, false);
      else ((android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(Stopwatch.ID); // 그 사이 지웠다. 떼어 낸 것이 남지 않게
    }
    stopSelf(startId);
  }

  /** 알림까지 지우고 끝낸다 */
  void finish() {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      h.post(new Runnable() { @Override public void run() { finish(); } });
      return;
    }
    synchronized (Stopwatch.class) {
      if (Stopwatch.state(this) != null) return; // 그 사이 새로 띄웠다
      over = true;
      h.removeCallbacksAndMessages(null);
      stopForeground(STOP_FOREGROUND_REMOVE);
      Stopwatch.attach(null);
      stopSelf(startId);
    }
  }

  /** 안드로이드 14 이상: 3분이 다 됐다. 몇 초 안에 멈추지 않으면 폰이 앱을 끈다 */
  @Override public void onTimeout(int id) { fold(); }
}
