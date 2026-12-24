// 알림의 [+30초]는 이번 휴식만 늘린다(12/25) — 앱 안의 ±15초만 그 종목의 휴식으로 기억한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = readFileSync('src/stores/appStore.ts', 'utf8');
const player = readFileSync('src/components/SessionPlayer.tsx', 'utf8');

test('알림 버튼은 한 번만 — 기억(restByUser)을 쓰기 전에 돌아간다', () => {
  assert.match(player, /nudgeRest\(NOTICE_MORE_SEC, more\.left, true\)/);
  const body = store.slice(store.indexOf('nudgeRest: (delta, left, once) => {'), store.indexOf('resetRest: (exId) => {'));
  const once = body.indexOf('if (once) { set({ session: { ...s, restEndsAt');
  assert.ok(once > 0 && once < body.indexOf('rememberedRest('));
  // 앱 안의 줄은 그대로 기억한다
  assert.match(player, /onNudge=\{nudgeRest\}/);
});
