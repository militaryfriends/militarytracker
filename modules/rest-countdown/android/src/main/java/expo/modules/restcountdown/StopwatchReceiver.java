package expo.modules.restcountdown;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 스톱워치 알림의 버튼과 알람을 받는다. 하는 일은 전부 Stopwatch.on */
public final class StopwatchReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null || intent.getAction() == null || !intent.getAction().startsWith(Stopwatch.ACTION)) return;
    Stopwatch.on(context, intent.getStringExtra(Stopwatch.X_DO), intent.getLongExtra(Stopwatch.X_AT, 0L));
  }
}
