package expo.modules.restcountdown;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 휴식이 끝나는 시각에 울리는 예비 알람. 그 휴식의 한 줄이 아직 떠 있으면 '세트 차례'로 바꾸고, 한 시간 뒤에 다시 울려 거둔다 */
public final class RestCountdownReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null || !RestCountdown.ACTION_END.equals(intent.getAction())) return;
    String tag = intent.getStringExtra(RestCountdown.X_TAG);
    long endsAt = intent.getLongExtra(RestCountdown.X_ENDS, 0L);
    if (tag == null || endsAt <= 0L) return;
    RestCountdown.onAlarm(context, tag, endsAt);
  }
}
