/**
 * 휴식 알림을 제시간에(12/25) — 안드로이드 권한 선언과 묻는 규칙.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = JSON.parse(readFileSync('app.json', 'utf8')) as { expo: { android: { permissions: string[] } } };
const src = readFileSync('src/services/reminders.ts', 'utf8');

test('사용자가 켜는 권한만 선언한다 — USE_EXACT_ALARM 은 알람 · 캘린더 앱용(Play 정책)', () => {
  assert.ok(app.expo.android.permissions.includes('android.permission.SCHEDULE_EXACT_ALARM'));
  assert.ok(!app.expo.android.permissions.includes('android.permission.USE_EXACT_ALARM'));
});

const cut = (from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to));

test('켜는 길 — 권한이 든 빌드는 스위치 하나, 없는 옛 빌드(1.1.2 · 1.1.3)는 배터리 제한 없음', () => {
  const f = cut('export async function exactAlarmState', 'export async function askExactAlarm');
  assert.match(f, /r\.granted \? 'granted' : r\.canAskAgain \? 'ask' : 'battery'/);
  assert.match(f, /Platform\.OS !== 'android'\) return 'na'/);
});

test('한 번만, 앱을 보고 있을 때 묻는다. 배터리 길은 쉬는 동안 앱을 나가 본 사람에게만', () => {
  const f = cut('async function offerExactAlarm', '// ─── 상단바에서 운동 이어 가기');
  assert.match(f, /AppState\.currentState !== 'active'/);
  assert.match(f, /way !== 'battery' \|\| !leftInRest/);
  assert.match(f, /way === 'ask' \? EXACT_ASKED : `\$\{EXACT_ASKED\}-battery`/, '옛 빌드에서 물은 것과 따로 적는다 — 새 빌드에서 다시 한 번 묻게');
  const order = ['way !== \'ask\'', 'getItem(asked)', 'setItem(asked', 'showAlert('].map((x) => f.indexOf(x));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), '창을 띄우기 전에 적어 둔다');
  assert.match(cut('export async function showWorkoutNotice', 'export async function clearWorkoutNotice'), /o\.kind === 'rest'\) leftInRest = true/);
});

test('설정에서 돌아오는 것부터 듣고 화면을 연다 — 먼저 열면 돌아온 것을 놓친다', () => {
  const f = cut('export async function askExactAlarm', '/** 휴식이 시작될 때 한 번만');
  const listen = f.indexOf("addEventListener('change'");
  const open = f.indexOf('Linking.openSettings()');
  assert.ok(listen > 0 && listen < open && open < f.lastIndexOf('exactAlarmState()'));
  assert.ok(f.includes('sub.remove()'), '한 번 듣고 끊는다');
});
