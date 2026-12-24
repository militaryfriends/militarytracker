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

test('한 번만, 앱을 보고 있을 때, 폰 설정에서 켤 수 있는 빌드에서만 묻는다', () => {
  const f = src.slice(src.indexOf('async function offerExactAlarm'), src.indexOf('// ─── 상단바에서 운동 이어 가기'));
  assert.match(f, /AppState\.currentState !== 'active'/);
  assert.match(f, /getItem\(EXACT_ASKED\)/);
  assert.match(f, /exactAlarmState\(\)\) !== 'ask'/);
  assert.ok(f.indexOf("!== 'ask'") < f.indexOf('setItem(EXACT_ASKED'), '옛 빌드에서는 물었다고 적지 않는다 — 새 빌드에서 묻게');
});
