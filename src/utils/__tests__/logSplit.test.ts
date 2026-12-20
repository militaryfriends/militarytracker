import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitLogForRules, LOG_MAX_EX, LOG_MAX_SETS } from '../logSplit';
import type { WorkoutLog } from '../../types';

const log = (sets: number[]): Omit<WorkoutLog, 'id'> => ({
  userId: 'u', date: '2026-12-21', dayIdx: 0, dayName: '가슴',
  exercises: sets.map((n, i) => ({ id: `e${i}`, sets: n, volume: n * 100 })),
  totalSets: sets.reduce((a, n) => a + n, 0),
  totalVolume: sets.reduce((a, n) => a + n * 100, 0),
  durationSec: 3600,
  createdAt: '2026-12-21T10:00:00.000Z',
});

test('규칙 안이면 그대로(같은 객체)', () => {
  const l = log([3, 3, 3]);
  assert.deepEqual(splitLogForRules(l), [l]);
  const zeros = log([3, 0, 0]);
  assert.equal(splitLogForRules(zeros)[0], zeros); // 30칸 안이면 0세트 종목도 그대로
});

test('31칸: 안 한 종목을 빼서 한 건으로', () => {
  const l = log([...Array(10).fill(3), ...Array(25).fill(0)]);
  const r = splitLogForRules(l);
  assert.equal(r.length, 1);
  assert.equal(r[0].exercises.length, 10);
  assert.equal(r[0].createdAt, l.createdAt);
  assert.equal(r[0].totalSets, 30);
});

test('35종목 모두 했으면 두 건 — 합은 같고 id(createdAt)는 서로 다르며 다시 나눠도 같다', () => {
  const l = log(Array(35).fill(4));
  const r = splitLogForRules(l);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.exercises.length <= LOG_MAX_EX && x.totalSets <= LOG_MAX_SETS && x.exercises.length >= 1));
  assert.equal(r.reduce((a, x) => a + x.totalSets, 0), l.totalSets);
  assert.equal(r.reduce((a, x) => a + x.totalVolume, 0), l.totalVolume);
  assert.equal(r.reduce((a, x) => a + x.durationSec, 0), l.durationSec);
  assert.equal(r[0].createdAt, l.createdAt);
  assert.equal(r[1].createdAt, '2026-12-21T10:00:00.001Z');
  assert.deepEqual(splitLogForRules(l).map((x) => x.createdAt), r.map((x) => x.createdAt));
});

test('세트 합 500 초과: 세트 기준으로 나눈다', () => {
  const l = log(Array(12).fill(50)); // 600세트
  const r = splitLogForRules(l);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.totalSets <= LOG_MAX_SETS));
  assert.equal(r.reduce((a, x) => a + x.totalSets, 0), 600);
});
