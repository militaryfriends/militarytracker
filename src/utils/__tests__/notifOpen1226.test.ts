/**
 * 안드로이드: 알림 버튼을 누르면 앱이 열리면서 기록된다(12/26 에뮬레이터, 안드로이드 15).
 * 화면이 꺼져 폰이 앱을 얼려 둔 뒤에는 앱을 열지 않는 버튼이 닿지 못하고 폰이 앱을 내렸다.
 * 실제로 앱이 열리고 기록되는지는 기기에서 본다. 여기서는 누름이 닿는 길을 소스로 확인한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const reminders = readFileSync('src/services/reminders.ts', 'utf8');
const cut = (from: string, to: string) => {
  const a = reminders.indexOf(from);
  const b = reminders.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `${from} … ${to}`);
  return reminders.slice(a, b);
};

test('버튼 셋 다 안드로이드에서만 앱을 연다(아이폰은 그대로)', () => {
  assert.match(reminders, /export const BUTTON_OPENS_APP = Platform\.OS === 'android';/);
  const cats = cut('async function ensureCategories(', 'async function swapAtRestEnd(');
  assert.match(cats, /const bg = \{ opensAppToForeground: BUTTON_OPENS_APP \};/);
  for (const id of ['ACT_DONE', 'ACT_MORE', 'ACT_SKIP']) assert.match(cats, new RegExp(`identifier: ${id}, buttonTitle: [^}]+, options: bg \\}`));
});

test('앱이 내려가 있다가 버튼으로 뜬 경우: 운동 화면이 붙을 때 마지막 누름을 꺼내 처리한다', () => {
  const on = cut('export function onWorkoutAction(', '// ─── 알림을 눌러 열기');
  assert.match(on, /const sub = n\.addNotificationResponseReceivedListener\(take\);/);
  assert.match(on, /if \(BUTTON_OPENS_APP && Date\.now\(\) - BOOT_AT < LATE_MS\) \{\s+try \{ take\(n\.getLastNotificationResponse\(\)\); \}/);
  // 같은 누름은 한 번만: 듣는 쪽과 '마지막 응답' 두 길로 올 수 있다
  assert.match(on, /if \(key === actedOn\) return;\s+actedOn = key;\s+run\(a\);/);
  assert.match(on, /n\.clearLastNotificationResponse\(\)/);
});

test('화면 이동용 처리기는 운동 버튼의 누름을 지우지 않는다(운동 화면이 받아야 한다)', () => {
  const tap = reminders.slice(reminders.indexOf('export function onNotificationTap('));
  const skip = tap.indexOf('if (ACT[r.actionIdentifier]) return;');
  const clear = tap.indexOf('n.clearLastNotificationResponse()');
  assert.ok(skip > 0 && clear > skip);
});

test('이어 갈 운동이 없으면 그 누름은 버린다(새 운동의 첫 세트가 기록되지 않게)', () => {
  const stale = cut('export async function clearStaleWorkoutNotices(', '/** 같은 누름을 두 번');
  assert.match(stale, /if \(n && r && ACT\[r\.actionIdentifier\]\) \{ actedOn = actKey\(r\); n\.clearLastNotificationResponse\(\); \}/);
  const drop = stale.indexOf('actedOn = actKey(r)');
  assert.ok(drop > 0 && drop < stale.indexOf('await clearWorkoutNotice();'));
});

test('운동 화면은 그대로: 누름을 받아 세트 기록 · 휴식 늘리기 · 휴식 끝내기', () => {
  const sp = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.match(sp, /useEffect\(\(\) => onWorkoutAction\(\(a\) => actRef\.current\(a\)\), \[\]\);/);
  // 앱이 앞으로 오면 알림 목록의 한 줄은 지운다(버튼이 앱을 열었을 때도 같은 길)
  assert.match(sp, /else if \(st === 'active'\) \{ void clearWorkoutNotice\(\); void cancelRestNudge\(\); \}/);
});
