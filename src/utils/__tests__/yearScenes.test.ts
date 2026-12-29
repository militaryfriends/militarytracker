/** 새해 장면 4 · 5(12/29 대표 승인) : 언제 뜨나 · 기록에서 센 숫자 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TALKS, type Facts } from '../../data/coachTalk';
import type { WeightRecord, WorkoutLog } from '../../types';
import type { YearSaved } from '../year2027';
import { closeDue, closeLogs, shakeDue, topRise, weightRow } from '../yearScenes';

const vow = (on: string): YearSaved => ({ vow: { on, pick: 'shirt' } });
const sh = (today: string, saved: YearSaved | null, more: object = {}) => shakeDue({ today, saved, careful: false, doneToday: false, lastLog: null, days: 3, offDay: false, ...more });

test('장면 4 : 3주째이거나 사흘 넘게 쉬다 온 날, 1월에만 한 번', () => {
  assert.equal(sh('2027-01-22', vow('2027-01-01'), { lastLog: '2027-01-20' }), true);
  assert.equal(sh('2027-01-22', vow('2027-01-01'), { lastLog: '2027-01-21' }), false);
  assert.equal(sh('2027-01-21', vow('2027-01-01'), { lastLog: '2027-01-19' }), false);
  assert.equal(sh('2027-01-08', vow('2027-01-01'), { lastLog: '2027-01-04' }), true);
  assert.equal(sh('2027-01-07', vow('2027-01-01'), { lastLog: '2027-01-04' }), false);
  assert.equal(sh('2027-01-05', vow('2027-01-01')), true);
  assert.equal(sh('2027-01-04', vow('2027-01-01')), false);
  assert.equal(sh('2027-02-01', vow('2027-01-01')), false);
  assert.equal(sh('2027-01-22', { ...vow('2027-01-01'), shake: '2027-01-08' }), false);
  assert.equal(sh('2027-01-22', {}), false);
  assert.equal(sh('2027-01-22', null), false);
  assert.equal(sh('2027-01-22', vow('2027-01-01'), { careful: true }), false);
  assert.equal(sh('2027-01-22', vow('2027-01-01'), { doneToday: true }), false);
});

test('장면 4 : 쉬는 날과 계획대로 쉰 사람에게는 안 뜬다', () => {
  assert.equal(sh('2027-01-08', vow('2027-01-01'), { lastLog: '2027-01-04', offDay: true }), false);
  assert.equal(sh('2027-01-11', vow('2027-01-01'), { lastLog: '2027-01-07', days: 2 }), false);
  assert.equal(sh('2027-01-12', vow('2027-01-01'), { lastLog: '2027-01-07', days: 2 }), true);
  assert.equal(sh('2027-01-11', vow('2027-01-01'), { lastLog: '2027-01-04', days: 1 }), false);
});

test('장면 5 : 달의 마지막 날, 사흘까지 늦게라도, 한 번', () => {
  const c = (today: string, joined = '2027-01-01', closed: Record<string, string> = {}) => closeDue({ today, joined, closed })?.tag ?? null;
  assert.equal(c('2027-01-30'), null);
  assert.equal(c('2027-01-31'), '2027-01');
  assert.equal(c('2027-02-03'), '2027-01');
  assert.equal(c('2027-02-04'), null);
  assert.equal(c('2027-02-01', '2027-01-01', { '2027-01': '2027-01-31' }), null);
  assert.equal(c('2027-02-28', '2027-01-01', { '2027-01': '2027-01-31' }), '2027-02');
  assert.equal(c('2027-12-31', '2026-10-01', {}), '2027-12');
  assert.equal(c('2028-01-02', '2026-10-01', {}), '2027-12');
  assert.equal(c('2028-01-31', '2026-10-01', {}), null);
  assert.equal(c('2026-12-31', '2026-10-01', {}), null);
});

test('늦게 온 사람의 첫 번은 가입 4주째, 바로 뒤의 달 끝은 쉰다', () => {
  const c = (today: string, closed: Record<string, string> = {}) => closeDue({ today, joined: '2027-01-20', closed })?.tag ?? null;
  assert.equal(c('2027-01-31'), null);
  assert.equal(c('2027-02-15'), null);
  assert.equal(c('2027-02-16'), 'first');
  assert.equal(c('2027-02-19'), 'first');
  assert.equal(c('2027-02-28', { first: '2027-02-16' }), null);
  assert.equal(c('2027-03-31', { first: '2027-02-16' }), '2027-03');
  // 사흘 늦게 열어도 네 주만 센다
  assert.equal(closeDue({ today: '2027-02-19', joined: '2027-01-20', closed: {} })?.to, '2027-02-16');
  // 1월 4일까지 온 사람은 1월 31일에 네 주가 찬다
  assert.equal(closeDue({ today: '2027-01-31', joined: '2027-01-04', closed: {} })?.tag, '2027-01');
});

const log = (at: string, w: number, id = 'bench', sets = 3): WorkoutLog => ({ id: at, userId: 'u', date: at.slice(0, 10), createdAt: new Date(at).toISOString(), totalSets: sets, exercises: [{ id, sets, volume: 0, best: { w, r: 8 }, detail: [{ w, r: 8 }] }] } as unknown as WorkoutLog);
test('오른 무게는 기록에 있는 것만', () => {
  const c = { from: '2027-01-01', to: '2027-01-31' };
  const logs = [log('2027-01-31T22:00:00', 47.5), log('2027-01-10T10:00:00', 45), log('2027-01-02T10:00:00', 40), log('2026-12-30T10:00:00', 60), log('2027-02-01T00:10:00', 80), log('2027-01-05T10:00:00', 50, 'squat')];
  const mine = closeLogs(logs, 'u', c);
  assert.equal(mine.length, 4);
  assert.deepEqual(topRise(mine), { id: 'bench', from: 40, to: 47.5 });
  assert.equal(topRise([log('2027-01-02T10:00:00', 40), log('2027-01-05T10:00:00', 40)]), null);
  assert.equal(topRise([]), null);
  // 보조 무게가 는 것은 더 쉬워진 것이다
  assert.equal(topRise([log('2027-01-02T10:00:00', 20, 'assistedpullup'), log('2027-01-05T10:00:00', 40, 'assistedpullup')]), null);
});

test('체중은 두 번 넘게 쟀고 목표 쪽으로 갔을 때만', () => {
  const w = (date: string, kg: number): WeightRecord => ({ userId: 'u', date, kg, createdAt: `${date}T01:00:00.000Z` });
  const c = { from: '2027-01-01', to: '2027-01-31' };
  assert.deepEqual(weightRow([w('2027-01-30', 82.3), w('2027-01-01', 84), w('2026-12-20', 90)], 'u', c, 70), { from: 84, to: 82.3 });
  assert.equal(weightRow([w('2027-01-30', 85), w('2027-01-01', 84)], 'u', c, 70), null);
  assert.equal(weightRow([w('2027-01-01', 84)], 'u', c, 70), null);
  assert.equal(weightRow([w('2027-01-30', 82.3), w('2027-01-01', 84)], 'u', c, null), null);
});

test('1월의 짧은 말 : 그런 일이 있었던 사람에게만', () => {
  const base = { hour: 19, done: false, doneAgo: 1, day: '푸시데이', week: 1, weekGoal: 3, gap: 1, idle: 1, offDay: false, soft: false, pr: null, y27: { week1: false, overLast: false } };
  const on = (id: string, f: object) => TALKS.find((x) => x.id === id)!.when({ ...base, ...f } as unknown as Facts);
  const week = { done: true, week: 3, y27: { week1: true, overLast: false } };
  assert.equal(on('y27Week', week), true);
  assert.equal(on('y27Week', { ...week, week: 2 }), false);
  assert.equal(on('y27Week', { ...week, y27: { week1: false, overLast: false } }), false);
  assert.equal(on('y27Pr', { done: true, pr: '벤치프레스', y27: { week1: false, overLast: true } }), true);
  assert.equal(on('y27Pr', { done: true, pr: '벤치프레스' }), false);
  assert.equal(on('y27Gap', { gap: 2, idle: 2 }), true);
  assert.equal(on('y27Gap', { gap: 2, idle: 2, y27: null }), false);
  assert.equal(on('y27Gap', { gap: 2, idle: 2, offDay: true }), false);
  assert.equal(on('y27Gap', { gap: 1, idle: 1 }), false);
});
