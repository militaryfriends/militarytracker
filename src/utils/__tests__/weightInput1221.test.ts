import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveWeight, weighedThisWeek, weightJump } from '../body';
import type { UserProfile, WeightRecord } from '../../types';

// 12/21 검수 — 체중 오타 되묻기(S1-3 · S2-2), 이번 주 체중 판정(S3-1), 프로젝트 없는 식단 체중(S1-4)

const DAY = 86_400_000;
// trendWeight 가 실제 시계(Date.now)로 2주 창을 자르므로 기준도 지금
const NOW = Date.now();
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const rec = (daysAgo: number, kg: number, src?: 'profile'): WeightRecord => ({
  userId: 'u', kg, date: ymd(NOW - daysAgo * DAY), createdAt: new Date(NOW - daysAgo * DAY).toISOString(), ...(src ? { src } : {}),
});

test('45 ↔ 54 같은 오타는 되묻는다, 평소 출렁임은 묻지 않는다', () => {
  assert.deepEqual(weightJump(45, [rec(2, 54)], NOW), { lastKg: 54, lastDate: ymd(NOW - 2 * DAY) });
  assert.equal(weightJump(53.2, [rec(2, 54)], NOW), null);
  assert.equal(weightJump(56.5, [rec(1, 54)], NOW), null);
  // 큰 몸은 5% 폭: 120kg 에서 −5.5kg 은 묻지 않는다
  assert.equal(weightJump(114.5, [rec(1, 120)], NOW), null);
  // 가장 최근 기록과 비교
  assert.ok(weightJump(64, [rec(1, 54), rec(10, 64)], NOW));
});

test('4주 체크인: 64kg 에서 46kg(오타)은 묻고, 계획 범위의 감량(−3.5kg)은 묻지 않는다', () => {
  assert.ok(weightJump(46, [rec(28, 64)], NOW));
  assert.equal(weightJump(60.5, [rec(28, 64)], NOW), null);
});

test('기록이 없거나 숫자가 아니면 묻지 않는다', () => {
  assert.equal(weightJump(70, [], NOW), null);
  assert.equal(weightJump(NaN, [rec(1, 70)], NOW), null);
});

test('이번 주 체중: 로컬 날짜 6일 전까지 = 이번 주, 7일 전은 아님', () => {
  assert.equal(weighedThisWeek([rec(6, 70)], NOW), true);
  assert.equal(weighedThisWeek([rec(7, 70)], NOW), false);
  assert.equal(weighedThisWeek([], NOW), false);
});

test('프로젝트 없는 사용자: 2주 넘게 안 재도 식단 체중이 옛 프로필 체중으로 돌아가지 않는다', () => {
  const profile = { weight: '90' } as UserProfile;
  const eff = effectiveWeight(profile, [rec(15, 84), rec(20, 85), rec(40, 90, 'profile')])!;
  assert.equal(eff.kg, 84);
  assert.equal(eff.src, 'trend');
  assert.equal(eff.fromLast, true);
  assert.equal(eff.drift, -6);
  assert.equal(eff.shouldUpdate, true);
  // 최근 2주 기록이 있으면 예전처럼 추세(중앙값)
  const fresh = effectiveWeight(profile, [rec(1, 84), rec(3, 85), rec(5, 86)])!;
  assert.equal(fresh.kg, 85);
  assert.equal(fresh.fromLast, false);
  // 기록이 없으면 프로필
  assert.equal(effectiveWeight(profile, [])!.src, 'profile');
});
