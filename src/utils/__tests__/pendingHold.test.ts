import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOLD_AFTER, heldOf, isHeld, markReject, normMarks, unmark, waitingCount } from '../pendingHold';
import { isSplitPart, splitLogForRules } from '../logSplit';
import { nextStats } from '../stats';
import { withDeadline } from '../deadline';
import type { WorkoutLog } from '../../types';

const NOW = '2026-12-21T10:00:00.000Z';
const p = (createdAt: string, userId = 'u') => ({ createdAt, userId });

test('옛 저장본(칸 없음) · 깨진 값은 빈 표', () => {
  assert.deepEqual(normMarks(undefined), {});
  assert.deepEqual(normMarks(null), {});
  assert.deepEqual(normMarks([1, 2]), {});
  assert.deepEqual(normMarks('x'), {});
  assert.deepEqual(normMarks({ a: { n: 'x' }, b: null, c: { n: 2, at: 5 } }), { c: { n: 2, at: '' } });
  assert.equal(isHeld(undefined, 'a'), false);
  assert.deepEqual(heldOf([p('a')], undefined, 'u'), []);
  assert.equal(waitingCount([p('a'), p('b', 'v')], undefined, 'u'), 1);
});

test(`${HOLD_AFTER}번 거절되면 보류, 그 전엔 계속 재시도`, () => {
  let m = markReject(undefined, 'a', NOW);
  assert.equal(m.a.n, 1);
  assert.equal(isHeld(m, 'a'), false);
  for (let i = 1; i < HOLD_AFTER; i++) m = markReject(m, 'a', NOW);
  assert.equal(isHeld(m, 'a'), true);
  assert.equal(isHeld(m, 'b'), false);
  const pend = [p('a'), p('b'), p('a', 'other')];
  assert.deepEqual(heldOf(pend, m, 'u').map((x) => x.createdAt), ['a']);
  assert.equal(waitingCount(pend, m, 'u'), 1); // b 만 자동으로
  assert.deepEqual(heldOf(pend, m, null), []);
});

test('표시 지우기는 다른 기록 표시를 건드리지 않는다 · 원본을 바꾸지 않는다', () => {
  const m = markReject(markReject({}, 'a', NOW), 'b', NOW);
  const after = unmark(m, ['a', 'zz']);
  assert.deepEqual(Object.keys(after), ['b']);
  assert.ok('a' in m);
});

const log = (o: Partial<WorkoutLog> = {}): WorkoutLog => ({
  id: 'x', userId: 'u', date: '2026-12-21', dayIdx: 0, dayName: '가슴',
  exercises: [{ id: 'e', sets: 3, volume: 300 }], totalSets: 3, totalVolume: 300, durationSec: 3600,
  createdAt: '2026-12-21T10:00:00.000Z', ...o,
});

test('나눠 담은 조각 알아보기 — 두 번째부터만', () => {
  const big = log({
    exercises: Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, sets: 3, volume: 300 })),
    totalSets: 120, totalVolume: 12000,
  });
  const parts = splitLogForRules(big);
  assert.equal(parts.length, 2);
  const known = parts;
  assert.equal(isSplitPart(parts[0], known), false);
  assert.equal(isSplitPart(parts[1], known), true);
  // 첫 조각을 기기가 모르면(다른 기기) 세는 쪽으로
  assert.equal(isSplitPart(parts[1], []), false);
  // 운동 시간이 있는 보통 기록은 바로 앞 기록이 1ms 전이어도 조각이 아니다
  const a = log({ createdAt: '2026-12-21T10:00:00.000Z' });
  const b = log({ createdAt: '2026-12-21T10:00:00.001Z' });
  assert.equal(isSplitPart(b, [a]), false);
  // 다른 날 · 다른 사용자는 조각이 아니다
  assert.equal(isSplitPart({ ...parts[1], date: '2026-12-22' }, known), false);
  assert.equal(isSplitPart({ ...parts[1], userId: 'v' }, known), false);
});

test('운동 횟수: 조각은 더하지 않고, 볼륨 · 최고 기록은 그대로', () => {
  const prev = { pr: {}, totalLogs: 10, totalVolume: 1000 };
  const s1 = nextStats(prev, log(), []);
  assert.equal(s1.totalLogs, 11);
  const s2 = nextStats(s1, log({ createdAt: '2026-12-21T10:00:00.001Z', durationSec: 0, exercises: [{ id: 'f', sets: 1, volume: 50, best: { w: 50, r: 1 } }], totalVolume: 50 }), [log()], { countLog: false });
  assert.equal(s2.totalLogs, 11);
  assert.equal(s2.totalVolume, 1000 + 300 + 50);
  assert.ok(s2.pr.f);
  // 옵션 없이 부르면 예전과 같다
  assert.equal(nextStats(prev, log(), []).totalLogs, 11);
});

test('withDeadline — 제때 끝나면 값, 넘으면 ok:false, 실패도 ok:false', async () => {
  assert.deepEqual(await withDeadline(Promise.resolve(3), 50), { ok: true, value: 3 });
  const never = new Promise<number>(() => {});
  assert.deepEqual(await withDeadline(never, 20), { ok: false });
  const r = await withDeadline(Promise.reject(new Error('x')), 50);
  assert.equal(r.ok, false);
});
