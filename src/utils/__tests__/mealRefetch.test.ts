/**
 * 식단 탭 — 식사 기록을 서버에서 다시 읽을 때인가(12/21)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldRefetch, MEAL_REFETCH_MS } from '../mealRefetch';

/** 기기 현지 시각 → epoch ms (시험이 시간대에 따라 달라지지 않게 현지 달력으로 만든다) */
const at = (y: number, mo: number, d: number, h = 12, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime();
const MIN = 60_000;

test('읽은 적이 없으면 읽는다 — 처음 · 로그아웃 · 계정 전환 뒤(스토어가 시각을 비운다) · 옛 저장본(칸 없음)', () => {
  const now = at(2026, 12, 21);
  assert.equal(shouldRefetch(0, now), true);
  assert.equal(shouldRefetch(null, now), true);
  assert.equal(shouldRefetch(undefined, now), true);
  // 저장본이 깨져 숫자가 아니어도 읽는 쪽으로
  assert.equal(shouldRefetch(Number.NaN, now), true);
  assert.equal(shouldRefetch(-1, now), true);
  assert.equal(shouldRefetch('1766300000000' as unknown as number, now), true);
});

test('방금 읽었으면 다시 읽지 않는다 — 5분 안에 탭을 오가도 서버를 읽지 않는다', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(MEAL_REFETCH_MS, 5 * MIN);
  assert.equal(shouldRefetch(last, last), false);
  assert.equal(shouldRefetch(last, last + 1_000), false);
  assert.equal(shouldRefetch(last, last + 4 * MIN + 59_000), false);
});

test('5분이 지나면 다시 읽는다 — 다른 기기에서 한 기록이 늦어도 5분 뒤 탭을 열 때 보인다', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(shouldRefetch(last, last + 5 * MIN), true);
  assert.equal(shouldRefetch(last, last + 5 * MIN + 1), true);
  // 앱이 백그라운드에 오래 있다 돌아왔다
  assert.equal(shouldRefetch(last, last + 3 * 60 * MIN), true);
  assert.equal(shouldRefetch(last, at(2026, 12, 23, 9, 0)), true);
});

test('날짜가 바뀌면 5분 안이어도 다시 읽는다(자정을 넘겼다)', () => {
  const last = at(2026, 12, 21, 23, 58);
  assert.equal(shouldRefetch(last, at(2026, 12, 21, 23, 59, 59)), false);
  assert.equal(shouldRefetch(last, at(2026, 12, 22, 0, 0, 0)), true);
  assert.equal(shouldRefetch(last, at(2026, 12, 22, 0, 1)), true);
  // 달 · 해가 바뀔 때도
  assert.equal(shouldRefetch(at(2026, 12, 31, 23, 59), at(2027, 1, 1, 0, 1)), true);
  assert.equal(shouldRefetch(at(2027, 2, 28, 23, 59), at(2027, 3, 1, 0, 2)), true);
  // 같은 날 안에서는 그대로
  assert.equal(shouldRefetch(at(2026, 12, 22, 0, 0, 1), at(2026, 12, 22, 0, 4)), false);
});

test('계정이 다르면 언제나 읽는다 — 기기에 있는 기록이 지금 계정의 것이 아닐 때', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(shouldRefetch(last, last + 1_000, { sameAccount: true }), false);
  assert.equal(shouldRefetch(last, last + 1_000, { sameAccount: false }), true);
});

test('직접 새로고침하면 언제나 읽는다', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(shouldRefetch(last, last + 1_000, { force: true }), true);
});

test('기기 시계가 뒤로 갔으면 읽는다 — 미래에 읽은 것으로 남아 영영 안 읽는 일이 없게', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(shouldRefetch(last, last - 1), true);
  assert.equal(shouldRefetch(last, last - 60 * MIN), true);
  assert.equal(shouldRefetch(last, Number.NaN), true);
});

test('간격을 바꿀 수 있다', () => {
  const last = at(2026, 12, 21, 12, 0);
  assert.equal(shouldRefetch(last, last + 2 * MIN, { ttlMs: MIN }), true);
  assert.equal(shouldRefetch(last, last + 30_000, { ttlMs: MIN }), false);
});

test('읽기에 실패하면 시각을 갱신하지 않는다 — 부르는 쪽이 성공했을 때만 적으므로 다음에 다시 읽는다', () => {
  // 화면(app/tabs/diet.tsx)의 흐름을 그대로 옮긴 것: 읽기 결과가 null(실패)이면 mark 를 바꾸지 않는다
  let mark = 0;
  const visit = (now: number, result: 'ok' | 'fail'): boolean => {
    if (!shouldRefetch(mark, now)) return false;
    if (result === 'ok') mark = now;
    return true;
  };
  const t0 = at(2026, 12, 21, 12, 0);
  assert.equal(visit(t0, 'fail'), true);
  assert.equal(mark, 0);
  // 실패 뒤 바로 다시 열면 또 읽는다
  assert.equal(visit(t0 + 10_000, 'fail'), true);
  assert.equal(visit(t0 + 20_000, 'ok'), true);
  assert.equal(mark, t0 + 20_000);
  // 성공 뒤에는 5분 동안 읽지 않는다
  assert.equal(visit(t0 + 60_000, 'ok'), false);
  assert.equal(visit(t0 + 20_000 + 5 * MIN, 'ok'), true);
});
