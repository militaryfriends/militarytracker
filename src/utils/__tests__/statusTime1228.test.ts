/** 휴식 · 세트 시간을 상태 표시줄 · 잠금 화면에도(12/28) — 안드로이드 16 의 '실시간 알림'을 되는 폰에서만 부탁하고, 그 밖의 폰 · 옛 빌드에서는 예전과 똑같은지 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = (rel: string): string => readFileSync(rel, 'utf8');
const JAVA = 'modules/rest-countdown/android/src/main/java/expo/modules/restcountdown';
const app = JSON.parse(read('app.json')).expo;
const java = read(`${JAVA}/RestCountdown.java`);
const service = read('src/services/restCountdown.ts');
const reminders = read('src/services/reminders.ts');
/** 설명 글을 뺀 코드만(하지 않기로 한 것의 이름이 설명에 나올 수 있다) */
const code = java.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const finish = code.slice(code.indexOf('private static Notification finish('), code.indexOf('private static boolean promotable('));

test('빌드 설정: 권한과 표시가 같이 있다', () => {
  // 권한은 app.json 의 android.permissions 한 자리에서 — expo 가 매니페스트에 적는다(따로 플러그인을 두지 않는다)
  const perms: string[] = app.android.permissions;
  assert.equal(perms.filter((p) => p === 'android.permission.POST_PROMOTED_NOTIFICATIONS').length, 1);
  assert.equal(app.extra.nativeParts.statusTime, true);
  assert.match(read('src/utils/nativeBuild.ts'), /\| 'statusTime'/);
});

test('부품: 앱이 data 에 넣는 이름과 부품이 읽는 이름이 같다', () => {
  assert.match(java, /static final String DATA_STATUS = "statusTime";/);
  assert.match(service, /export const STATUS_TIME_KEY = 'statusTime';/);
  assert.match(finish, /dataLong\(out, DATA_STATUS\) != 1L/);
  assert.match(reminders, /\[STATUS_TIME_KEY\]: '1'/);
});

test('부품: 안드로이드 15 이하 · 부탁이 없는 알림 · 안 된다는 폰에서는 원래 모양 그대로 올린다', () => {
  assert.match(java, /private static final int LIVE_SDK = 36;/);
  const gate = finish.indexOf('if (Build.VERSION.SDK_INT < LIVE_SDK || keepMs <= 0L || dataLong(out, DATA_STATUS) != 1L) return out;');
  const ask = finish.indexOf('if (!promotable(ask)) return out;');
  assert.ok(gate > 0 && ask > gate);
  // 알림을 바꾸는 일은 모두 두 문 뒤에. 묻는 데 쓰는 것은 베낀 것이다
  assert.match(finish, /Notification ask = out\.clone\(\);/);
  for (const x of ['b.setOngoing(true);', 'b.getExtras().putBoolean(X_PROMOTE, true);', 'b.setTimeoutAfter(keepMs);']) {
    assert.ok(finish.indexOf(x) > ask, x);
    assert.equal(code.split(x).length - 1, 1, x);
  }
  // 묻기 전에 베낀 것에도 같은 표시를 넣는다(빠지면 폰은 늘 안 된다고 답한다). 글자는 안드로이드 16 의 EXTRA_REQUEST_PROMOTED_ONGOING 값
  assert.match(java, /private static final String X_PROMOTE = "android\.requestPromotedOngoing";/);
  for (const x of ['ask.flags |= Notification.FLAG_ONGOING_EVENT;', 'ask.extras.putBoolean(X_PROMOTE, true);']) {
    assert.ok(finish.indexOf(x) > gate && finish.indexOf(x) < ask, x);
  }
  // 같은 16 이라도 되는 판과 안 되는 판이 있어 번호로 가르지 않고 폰에 묻는다
  assert.match(code, /getMethod\("hasPromotableCharacteristics"\)\.invoke\(n\)/);
});

test('부품: 상태 표시줄에 올린 시간은 한 시간까지만', () => {
  assert.match(java, /private static final long SET_KEEP_MS = 60L \* 60L \* 1000L;/);
  // 휴식: 끝나고 한 시간(끝나는 순간에 맞추지 않는다 — 예비 알람이 늦으면 바꿀 한 줄이 먼저 사라진다). 세트: 시작하고 한 시간
  assert.match(code, /nm\.notify\(tag, NOTIFY_ID, finish\(b, left \+ SET_KEEP_MS\)\);/);
  assert.match(code, /nm\.notify\(tag, NOTIFY_ID, finish\(b, since \+ SET_KEEP_MS - System\.currentTimeMillis\(\)\)\);/);
});

test('부품: 실시간 알림에서 막힌 것 · 문서에 없는 길은 쓰지 않는다', () => {
  // 글자를 넣으면 상태 표시줄의 시간이 멈춘 글자가 된다. 색칠 · 직접 그린 화면은 실시간 알림에서 막힌다
  assert.doesNotMatch(code, /setShortCriticalText|shortCriticalText|setColorized|setCustom\w*ContentView/);
  // 삼성의 문서에 없는 표시, 포그라운드 서비스
  assert.doesNotMatch(code, /ongoingActivityNoti|startForeground/);
  // 폰마다 답이 달라 믿을 수 없는 물음(이것으로 막지 않는다)
  assert.doesNotMatch(code, /canPostPromotedNotifications/);
  for (const f of readdirSync(JAVA)) assert.doesNotMatch(read(`${JAVA}/${f}`), /import (com\.samsung|androidx)\./, f);
});

test('부품: 옛 함수 셋이 그대로 있다 — 옛 앱 코드가 새 부품에서 안 깨진다(새 함수는 stopwatch 이름표가 있을 때만 부른다)', () => {
  const kt = read(`${JAVA}/RestCountdownModule.kt`);
  const names = [...kt.matchAll(/AsyncFunction(?:<Unit>)?\("(\w+)"\)/g)].map((m) => m[1]).sort();
  for (const n of ['start', 'startUp', 'stop']) assert.ok(names.includes(n), n);
});

test('앱: 표시가 든 빌드에서, 시간이 있는 한 줄에만 부탁하고, 끄는 스위치가 있다', () => {
  assert.match(service, /export const STATUS_TIME_ON = true;/);
  assert.match(service, /return STATUS_TIME_ON && hasNativePart\('statusTime'\) && restCountdownOn\(\);/);
  assert.match(reminders, /\.\.\.\(\(count \|\| up\) && statusTimeOn\(\) \? \{ \[STATUS_TIME_KEY\]: '1' \} : \{\}\),/);
  assert.equal(reminders.split('STATUS_TIME_KEY').length - 1, 2); // 가져오는 자리와 쓰는 자리 하나
});

test('잠금 화면: 운동 중 알림 통로는 내용을 보여 주게 열려 있고, 실시간 알림이 될 만큼 낮지 않다', () => {
  const at = reminders.indexOf('setNotificationChannelAsync(CH_LIVE');
  assert.ok(at > 0);
  const ch = reminders.slice(at, at + 700);
  assert.match(ch, /lockscreenVisibility: n\.AndroidNotificationVisibility\.PUBLIC/);
  assert.doesNotMatch(ch, /AndroidImportance\.(MIN|NONE)/);
});

test('알림 라이브러리: 부품이 올리는 꼴을 막는 것(직접 그린 화면 · 묶음 요약)이 우리 알림에 없다', () => {
  // 라이브러리를 올릴 때 알림 모양이 바뀌면 여기서 걸리게
  const lib = 'node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/presentation/builders/ExpoNotificationBuilder.kt';
  if (!existsSync(lib)) return;
  const src = read(lib);
  assert.match(src, /BigTextStyle\(\)/);
  assert.doesNotMatch(src, /setCustom(Big|HeadsUp)?ContentView|setColorized/);
});
