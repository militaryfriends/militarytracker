/**
 * 식단 탭 — 식사 기록을 서버에서 다시 읽을 때인가(12/21)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneAtATime, shouldRefetch, MEAL_REFETCH_MS, type RefetchResult } from '../mealRefetch';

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

// ── 한 번에 하나만 읽기(12/21 5차 — 당겨서 새로고침) ──────────────────────────────────────────────

/** 손으로 끝내는 읽기 — 부른 순서대로 쌓이고, 시험이 원하는 때에 결과를 준다 */
function fakeRun() {
  const calls: { force: boolean; done: (r: RefetchResult) => void; fail: (e: unknown) => void }[] = [];
  const run = (force: boolean) => new Promise<RefetchResult>((done, fail) => { calls.push({ force, done, fail }); });
  return { calls, run };
}
/** 밀린 마이크로태스크를 다 돌린다 */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

test('읽는 중에 또 부르면 새로 읽지 않고 그 결과를 같이 받는다(탭 포커스 + 앱 복귀)', async () => {
  const { calls, run } = fakeRun();
  const sync = oneAtATime(run);
  const a = sync();
  const b = sync();
  const c = sync(false);
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].force, false);
  calls[0].done('read');
  assert.deepEqual(await Promise.all([a, b, c]), ['read', 'read', 'read']);
  // 끝난 뒤에는 다시 읽을 수 있다
  const d = sync();
  await settle();
  assert.equal(calls.length, 2);
  calls[1].done('skipped');
  assert.equal(await d, 'skipped');
});

test('당겨서 새로고침 — 읽는 중이 아니면 바로 force 로 읽는다', async () => {
  const { calls, run } = fakeRun();
  const sync = oneAtATime(run);
  const a = sync(true);
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].force, true);
  calls[0].done('read');
  assert.equal(await a, 'read');
});

test('당겨서 새로고침 — 자동 읽기가 서버를 실제로 읽는 중이었으면 겹쳐 읽지 않는다(그 결과를 쓴다)', async () => {
  const { calls, run } = fakeRun();
  const sync = oneAtATime(run);
  const auto = sync();
  const pull = sync(true);
  await settle();
  assert.equal(calls.length, 1);
  calls[0].done('read');
  assert.deepEqual(await Promise.all([auto, pull]), ['read', 'read']);
  await settle();
  // 두 번째 읽기는 없다
  assert.equal(calls.length, 1);
});

test('당겨서 새로고침 — 자동 읽기가 건너뛰었으면(5분 안) 이어서 한 번만 force 로 읽는다. 여러 번 당겨도 한 번', async () => {
  const { calls, run } = fakeRun();
  const sync = oneAtATime(run);
  const auto = sync();
  const pull1 = sync(true);
  const pull2 = sync(true);
  await settle();
  assert.equal(calls.length, 1);
  calls[0].done('skipped');
  assert.equal(await auto, 'skipped');
  await settle();
  // 이어진 읽기는 하나뿐이고 force 다 — 동시에 도는 읽기는 언제나 하나
  assert.equal(calls.length, 2);
  assert.equal(calls[1].force, true);
  // 이어진 읽기가 도는 동안 또 불러도(자동 · 직접) 새로 읽지 않는다
  const auto2 = sync();
  const pull3 = sync(true);
  await settle();
  assert.equal(calls.length, 2);
  calls[1].done('read');
  assert.deepEqual(await Promise.all([pull1, pull2, auto2, pull3]), ['read', 'read', 'read', 'read']);
  assert.equal(calls.length, 2);
});

test('당겨서 새로고침 — 자동 읽기가 실패했으면 이어서 다시 읽고, 화면을 떠난 읽기(left)면 다시 읽지 않는다', async () => {
  const one = fakeRun();
  const sync = oneAtATime(one.run);
  void sync();
  const pull = sync(true);
  await settle();
  one.calls[0].done('failed');
  await settle();
  assert.equal(one.calls.length, 2);
  one.calls[1].done('failed');
  // 이어진 읽기도 실패 — 결과가 그대로 온다(표시를 멈추고 알릴 수 있게)
  assert.equal(await pull, 'failed');

  const two = fakeRun();
  const sync2 = oneAtATime(two.run);
  void sync2();
  const pull2 = sync2(true);
  await settle();
  two.calls[0].done('left');
  assert.equal(await pull2, 'left');
  await settle();
  assert.equal(two.calls.length, 1);
});

test('읽기가 던져도 약속은 거절되지 않는다 — 결과는 failed, 다음 읽기도 막히지 않는다(새로고침 표시가 멈추지 않는 일이 없게)', async () => {
  const { calls, run } = fakeRun();
  const sync = oneAtATime(run);
  const a = sync(true);
  const b = sync();
  await settle();
  calls[0].fail(new Error('network'));
  assert.deepEqual(await Promise.all([a, b]), ['failed', 'failed']);
  // 곧바로(await 없이) 던지는 run 도 같다
  const boom = oneAtATime(() => { throw new Error('sync throw'); });
  assert.equal(await boom(true), 'failed');
  assert.equal(await boom(), 'failed');
  // 실패 뒤 다시 부르면 새로 읽는다
  const c = sync();
  await settle();
  assert.equal(calls.length, 2);
  calls[1].done('read');
  assert.equal(await c, 'read');
});

test('화면 흐름 그대로 — 5분 안이라 자동은 건너뛰지만, 당기면 force 로 읽고 마지막 읽은 시각을 새로 적는다', async () => {
  let mark = at(2026, 12, 21, 12, 0);
  let now = mark + MIN;
  let reads = 0;
  const sync = oneAtATime(async (force) => {
    if (!shouldRefetch(mark, now, { force })) return 'skipped';
    reads++;
    mark = now;
    return 'read';
  });
  assert.equal(await sync(), 'skipped');
  assert.equal(reads, 0);
  assert.equal(await sync(true), 'read');
  assert.equal(reads, 1);
  assert.equal(mark, now);
  // 새로고침 직후 자동 읽기는 다시 건너뛴다
  now += 30_000;
  assert.equal(await sync(), 'skipped');
  assert.equal(reads, 1);
});
