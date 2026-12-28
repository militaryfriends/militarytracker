/** 안드로이드 알림의 '휴식 중' 남은 시간(12/25) — 부품과 앱 코드가 같은 이름 · 같은 자리를 쓰는지, 부품 없는 빌드에서 안 깨지는지 */
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = (rel: string): string => readFileSync(rel, 'utf8');
const MOD = 'modules/rest-countdown';
const JAVA = `${MOD}/android/src/main/java/expo/modules/restcountdown`;
const app = JSON.parse(read('app.json')).expo;
const service = read('src/services/restCountdown.ts');
const reminders = read('src/services/reminders.ts');
const player = read('src/components/SessionPlayer.tsx');

test('부품: 빌드가 저절로 찾는 자리에 있고, 설정에 적은 클래스가 있다', () => {
  // expo 는 ./modules 아래의 expo-module.config.json 을 저절로 찾는다 — app.json 플러그인이 필요 없다
  const cfg = JSON.parse(read(`${MOD}/expo-module.config.json`));
  assert.deepEqual(cfg.platforms, ['android']);
  assert.deepEqual(cfg.android.modules, ['expo.modules.restcountdown.RestCountdownModule']);
  for (const f of ['RestCountdownModule.kt', 'RestCountdown.java', 'RestCountdownReceiver.java']) assert.ok(existsSync(`${JAVA}/${f}`), f);
  assert.ok(existsSync(`${MOD}/android/build.gradle`));
  assert.match(read(`${MOD}/android/build.gradle`), /namespace "expo\.modules\.restcountdown"/);
  // 끝나는 시각의 예비 알람을 받는 곳 — 밖에서 부를 수 없게
  const manifest = read(`${MOD}/android/src/main/AndroidManifest.xml`);
  assert.match(manifest, /android:name="\.RestCountdownReceiver"\s+android:exported="false"/);
  // 권한을 새로 선언하지 않는다(정한 시각 알람은 앱이 이미 가진 허용을 쓰고, 없으면 조금 늦는 쪽으로)
  // 권한은 상태 표시줄 숫자를 이어 그리는 서비스(12/28 stopwatch) 하나뿐 — 회원에게 묻지 않는 권한이다
  assert.deepEqual([...manifest.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1]), ['android.permission.FOREGROUND_SERVICE']);
});

test('부품: 앱이 부르는 이름 · 인자와 같다', () => {
  const kt = read(`${JAVA}/RestCountdownModule.kt`);
  assert.match(kt, /Name\("MtRestCountdown"\)/);
  assert.match(service, /requireOptionalNativeModule<Mod>\('MtRestCountdown'\)/);
  assert.match(kt, /AsyncFunction\("start"\) \{ tag: String, endsAt: Double ->/);
  assert.match(kt, /AsyncFunction<Unit>\("stop"\)/);
  assert.match(service, /start\(tag: string, endsAt: number\): Promise<void>/);
  assert.match(service, /stop\(\): Promise<void>/);
});

test('부품: 알림 라이브러리가 알림을 올리는 자리(tag = 알림 이름, 번호 0)와 같다', () => {
  // 라이브러리가 이 자리를 바꾸면 카운트다운이 조용히 안 얹힌다 — 버전을 올릴 때 여기서 걸리게
  const lib = 'node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/service/delegates/ExpoPresentationDelegate.kt';
  if (existsSync(lib)) {
    const src = read(lib);
    assert.match(src, /ANDROID_NOTIFICATION_ID = 0\b/);
    assert.match(src, /val tag = request\.identifier/);
    assert.match(src, /notificationManager\.notify\(tag, id, androidNotification\)/);
  }
  const java = read(`${JAVA}/RestCountdown.java`);
  assert.match(java, /static final int NOTIFY_ID = 0;/);
  // 휴식 · 세트 하는 중 · 휴식이 끝난 뒤, 셋 다 같은 자리에
  assert.equal(java.split('nm.notify(').length - 1, 3);
  assert.equal(java.split('nm.notify(tag, NOTIFY_ID, ').length - 1, 3);
  assert.match(reminders, /startRestCountdown\(LIVE_ID, o\.endsAt\);/);
  assert.match(reminders, /identifier: LIVE_ID,/);
});

test('부품: 끝나는 시각이 같은 알림에만 얹는다 — 앱이 data 에 넣는 이름과 부품이 읽는 이름이 같다', () => {
  const java = read(`${JAVA}/RestCountdown.java`);
  // 알림 라이브러리가 data 를 남기는 extras 열쇠
  const lib = 'node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/presentation/builders/ExpoNotificationBuilder.kt';
  if (existsSync(lib)) assert.match(read(lib), /const val EXTRAS_BODY_KEY = "body"/);
  assert.match(java, /static final String EXTRA_DATA = "body";/);
  assert.match(java, /static final String DATA_ENDS = "restEndsAt";/);
  assert.match(service, /export const REST_ENDS_KEY = 'restEndsAt';/);
  assert.match(reminders, /data: \{\s+tag: LIVE_TAG, \.\.\.\(count \? \{ \[REST_ENDS_KEY\]: String\(o\.endsAt\) \} : \{\}\), \.\.\.\(up \? \{ \[SET_SINCE_KEY\]: String\(o\.since\) \} : \{\}\),/);
  const apply = java.slice(java.indexOf('static boolean apply('), java.indexOf('static boolean applyUp('));
  const end = java.slice(java.indexOf('static boolean end('), java.indexOf('private static boolean toTurn('));
  assert.match(apply, /if \(endsOf\(n\) != endsAt\) return false;/);
  assert.match(end, /endsOf\(s\.getNotification\(\)\) != endsAt\) return false;/);
});

test('부품: 다시 올릴 때 소리 · 진동이 다시 나지 않고, 끝나면 그 한 줄을 바꾸거나 지운다', () => {
  const java = read(`${JAVA}/RestCountdown.java`);
  const apply = java.slice(java.indexOf('static boolean apply('), java.indexOf('static boolean applyUp('));
  const end = java.slice(java.indexOf('static boolean end('), java.indexOf('private static boolean toTurn('));
  assert.match(apply, /Notification\.Builder\.recoverBuilder\(ctx, n\)/);
  assert.match(apply, /setOnlyAlertOnce\(true\)/);
  assert.match(apply, /setWhen\(endsAt\)/);
  assert.match(apply, /setUsesChronometer\(true\)/);
  assert.match(apply, /setChronometerCountDown\(true\)/);
  // 0 아래로 내려가지 않게: 끝나는 시각이 지나면 지운다(끝난 뒤의 제목이 같이 왔으면 바꾼다 — restTurn1228.test.ts)
  assert.match(end, /long now = System\.currentTimeMillis\(\);\s+if \(now < endsAt\) return false;/);
  assert.match(end, /nm\.cancel\(tag, NOTIFY_ID\);/);
  // 알림의 수명(setTimeoutAfter)은 안드로이드 15 이하에서 쓰지 않는다. 뒤따르는 '다음 세트 차례' 한 줄까지 지워진다(12/25 에뮬레이터).
  // 쓰는 곳은 실시간 알림을 올려 주는 폰의 자리 하나뿐(finish, 12/28 — statusTime1228.test.ts)
  assert.equal(java.split('.setTimeoutAfter(').length - 1, 1);
  assert.ok(java.indexOf('.setTimeoutAfter(') > java.indexOf('if (!promotable(ask)) return out;'));
  // 세대 확인과 알림 고치기를 같은 잠금 안에서 — 그만둔 뒤에 얹거나 지우지 않게
  assert.equal(java.split('synchronized (RestCountdown.class) {').length - 1, 3);
  // 알람도 같은 잠금 안에서(onAlarm)
  assert.match(read(`${JAVA}/RestCountdownReceiver.java`), /RestCountdown\.onAlarm\(context, tag, endsAt\);/);
  assert.match(java, /static synchronized void onAlarm\(/);
  // 일부러 안드로이드 기본 클래스만 — 이 파일만 따로 묶어 에뮬레이터에서 시험한다
  assert.doesNotMatch(java, /import (expo|androidx|kotlin)\./);
});

test('앱: 부품이 든 안드로이드 빌드에서만 쓰고, 끄는 스위치가 있다', () => {
  assert.equal(app.extra.nativeParts.restCountdown, true);
  assert.match(read('src/utils/nativeBuild.ts'), /\| 'restCountdown'/);
  assert.match(service, /export const REST_COUNTDOWN_ON = true;/);
  assert.match(service, /if \(!REST_COUNTDOWN_ON \|\| Platform\.OS !== 'android' \|\| !hasNativePart\('restCountdown'\)\) return mod;/);
  // 부품을 못 찾으면 아무 일도 하지 않는다(던지지 않는다)
  assert.match(service, /const m = native\(\);\s+if \(!m\) return;/);
});

test('앱: 부품이 있으면 제목에서 시각을 빼고, 없으면 예전 글 그대로', () => {
  const at = player.indexOf('const restTitle = (ends: number) => {');
  const body = player.slice(at, at + 400);
  assert.match(body, /if \(restCountdownOn\(\)\) return tx\('휴식 중'\);/);
  assert.match(body, /tx\('휴식 중 · 오후 \{t\}에 끝나요', \{ t: c\.t \}\)/);
  assert.match(body, /tx\('휴식 중 · 오전 \{t\}에 끝나요', \{ t: c\.t \}\)/);
  // 끝나는 시각을 같이 넘긴다
  assert.match(player, /endsAt: resting \? ends : null,/);
});

test('앱: 세트 차례로 바뀌거나 알림을 지울 때 세는 것을 그만둔다', () => {
  const show = reminders.slice(reminders.indexOf('export async function showWorkoutNotice('), reminders.indexOf('export async function clearWorkoutNotice('));
  // 쉬는 중이 아닌 한 줄을 올리기 전에 먼저 그만둔다
  assert.match(show, /const count = o\.kind === 'rest' && !!o\.endsAt && restCountdownOn\(\);/);
  // 쉬는 중이어도 먼저 그만둔다: 막 끝난 앞 휴식의 '세트 차례'가 새 한 줄을 덮지 않게(12/28)
  assert.match(show, /\n  stopRestCountdown\(\);\n/);
  assert.ok(show.indexOf('\n  stopRestCountdown();') < show.indexOf('await '));
  // 쉬는 중일 때만, 알림을 올린 뒤에, 그 사이 다른 한 줄을 띄우거나 지우지 않았을 때만 얹는다
  assert.ok(show.indexOf('if (count && o.endsAt && seq === liveSeq) startRestCountdown(') > show.indexOf('scheduleNotificationAsync'));
  const clear = reminders.slice(reminders.indexOf('export async function clearWorkoutNotice('), reminders.indexOf('export function onWorkoutAction('));
  assert.match(clear, /liveSeq\+\+;\s+stopRestCountdown\(\);/);
});

test('세트 하는 중(12/28): 시작 시각이 같은 알림에만 올라가는 시간을 얹고, 지우거나 알람을 걸지 않는다', () => {
  const java = read(`${JAVA}/RestCountdown.java`);
  assert.match(java, /static final String DATA_SINCE = "setSince";/);
  assert.match(service, /export const SET_SINCE_KEY = 'setSince';/);
  const up = java.slice(java.indexOf('static boolean applyUp('), java.indexOf('private static Notification finish('));
  assert.match(up, /if \(dataLong\(n, DATA_SINCE\) != since\) return false;/);
  assert.match(up, /setChronometerCountDown\(false\)/);
  assert.match(up, /setOnlyAlertOnce\(true\)/);
  const start = java.slice(java.indexOf('public static synchronized void startUp('), java.indexOf('public static synchronized void stop('));
  assert.doesNotMatch(start, /setAlarm\(|end\(ctx/);
  // 부품이 없는 빌드(1.1.4 의 25 까지)에서는 부르지 않는다
  assert.equal(app.extra.nativeParts.setCount, true);
  assert.match(service, /hasNativePart\('setCount'\)/);
  assert.match(player, /since: resting \? null : at\?\.since \?\? null,/); // 어느 때부터 세는지는 utils/setPhase noticeTime(setPhase1226.test.ts)
});
