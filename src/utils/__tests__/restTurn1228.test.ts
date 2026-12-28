/** 휴식이 끝나는 순간 '휴식 중' 한 줄을 지우지 않고 '3세트 차례 + 올라가는 시간'으로(12/28) — 앱이 얼려져 있어도 부품이 바꾸는지, 옛 앱 코드 · 옛 부품과 섞여도 예전 그대로인지 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = (rel: string): string => readFileSync(rel, 'utf8');
const JAVA = 'modules/rest-countdown/android/src/main/java/expo/modules/restcountdown';
const java = read(`${JAVA}/RestCountdown.java`);
const receiver = read(`${JAVA}/RestCountdownReceiver.java`);
const service = read('src/services/restCountdown.ts');
const reminders = read('src/services/reminders.ts');
const code = java.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const cut = (from: string, to: string): string => {
  const a = code.indexOf(from), b = code.indexOf(to);
  assert.ok(a > 0 && b > a, `${from} … ${to}`);
  return code.slice(a, b);
};
const end = cut('static boolean end(', 'private static boolean toTurn(');
const turn = cut('private static boolean toTurn(', 'private static PendingIntent alarmIntent(');
const show = reminders.slice(reminders.indexOf('export async function showWorkoutNotice('), reminders.indexOf('export async function clearWorkoutNotice('));

test('앱과 부품이 같은 이름을 쓴다', () => {
  assert.match(java, /static final String DATA_NEXT = "nextTitle";/);
  assert.match(java, /static final String DATA_DROP = "nextDrop";/);
  assert.match(service, /export const REST_NEXT_KEY = 'nextTitle';/);
  assert.match(service, /export const REST_DROP_KEY = 'nextDrop';/);
});

test('앱: 부품이 있는 빌드의 쉬는 중 한 줄에만, 끝난 뒤의 제목을 같이 보낸다', () => {
  // 부르는 쪽이 세트 번호를 모르면 '다음 세트 차례'. 다음에 할 것이 없으면(null) 두 값을 아예 안 보낸다 —
  // 값에 null 을 넣으면 안드로이드가 "null" 이라는 글자로 읽는다
  assert.match(show, /\s+nextTitle\?: string \| null;\n\}\): Promise<void> \{/);
  assert.match(show, /\.\.\.\(count && o\.nextTitle !== null \? \{ \[REST_NEXT_KEY\]: keepWords\(o\.nextTitle \|\| tr\('다음 세트 차례'\)\), \[REST_DROP_KEY\]: skipLabel\(\) \} : \{\}\),/);
  assert.match(show, /const count = o\.kind === 'rest' && !!o\.endsAt && restCountdownOn\(\);/);
  // 뺄 버튼은 글자로 찾는다 — 버튼을 만드는 자리와 같은 함수에서 나온 글자여야 한다
  assert.match(reminders, /const skipLabel = \(\) => tr\('휴식 끝내기'\);/);
  assert.match(reminders, /identifier: ACT_SKIP, buttonTitle: skipLabel\(\),/);
  assert.equal(reminders.split("tr('휴식 끝내기')").length - 1, 1);
  // 부품이 없는 빌드는 예전 길 그대로(끝나는 시각에 바꿔 끼울 알림을 폰에 맡긴다)
  assert.match(reminders, /title: keepWords\(tr\('운동 중 · 다음 세트 차례'\)\),/);
  assert.match(show, /if \(o\.kind === 'rest' && o\.endsAt && !count && Platform\.OS === 'android' && seq === liveSeq\) \{/);
});

test('부품: 바꾸러 가는 길 셋 — 앱이 살아 있을 때 두 번, 얼려졌거나 꺼졌을 때는 알람', () => {
  const start = cut('public static synchronized void start(', 'public static synchronized void startUp(');
  // 알림을 올리는 사이에 끝난 휴식도 한 번은 바꾸거나 지운다(음수로 두면 곧바로 불려 알림이 올라오기 전에 끝난다)
  assert.match(start, /final long left = Math\.max\(0L, endsAt - System\.currentTimeMillis\(\)\);/);
  assert.match(start, /for \(final long d : new long\[\] \{left \+ END_PAD_MS, left \+ END_PAD_MS \+ 3000\}\) \{[\s\S]*if \(g == gen\) end\(ctx, tag, endsAt\);[\s\S]*\}, TOKEN, base \+ d\);/);
  assert.match(start, /\n    setAlarm\(ctx, tag, endsAt\);\n  \}/);
  assert.match(receiver, /if \(tag == null \|\| endsAt <= 0L\) return;\n    RestCountdown\.onAlarm\(context, tag, endsAt\);\n/);
  assert.match(cut('static synchronized void onAlarm(', 'private static StatusBarNotification find('), /\n    end\(context\.getApplicationContext\(\), tag, endsAt\);/);
});

test('부품: 늦게 온 알람은 앱이 지운 한 줄을 되살리거나 새 휴식을 건드리지 않는다', () => {
  const on = cut('static synchronized void onAlarm(', 'private static StatusBarNotification find(');
  assert.ok(on.indexOf('if (gen != 0 && current != endsAt) return;') > 0 && on.indexOf('if (gen != 0') < on.indexOf('end('));
  // 앱이 하는 일마다 지금 세는 휴식을 적는다: 새 휴식 = 그 시각, 세트 시작 · 그만두기 = 0
  assert.match(cut('public static synchronized void start(', 'public static synchronized void startUp('), /final int g = \+\+gen;\n    current = endsAt;/);
  assert.match(cut('public static synchronized void startUp(', 'public static synchronized void stop('), /final int g = \+\+gen;\n    current = 0L;/);
  assert.match(cut('public static synchronized void stop(', 'static synchronized void onAlarm('), /gen\+\+;\n    current = 0L;/);
  // 앱으로 돌아올 때는 먼저 그만두고(같은 잠금) 그다음에 지운다
  const clear = reminders.slice(reminders.indexOf('export async function clearWorkoutNotice('), reminders.indexOf('export async function clearStaleWorkoutNotices('));
  assert.ok(clear.indexOf('stopRestCountdown();') > 0 && clear.indexOf('stopRestCountdown();') < clear.indexOf('dismissNotificationAsync(LIVE_ID)'));
});

test('부품: 같은 자리에서 제목과 시간만 바꾸고, 끝난 휴식을 끝내는 버튼을 뺀다', () => {
  assert.match(turn, /Notification\.Builder\.recoverBuilder\(ctx, n\)/);
  assert.match(turn, /b\.setContentTitle\(d\.optString\(DATA_NEXT\)\);/);
  assert.match(turn, /if \(a\.title == null \|\| !drop\.contentEquals\(a\.title\)\) left\.add\(a\);/);
  assert.match(turn, /b\.setActions\(left\.toArray\(new Notification\.Action\[0\]\)\);/);
  // 휴식이 끝난 때부터 올라간다(늦게 바꿔도 시간은 맞다)
  assert.match(turn, /b\.setWhen\(endsAt\);/);
  assert.match(turn, /b\.setUsesChronometer\(true\);/);
  assert.match(turn, /b\.setChronometerCountDown\(false\);/);
  // 소리 · 진동은 같은 시각의 '휴식 끝' 알림이 낸다
  assert.match(turn, /b\.setOnlyAlertOnce\(true\);/);
  assert.match(turn, /Notification turn = finish\(b, keepMs\);\s+nm\.notify\(tag, NOTIFY_ID, turn\);/);
});

test('부품: 제목이 안 왔거나(옛 앱 코드) 못 바꾸면 예전처럼 지운다. 이미 바꾼 것은 건드리지 않는다', () => {
  const gate = end.indexOf('if (keep > 0L && data(n).optString(DATA_NEXT).length() > 0) {');
  const done = end.indexOf('&& !n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN, false)) return false;');
  const go = end.indexOf('if (toTurn(ctx, nm, tag, n, endsAt, keep)) return true;');
  const drop = end.indexOf('nm.cancel(tag, NOTIFY_ID);');
  assert.ok(gate > 0 && done > gate && go > done && drop > go);
  // 다른 휴식의 알림 · 아직 안 끝난 휴식은 건드리지 않는다
  assert.ok(end.indexOf('if (now < endsAt) return false;') < gate);
  assert.ok(end.indexOf('endsOf(s.getNotification()) != endsAt) return false;') < gate);
});

test('부품: 앱이 꺼진 채여도 한 시간 뒤에는 거둔다', () => {
  assert.match(end, /long keep = endsAt \+ SET_KEEP_MS - now;/);
  // 실시간 알림으로 올린 것은 시스템이 거두니(수명) 알람을 걸지 않는다. 둘이 같은 순간에 지우지 않게
  assert.match(turn, /if \(!turn\.extras\.getBoolean\(X_PROMOTE, false\)\) setKeepAlarm\(ctx, tag, endsAt\);/);
  const keep = cut('private static void setKeepAlarm(', 'private static void cancelAlarm(');
  // 폰을 깨우지 않고, 정확한 알람 허용이 필요 없는 길로. 같은 알람을 대신하므로 그만둘 때 같이 거둬진다
  assert.match(keep, /am\.setWindow\(AlarmManager\.RTC, endsAt \+ SET_KEEP_MS, KEEP_SLACK_MS, alarmIntent\(ctx, tag, endsAt\)\);/);
  assert.match(java, /private static final long KEEP_SLACK_MS = 10L \* 60L \* 1000L;/);
  assert.equal(code.split('cancelAlarm(ctx);').length - 1 + code.split('cancelAlarm(context.getApplicationContext());').length - 1, 3); // start · startUp · stop
});

test('앱으로 돌아오면 바뀐 한 줄도 지워진다 — 세는 것과 알람을 거두고, 같은 이름의 알림을 지운다', () => {
  const clear = reminders.slice(reminders.indexOf('export async function clearWorkoutNotice('), reminders.indexOf('export async function clearStaleWorkoutNotices('));
  assert.match(clear, /stopRestCountdown\(\);/);
  assert.match(clear, /dismissNotificationAsync\(LIVE_ID\)/);
});

test('네 언어: 끝난 뒤의 제목 세 가지', () => {
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${lang}/ui.json`)) as Record<string, string>;
    assert.ok(d['다음 세트 차례'], lang);
    assert.ok(d['다음 종목 차례'], lang); // 종목의 마지막 세트 뒤
    assert.match(d['{v}세트 차례'], /\{v\}/, lang);
  }
});
