/**
 * 프로젝트 완주 보상(12/23 대표) — 서버 판정 규칙(functions/src/rewardPure.ts). 맥스 이용권 · 화면 글은 rewardMax1225.test.ts.
 * 기본은 꺼짐이어야 하고, 날짜만 지난 프로젝트 · 체크인을 몰아서 한 프로젝트에는 주지 않아야 한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REWARD_DEFAULTS, REWARD_TIERS, rewardCheck, rewardConfig, rewardDays, rewardNeed, spacedCount } from '../../../functions/src/rewardPure';

const DAY = 86_400_000;
const START = '2026-01-01T00:00:00.000Z';
const t0 = Date.parse(START);
const at = (days: number) => new Date(t0 + days * DAY).toISOString();
const ON = rewardConfig({ enabled: true });
/** 4주마다 한 번씩 n번 */
const every4w = (n: number) => Array.from({ length: n }, (_, i) => at(28 * (i + 1)));

test('문서가 없으면 꺼짐 — 기본값은 enabled false', () => {
  assert.equal(REWARD_DEFAULTS.enabled, false);
  assert.equal(rewardConfig(undefined).enabled, false);
  assert.equal(rewardConfig({ enabled: 'true' }).enabled, false);
  assert.equal(rewardConfig({ enabled: true }).enabled, true);
  const c = rewardCheck({ months: 6, startedAt: START }, every4w(6), rewardConfig(null), t0 + 400 * DAY);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'off');
});

test('완주 보상 단계 — 6개월 1개월(30일) · 12개월 3개월(90일) · 6개월보다 짧으면 없음 (12/24 클라이언트)', () => {
  assert.equal(rewardDays(3, ON), 0);
  assert.equal(rewardDays(5, ON), 0);
  assert.equal(rewardDays(6, ON), 30);
  assert.equal(rewardDays(9, ON), 30);
  assert.equal(rewardDays(11, ON), 30);
  assert.equal(rewardDays(12, ON), 90);
  assert.equal(rewardDays(24, ON), 90);
});

test('설정 문서로 숫자를 바꾼다 — 단계표 · 한 달당 · 무조건 30일 · 이상한 값은 기본값', () => {
  const tiers = rewardConfig({ enabled: true, tiers: { 3: 14, 12: 60, 6: 30 } });
  assert.deepEqual([3, 6, 9, 12].map((m) => rewardDays(m, tiers)), [14, 30, 30, 60]);
  assert.deepEqual(rewardConfig({ tiers: { 6: 'x' } }).tiers, REWARD_TIERS);
  assert.deepEqual(rewardConfig({ tiers: [30, 90] }).tiers, REWARD_TIERS);
  assert.equal(rewardDays(12, rewardConfig({ enabled: true, flatDays: 30 })), 30);
  assert.equal(rewardDays(3, rewardConfig({ enabled: true, daysPerMonth: 5 })), 15);
  assert.equal(rewardDays(6, rewardConfig({ enabled: true, daysPerMonth: 10 })), 60);
  assert.equal(rewardDays(12, rewardConfig({ enabled: true, daysPerMonth: 10, maxDays: 60 })), 60);
  assert.equal(rewardConfig({ maxDays: 365 }).maxDays, 90);
  assert.equal(rewardConfig({ daysPerMonth: -3 }).daysPerMonth, null);
  assert.equal(rewardConfig({ flatDays: 'x' }).flatDays, null);
});

test('필요한 체크인 — 개월 수의 75%(내림), 최소 1', () => {
  assert.equal(rewardNeed(3, ON), 2);
  assert.equal(rewardNeed(6, ON), 4);
  assert.equal(rewardNeed(9, ON), 6);
  assert.equal(rewardNeed(12, ON), 9);
  assert.equal(rewardNeed(1, ON), 1);
});

test('3주 안에 또 한 체크인은 한 번으로 센다 · 시작 전 것은 안 센다', () => {
  assert.equal(spacedCount([at(28), at(29), at(30), at(56)], START).n, 2);
  assert.equal(spacedCount([at(-10), at(28)], START).n, 1);
  assert.equal(spacedCount([], START).n, 0);
  assert.equal(spacedCount(['이상한 값', at(28)], START).n, 1);
});

test('끝까지 한 6개월 프로젝트 — 받을 수 있다', () => {
  const c = rewardCheck({ months: 6, startedAt: START }, every4w(6), ON, t0 + 190 * DAY);
  assert.equal(c.ok, true);
  assert.equal(c.days, 30);
  assert.equal(c.have, 6);
  assert.equal(c.need, 4);
});

test('아직 진행 중이면 못 받는다 — 며칠을 받는지 · 체크인 몇 번인지는 알려 준다', () => {
  const c = rewardCheck({ months: 6, startedAt: START }, every4w(2), ON, t0 + 60 * DAY);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'running');
  assert.equal(c.days, 30);
  assert.equal(c.have, 2);
});

test('날짜만 지났고 체크인이 모자라면 못 받는다', () => {
  const c = rewardCheck({ months: 6, startedAt: START }, every4w(3), ON, t0 + 200 * DAY);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'checkins');
});

test('하루에 몰아서 한 체크인으로는 못 채운다', () => {
  const burst = Array.from({ length: 8 }, (_, i) => at(170 + i * 0.01));
  const c = rewardCheck({ months: 6, startedAt: START }, burst, ON, t0 + 200 * DAY);
  assert.equal(c.have, 1);
  assert.equal(c.ok, false);
});

test('중간에 그만둔 프로젝트는 날짜가 지나도 완주가 아니다 — 마지막 체크인이 끝나기 두 달 안쪽이어야', () => {
  // 12개월 프로젝트, 처음 9번만 하고(252일째) 그만둠 → 끝(365일)에서 두 달 넘게 비었다
  const c = rewardCheck({ months: 12, startedAt: START }, every4w(9), ON, t0 + 400 * DAY);
  assert.equal(c.have, 9);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'left');
});

test('since 뒤에 시작한 프로젝트만', () => {
  const cfg = rewardConfig({ enabled: true, since: '2026-06-01T00:00:00.000Z' });
  const c = rewardCheck({ months: 6, startedAt: START }, every4w(6), cfg, t0 + 190 * DAY);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'before');
});

test('짧은 프로젝트(3개월 미만)는 보상 없음', () => {
  const c = rewardCheck({ months: 2, startedAt: START }, every4w(2), ON, t0 + 70 * DAY);
  assert.equal(c.ok, false);
  assert.equal(c.why, 'short');
});
