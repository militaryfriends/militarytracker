/**
 * 큰 숫자 스톱워치 알림(12/28 대표: "휴식중 스탑워치로 바꾸라니깐", "상단바 알림, 잠금화면 상태바 등 전부 그리고 고급스럽게").
 * 규칙은 돌려서 보고, 부품과 앱이 같은 이름을 쓰는지는 소스로 본다. 알림 그림은 가상 폰에서 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stopwatchState, tapsToDo } from '../stopwatchState';

const read = (p: string) => readFileSync(p, 'utf8');
const NOW = 1_800_000_000_000;
const L = {
  id: 's1', bell: 'rest', bellTitle: '휴식 끝, 다음 세트 시작!',
  rest: '휴식 · 다음 3세트', turn: '3세트 차례', doing: '3세트 하는 중', idle: '3세트 차례', name: '벤치프레스', detail: '60kg × 10회',
  more: '+30초', skip: '휴식 끝내기', done: '세트 완료', later: '앱을 열면 기록돼요', oneTap: true, canStart: true,
};

test('쉬는 중이면 끝나는 때와 시작한 때를 맡긴다', () => {
  const s = stopwatchState({ restEndsAt: NOW + 92_000, startedAt: NOW - 28_000, at: { doing: false, since: null } }, NOW, L);
  assert.equal(s.mode, 'rest');
  assert.equal(s.endsAt, NOW + 92_000);
  assert.equal(s.from, NOW - 28_000);
  assert.equal(s.since, 0);
  assert.equal(s.turn, '3세트 차례');
  // 시작한 때를 모르면(앱이 꺼졌다 켜졌다) 지금부터 센 것으로
  assert.equal(stopwatchState({ restEndsAt: NOW + 5000, startedAt: null, at: null }, NOW, L).from, NOW);
});

test('휴식이 끝났으면 세트 차례, 시작했으면 하는 중, 시간이 없으면 숫자 없이', () => {
  const at = (doing: boolean, since: number | null) => stopwatchState({ restEndsAt: NOW - 10_000, startedAt: NOW - 90_000, at: { doing, since } }, NOW, L);
  assert.deepEqual([at(false, NOW - 10_000).mode, at(false, NOW - 10_000).since], ['turn', NOW - 10_000]);
  assert.deepEqual([at(true, NOW - 4000).mode, at(true, NOW - 4000).since], ['doing', NOW - 4000]);
  assert.equal(at(false, null).mode, 'idle');
  assert.equal(at(false, NOW - 1).endsAt, 0);
  assert.equal(stopwatchState({ restEndsAt: null, startedAt: null, at: null }, NOW, L).mode, 'idle');
});

test('앱이 꺼져 있는 동안 눌린 버튼', () => {
  const at = NOW - 5000;
  const none = { done: false, restEndsAt: null, skip: false, at: NOW };
  const t = (what: string, mode: string, endsAt = 0, id = 's1') => tapsToDo({ taps: [{ what, at, id }], mode, endsAt }, NOW, 's1');
  assert.deepEqual(t('done', 'turn'), { ...none, done: true, at });
  assert.deepEqual(t('more', 'rest', NOW + 20_000), { ...none, restEndsAt: NOW + 20_000, at });
  // 늘린 휴식도 이미 끝났으면 되살리지 않는다
  assert.deepEqual(t('more', 'turn', NOW - 1000), { ...none, at });
  assert.deepEqual(t('skip', 'doing'), { ...none, skip: true, at });
  // 알림을 밀어 지운 뒤(상태가 없다)에도 적어 둔 세트는 남는다
  assert.equal(tapsToDo({ taps: [{ what: 'done', at, id: 's1' }] }, NOW, 's1').done, true);
  // 끝낸 뒤 다시 +30초를 눌러 쉬는 중이면 휴식 쪽이 맞다
  assert.deepEqual(tapsToDo({ taps: [{ what: 'skip', at: 1, id: 's1' }, { what: 'more', at: 2, id: 's1' }], mode: 'rest', endsAt: NOW + 9000 }, NOW, 's1'), { ...none, restEndsAt: NOW + 9000, at: 2 });
  // 다른 운동에서 눌린 것은 버린다
  assert.deepEqual(t('done', 'turn', 0, 's0'), none);
  for (const x of [null, {}, { taps: [] }]) assert.deepEqual(tapsToDo(x, NOW, 's1'), none);
});

test('부품이 거두는 예약 알림의 이름이 앱이 거는 것과 같다', () => {
  const java = read('modules/rest-countdown/android/src/main/java/expo/modules/restcountdown/Stopwatch.java');
  const reminders = read('src/services/reminders.ts');
  const ids = [/const REST_ID = '([^']+)'/, /const NUDGE_ID = '([^']+)'/].map((r) => reminders.match(r)![1]);
  assert.ok(java.includes(`new String[] { "${ids[0]}", "${ids[1]}" }`));
  const expo = read('node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/service/NotificationsService.kt');
  for (const x of ['"expo.modules.notifications.NOTIFICATION_EVENT"', '"removeSelected"', '"identifiers"', 'EVENT_TYPE_KEY = "type"']) assert.ok(expo.includes(x), x);
});

test('앱이 맡기는 칸을 부품(안드로이드 · 아이폰)이 다 읽는다', () => {
  const java = read('modules/rest-countdown/android/src/main/java/expo/modules/restcountdown/Stopwatch.java');
  const s = stopwatchState({ restEndsAt: null, startedAt: null, at: null }, NOW, L);
  const ONES: Record<string, RegExp> = {
    more: /MORE = "more"/, skip: /SKIP = "skip"/, done: /DONE = "done"/,
    rest: /o\.optString\(m\.length\(\) == 0 \? "idle" : m\)/, doing: /"doing"/, idle: /"idle"/,
  };
  for (const k of Object.keys(s)) assert.match(java, ONES[k] ?? new RegExp(`opt(String|Long|Boolean)\\("${k}"\\)`), k);
  const swift = read('modules/workout-live/ios/WorkoutAttributes.swift');
  for (const k of ['mode', 'endsAt', 'from', 'since', 'rest', 'turn', 'doing', 'idle', 'name', 'detail']) assert.match(swift, new RegExp(`var ${k}: `), k);
});

test('빌드에 든 부품이 있을 때만 — 옛 빌드는 예전 한 줄 그대로', () => {
  const app = JSON.parse(read('app.json')).expo;
  assert.equal(app.extra.nativeParts.stopwatch, true);
  assert.match(read('src/services/stopwatch.ts'), /!hasNativePart\('stopwatch'\)/);
  assert.match(read('src/services/liveActivity.ts'), /!hasNativePart\('stopwatchLive'\)/);
  const reminders = read('src/services/reminders.ts');
  assert.match(reminders, /if \(o\.watch && stopwatchOn\(\)\) return showStopwatch\(o\.watch, seq\);/);
  // 돌아오면 새 것 · 옛 것 다 지운다
  assert.match(reminders, /export async function clearWorkoutNotice\(\): Promise<void> \{\n {2}liveSeq\+\+;\n {2}stopRestCountdown\(\);\n {2}stopwatchClear\(\);/);
  // 아이폰 위젯을 붙이는 빌드라면 이름표도 같이(한쪽만 있으면 화면이 비거나 옛 길로 샌다)
  assert.equal(app.plugins.includes('./plugins/withWorkoutLive'), app.extra.nativeParts.stopwatchLive === true);
  for (const f of ['plugins/withWorkoutLive.js', 'modules/workout-live/widget/WorkoutLiveWidget.swift', 'modules/workout-live/widget/Info.plist']) assert.ok(existsSync(f), f);
});

test('안드로이드 서비스: 3분 제한이 있는 종류 하나만, 새 권한은 그것뿐', () => {
  const m = read('modules/rest-countdown/android/src/main/AndroidManifest.xml');
  assert.match(m, /android:foregroundServiceType="shortService"/);
  assert.deepEqual([...m.matchAll(/uses-permission android:name="([^"]+)"/g)].map((x) => x[1]).filter((p) => /FOREGROUND/.test(p)), ['android.permission.FOREGROUND_SERVICE']);
  const service = read('modules/rest-countdown/android/src/main/java/expo/modules/restcountdown/StopwatchService.java');
  assert.match(service, /@Override public void onTimeout\(int id\) \{ fold\(\); \}/);
});
