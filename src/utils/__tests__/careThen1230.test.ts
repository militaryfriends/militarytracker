/* i18n-skip-file (시험) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { WorkoutLog } from '../../types';
import { normLog } from '../careLog';
import { thenOf, thenOk } from '../careThen';

const log = (date: string, id: string, detail: [number, number][]) => ({ date, exercises: [{ id, sets: detail.length, detail: detail.map(([w, r]) => ({ w, r })) }], createdAt: `${date}T10:00:00Z` }) as unknown as WorkoutLog;
const o = { today: '2027-03-01', full: true, timed: false };
const old = '2027-01-04'; // 8주 전
const SQ = 'backsquat';

test('4주 넘게 지났고 분명히 나아진 종목만, 적힌 숫자 그대로', () => {
  const logs = [log('2027-02-22', SQ, [[55, 8]]), log(old, SQ, [[40, 8], [40, 10]])];
  assert.deepEqual(thenOf(logs, SQ, [{ w: 60, r: 8 }], o), { weeks: 8, first: true, kind: 'kg', was: 40, now: 60 });
  assert.equal(thenOf(logs, SQ, [{ w: 60, r: 8 }], { ...o, full: false })?.first, false, '기록을 다 못 보면 첫이라고 하지 않는다');
  assert.equal(thenOf(logs, SQ, [{ w: 42.5, r: 10 }], o), null, '10% 에 못 미친다');
  assert.equal(thenOf(logs, SQ, [{ w: 45, r: 1 }], o), null, '무게만 올리고 횟수가 크게 줄었다');
  assert.equal(thenOf(logs, SQ, [{ w: 30, r: 10 }], o), null);
  assert.equal(thenOf(logs, SQ, [], o), null);
  assert.equal(thenOf([log('2027-02-08', SQ, [[40, 8]])], SQ, [{ w: 60, r: 8 }], o), null, '3주');
  assert.equal(thenOf([log(o.today, SQ, [[40, 8]])], SQ, [{ w: 60, r: 8 }], o), null, '오늘 기록과는 견주지 않는다');
});
test('맨몸은 번, 버티는 종목은 초, 섞인 것과 도와주는 무게는 말하지 않는다', () => {
  assert.deepEqual(thenOf([log(old, 'pushup', [[0, 10]])], 'pushup', [{ w: 0, r: 16 }], o), { weeks: 8, first: true, kind: 'reps', was: 10, now: 16 });
  assert.equal(thenOf([log(old, 'pushup', [[0, 10]])], 'pushup', [{ w: 0, r: 12 }], o), null);
  assert.equal(thenOf([log(old, 'plank', [[0, 30]])], 'plank', [{ w: 0, r: 60 }], { ...o, timed: true })?.kind, 'sec');
  assert.equal(thenOf([log(old, 'pushup', [[0, 10]])], 'pushup', [{ w: 10, r: 20 }], o), null);
  assert.equal(thenOf([log(old, 'assistedpullup', [[20, 8]])], 'assistedpullup', [{ w: 40, r: 8 }], o), null);
});
test('한 달에 두 번까지, 하루 하나, 같은 종목은 석 달에 한 번', () => {
  const T = '2027-03-01';
  assert.ok(thenOk([], SQ, T));
  assert.ok(thenOk([{ ex: 'a', on: '2027-02-10' }], SQ, T));
  assert.ok(!thenOk([{ ex: 'a', on: '2027-02-10' }, { ex: 'b', on: '2027-02-20' }], SQ, T));
  assert.ok(thenOk([{ ex: 'a', on: '2027-01-10' }, { ex: 'b', on: '2027-02-20' }], SQ, T));
  assert.ok(!thenOk([{ ex: 'a', on: T }], SQ, T));
  assert.ok(!thenOk([{ ex: SQ, on: '2027-01-10' }], SQ, T));
  assert.deepEqual(normLog({ then: [{ ex: SQ, on: T }, { ex: 1 }, null] }).then, [{ ex: SQ, on: T }]);
});
test('배선 — 다 끝낸 종목에서만, 장부를 거쳐서', () => {
  assert.match(readFileSync('src/components/SessionPlayer.tsx', 'utf8'), /step\.kind === 'next' && !sel \? <ThenLine/);
  assert.match(readFileSync('src/components/ThenLine.tsx', 'utf8'), /ledgerNow\('cheer'\) !== null\) return;\s+wroteNow\('cheer'\)/);
});
