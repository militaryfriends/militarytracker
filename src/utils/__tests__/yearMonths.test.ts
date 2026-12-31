/** 나의 2027 열두 칸(12/29 대표 승인) : 하기로 한 수 · 한 수 · 지난 달 지키기 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WorkoutLog } from '../../types';
import { filled, monthCount, monthGoal, monthIn, normMonths, sameMonths, yearMonths } from '../yearMonths';

const log = (at: string, sets = 10): WorkoutLog => ({ id: at, userId: 'u', date: at.slice(0, 10), createdAt: new Date(at).toISOString(), totalSets: sets, exercises: [], durationSec: 1800 } as unknown as WorkoutLog);

test('하기로 한 수 : 주 며칠 x 그달 날수, 가입한 달은 가입한 날부터', () => {
  assert.equal(monthGoal(1, '2026-10-01', 3), 13);
  assert.equal(monthGoal(1, '2027-01-01', 3), 13);
  assert.equal(monthGoal(1, '2027-01-18', 3), 6);
  assert.equal(monthGoal(1, '2027-01-31', 3), 1);
  assert.equal(monthGoal(2, '2027-01-31', 3), 12);
  assert.equal(monthGoal(1, '2027-02-03', 3), 0);
  assert.equal(monthGoal(1, '2027-01-01', 7), 31);
});

test('한 수 : 그달 것만, 세트 없는 기록은 빼고, 다 모르면 null', () => {
  const logs = [log('2027-02-01T09:00:00'), log('2027-01-31T23:00:00'), log('2027-01-09T10:00:00', 0), log('2027-01-02T10:00:00'), log('2026-12-31T23:59:00')];
  assert.equal(monthCount(logs, 'u', 1, 60), 2);
  assert.equal(monthCount(logs, 'u', 2, 60), 1);
  assert.equal(monthCount(logs, 'x', 1, 60), 0);
  assert.equal(monthCount(logs.slice(0, 2), 'u', 1, 2), null);
  // 자정을 넘겨 끝낸 운동은 시작한 날의 달에 센다
  const late = (at: string, date: string) => ({ ...log(at), date }) as WorkoutLog;
  const over = [late('2027-02-01T00:20:00', '2027-01-31'), late('2027-01-01T00:10:00', '2026-12-31')];
  assert.deepEqual([monthCount(over, 'u', 1, 60), monthCount(over, 'u', 2, 60)], [1, 0]);
});

test('지난 달은 그때 적어 둔 것을 지킨다', () => {
  const o = { today: '2027-02-10', joined: '2027-01-01', days: 5, uid: 'u', keep: 2, known: true, logs: [log('2027-02-09T10:00:00'), log('2027-02-02T10:00:00')] };
  const v = yearMonths({ ...o, saved: { 1: { n: 12, of: 13 } } });
  assert.deepEqual(v[1], { n: 12, of: 13 });
  assert.equal(yearMonths({ ...o, saved: {} })[1], undefined);
  assert.deepEqual(yearMonths({ ...o, keep: 60, saved: {} })[2], { n: 2, of: 20 });
  assert.deepEqual(yearMonths({ ...o, today: '2026-12-31', saved: {} }), {});
  assert.deepEqual(yearMonths({ ...o, today: '2028-01-04', saved: { 1: { n: 12, of: 13 } } }), {});
});

test('적어 둔 수는 줄지도 사라지지도 않는다', () => {
  const saved = { 1: { n: 12, of: 13 }, 2: { n: 9, of: 12 } };
  const o = { today: '2027-02-20', joined: '2027-01-01', days: 3, uid: 'u', keep: 60, logs: [] as WorkoutLog[], saved };
  // 다시 로그인했는데 기록을 못 읽었다
  assert.deepEqual(yearMonths({ ...o, known: false }), saved);
  assert.deepEqual(yearMonths({ ...o, known: true }), saved);
  // 서버 없이 열려 가입일이 오늘로 들어왔다
  assert.deepEqual(yearMonths({ ...o, known: false, joined: '2027-02-20' })[1], saved[1]);
  assert.equal(yearMonths({ ...o, known: false, saved: {} })[1], undefined);
  assert.equal(yearMonths({ ...o, known: true, saved: {} })[1]?.n, 0);
  // 해를 넘겨 12월을 닫을 때도 열두 칸이 그대로 있다
  assert.deepEqual(yearMonths({ ...o, known: true, today: '2028-01-02', saved: { ...saved, 12: { n: 8, of: 13 } } })[12], { n: 8, of: 13 });
});

test('칸은 넘치지 않고, 읽은 것이 이상하면 버린다', () => {
  assert.equal(filled({ n: 20, of: 13 }), 1);
  assert.equal(filled(undefined), 0);
  assert.equal(monthIn('2027-11-02'), 11);
  assert.equal(monthIn('2026-12-31'), 0);
  assert.deepEqual(normMonths({ 1: { n: 3, of: 13 }, 2: { n: -1, of: 3 }, 3: 'x', 13: { n: 1, of: 1 } }), { 1: { n: 3, of: 13 } });
  assert.ok(sameMonths({ 1: { n: 3, of: 13 } }, normMonths({ 1: { n: 3, of: 13 } })));
  assert.ok(!sameMonths({}, { 1: { n: 0, of: 13 } }));
});
