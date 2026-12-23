/**
 * 앱 잠금의 '운동 중' 예외(12/21 5차 · 통11) — 최근에 세트를 건드렸을 때 · 휴식 타이머가 돌 때만. 방치한 세션은 다시 잠긴다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockExempt, summaryFresh, workoutActive, REST_TRUST_MS, WORKOUT_ACTIVE_MS } from '../appLockExempt';

const MIN = 60_000;
const T0 = new Date(2026, 11, 21, 19, 0).getTime();

test('세션이 없으면 운동 중이 아니다', () => {
  assert.equal(workoutActive(null, T0), false);
  assert.equal(workoutActive(undefined, T0), false);
  assert.equal(lockExempt(null, null, T0), false);
});

test('방금 세트를 건드렸으면 운동 중 — 쉬는 동안 5분 넘게 나갔다 와도 잠그지 않는다', () => {
  const s = { startedAt: T0, lastActiveAt: T0 + 20 * MIN, restEndsAt: null };
  assert.equal(workoutActive(s, T0 + 20 * MIN), true);
  assert.equal(workoutActive(s, T0 + 26 * MIN), true);
  // 긴 휴식(10분) + 다음 세트 + 기구 기다리기 — 마지막 입력에서 25분
  assert.equal(workoutActive(s, T0 + 45 * MIN), true);
  assert.equal(WORKOUT_ACTIVE_MS, 30 * MIN);
});

test('통11 — 시작만 해 두고 방치한 세션은 30분 뒤부터 운동 중이 아니다(예전엔 세션이 남은 12시간 내내 잠금이 안 걸렸다)', () => {
  const s = { startedAt: T0, lastActiveAt: T0, restEndsAt: null };
  assert.equal(workoutActive(s, T0 + 29 * MIN), true);
  assert.equal(workoutActive(s, T0 + 30 * MIN), false);
  assert.equal(workoutActive(s, T0 + 2 * 60 * MIN), false);
  assert.equal(workoutActive(s, T0 + 11 * 60 * MIN), false);
  assert.equal(lockExempt(s, null, T0 + 2 * 60 * MIN), false);
});

test('세트를 몇 개 하고 방치해도 마지막 입력에서 30분이 지나면 운동 중이 아니다', () => {
  const s = { startedAt: T0, lastActiveAt: T0 + 40 * MIN, restEndsAt: T0 + 42 * MIN };
  assert.equal(workoutActive(s, T0 + 41 * MIN), true);
  assert.equal(workoutActive(s, T0 + 69 * MIN), true);
  assert.equal(workoutActive(s, T0 + 70 * MIN), false);
});

test('휴식 타이머가 돌고 있으면 운동 중 — 마지막 입력이 오래됐어도(휴식을 손으로 다시 켠 경우)', () => {
  const s = { startedAt: T0, lastActiveAt: T0, restEndsAt: T0 + 50 * MIN };
  assert.equal(workoutActive(s, T0 + 45 * MIN), true);
  // 휴식이 끝나면 마지막 입력 기준으로 돌아간다
  assert.equal(workoutActive(s, T0 + 50 * MIN), false);
  assert.equal(workoutActive(s, T0 + 51 * MIN), false);
});

test('한참 뒤로 남은 휴식 종료 시각(시계가 바뀜)은 믿지 않는다', () => {
  const s = { startedAt: T0, lastActiveAt: T0, restEndsAt: T0 + 5 * 60 * MIN };
  assert.equal(workoutActive(s, T0 + 60 * MIN), false);
  // 상한(15분) 안쪽이면 휴식 중
  assert.equal(workoutActive({ ...s, restEndsAt: T0 + 60 * MIN + REST_TRUST_MS }, T0 + 60 * MIN), true);
  assert.equal(workoutActive({ ...s, restEndsAt: T0 + 60 * MIN + REST_TRUST_MS + 1 }, T0 + 60 * MIN), false);
});

test('옛 저장본(lastActiveAt 없음)은 시작 시각으로 본다', () => {
  assert.equal(workoutActive({ startedAt: T0, restEndsAt: null }, T0 + 10 * MIN), true);
  assert.equal(workoutActive({ startedAt: T0, restEndsAt: null }, T0 + 31 * MIN), false);
});

test('깨진 값 — 시각이 없거나 숫자가 아니면 운동 중이 아니다', () => {
  assert.equal(workoutActive({}, T0), false);
  assert.equal(workoutActive({ startedAt: Number.NaN, lastActiveAt: undefined, restEndsAt: null }, T0), false);
  assert.equal(workoutActive({ startedAt: 0, lastActiveAt: 0, restEndsAt: 0 }, T0), false);
  assert.equal(workoutActive({ startedAt: T0, lastActiveAt: T0 }, Number.NaN), false);
  assert.equal(workoutActive({ startedAt: 'x' as never, lastActiveAt: null as never, restEndsAt: 'y' as never }, T0), false);
});

test('기기 시계가 조금 뒤로 가도(마지막 입력이 미래) 운동 중으로 본다. 크게 어긋나면 아니다', () => {
  const s = { startedAt: T0, lastActiveAt: T0 + 10 * MIN, restEndsAt: null };
  assert.equal(workoutActive(s, T0 + 10 * MIN - 5_000), true);
  assert.equal(workoutActive(s, T0 - 3 * 60 * MIN), false);
});

test('결과 화면 — 방금 끝낸 운동이면 잠그지 않고, 띄워 둔 채 방치하면(30분 뒤) 다시 잠근다', () => {
  const endedAt = new Date(T0 + 60 * MIN).toISOString();
  assert.equal(summaryFresh({ endedAt }, T0 + 61 * MIN), true);
  assert.equal(summaryFresh({ endedAt }, T0 + 89 * MIN), true);
  assert.equal(summaryFresh({ endedAt }, T0 + 90 * MIN), false);
  assert.equal(summaryFresh({ endedAt }, T0 + 5 * 60 * MIN), false);
  // 끝난 시각을 모르면 예외로 두지 않는다
  assert.equal(summaryFresh({}, T0), false);
  assert.equal(summaryFresh({ endedAt: '아님' }, T0), false);
  assert.equal(summaryFresh(null, T0), false);
  // 세션은 닫혔고 결과 화면만 있다(운동 완료 직후)
  assert.equal(lockExempt(null, { endedAt }, T0 + 65 * MIN), true);
  assert.equal(lockExempt(null, { endedAt }, T0 + 3 * 60 * MIN), false);
});
