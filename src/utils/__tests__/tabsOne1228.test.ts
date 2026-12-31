/** 탭 연결(12/28) — 오늘 할 날은 한 곳에서, 오늘 식단 줄은 먹은 양을 안다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARDIO_DAY_IDX } from '../../data/cardio';
import type { MealRecord, Plan, UserProfile, WeightRecord, WorkoutLog } from '../../types';
import { calcBodyStats } from '../body';
import { pickDayOf, todayDayOf } from '../todayDay';
import { eatenOn } from '../todayEaten';

const mk = (names: string[], over: Partial<Plan> = {}): Plan => ({
  routineId: null, planSrc: 'LOCAL', planReason: '', days: names.map((name) => ({ id: name, name, focus: '', ids: ['a', 'b'] })), ...over,
});
const log = (dayIdx: number, dayName: string, createdAt: string): WorkoutLog => ({
  userId: 'u', date: createdAt.slice(0, 10), dayIdx, dayName, exercises: [], totalSets: 1, totalVolume: 0, durationSec: 0, createdAt,
});
const ppl = mk(['푸시', '풀', '하체']);
const D = '2026-12-28';
const logs = [log(0, '푸시', '2026-12-27T10:00:00.000Z')];

test('오늘 할 날: 고르지 않으면 다음 차례, 고르면 그 날, 다음 차례를 도로 고르면 풀린다', () => {
  assert.deepEqual(todayDayOf({ plan: ppl, logs }, D), { idx: 1, other: false });
  const pickedDay = pickDayOf(2, ppl, logs, D);
  assert.deepEqual(todayDayOf({ plan: ppl, logs, pickedDay }, D), { idx: 2, other: true });
  assert.equal(pickDayOf(1, ppl, logs, D), null);
  assert.equal(pickDayOf(null, ppl, logs, D), null);
  assert.equal(pickDayOf(9, ppl, logs, D), null);
});

test('오늘 할 날: 운동을 끝내면 · 플랜이 바뀌면 · 날이 바뀌면 풀린다', () => {
  const pickedDay = pickDayOf(2, ppl, logs, D);
  assert.equal(todayDayOf({ plan: ppl, logs: [log(2, '하체', '2026-12-28T10:00:00.000Z'), ...logs], pickedDay }, D).idx, 0);
  assert.equal(todayDayOf({ plan: mk(['상체', '하체', '전신']), logs, pickedDay }, D).other, false);
  assert.equal(todayDayOf({ plan: { ...ppl, planSrc: 'AI' }, logs, pickedDay }, D).other, false);
  assert.equal(todayDayOf({ plan: ppl, logs, pickedDay }, '2026-12-29').other, false);
  assert.equal(todayDayOf({ plan: null, logs, pickedDay }, D).other, false);
});

test('오늘 할 날: 종목을 고치거나 유산소만 하거나 옛 기록이 늦게 와도 고른 날이 남는다', () => {
  const pickedDay = pickDayOf(2, ppl, logs, D);
  const edited = { ...ppl, days: ppl.days.map((d) => ({ ...d, ids: ['b'] })) };
  assert.equal(todayDayOf({ plan: edited, logs, pickedDay }, D).idx, 2);
  assert.equal(todayDayOf({ plan: ppl, logs: [log(CARDIO_DAY_IDX, '걷기', '2026-12-28T09:00:00.000Z'), ...logs], pickedDay }, D).idx, 2);
  assert.equal(todayDayOf({ plan: ppl, logs: [...logs, log(2, '하체', '2026-12-20T09:00:00.000Z')], pickedDay }, D).idx, 2);
  // 그날 종목을 다 비웠으면 할 수 없는 날이다
  const empty = { ...ppl, days: ppl.days.map((d, i) => (i === 2 ? { ...d, ids: [] } : d)) };
  assert.equal(todayDayOf({ plan: empty, logs, pickedDay }, D).idx, 1);
});

test('오늘 할 날: 하는 중인 운동이 먼저, 그만두면 고른 날로 돌아온다. 플랜 밖 운동은 날을 바꾸지 않는다', () => {
  const pickedDay = pickDayOf(2, ppl, logs, D);
  assert.deepEqual(todayDayOf({ plan: ppl, logs, pickedDay, session: { dayIdx: 0, dayName: '푸시' } }, D), { idx: 0, other: true });
  assert.equal(todayDayOf({ plan: ppl, logs, pickedDay, session: null }, D).idx, 2);
  assert.equal(todayDayOf({ plan: ppl, logs, pickedDay, session: { dayIdx: -1, dayName: '후면 어깨' } }, D).idx, 2);
});

test('화면 연결: 세 탭이 같은 곳을 보고, 운동 탭에서 날 칸을 누르는 것은 보기만 한다', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  const files = ['app/tabs/home.tsx', 'app/tabs/plan.tsx', 'app/tabs/coach.tsx', 'src/components/CoachTune.tsx'];
  for (const f of files) {
    assert.doesNotMatch(read(f), /nextDayIdx/, f);
    assert.match(read(f), /useTodayDay\(\)|todayDayNow\(\)/, f);
  }
  assert.match(read('app/tabs/plan.tsx'), /onPress=\{\(\) => setViewDay\(i\)\}/);
  const store = read('src/stores/appStore.ts');
  assert.equal([...store.matchAll(/care: NO_CARE, pickedDay: null/g)].length, 2, '계정 바뀜 · 로그아웃에 비운다');
});

test('오늘 식단 줄: 오늘 · 내 기록만 더하고, 없으면 null', () => {
  const m = (userId: string, date: string, kcal: number, p: number) => ({ userId, date, kcal, p } as MealRecord);
  const list = [m('u', D, 500.4, 30), m('u', D, 700, 41), m('u', '2026-12-27', 900, 10), m('x', D, 900, 10)];
  assert.deepEqual(eatenOn(list, 'u', D), { kcal: 1200, p: 71 });
  assert.equal(eatenOn(list, 'u', '2026-12-26'), null);
  assert.equal(eatenOn(list, undefined, D), null);
});

test('기준 체중을 추세로 바꿔도 목표 칼로리는 그대로다 — 식단 탭의 갱신 상자를 뺀 까닭', () => {
  const now = Date.now();
  const w = [1, 3, 5].map((d) => {
    const at = new Date(now - d * 86_400_000).toISOString();
    return { userId: 'u', kg: 84, date: at.slice(0, 10), createdAt: at } as WeightRecord;
  });
  for (const goal of ['cut', 'muscle', 'keep']) for (const waistCm of [undefined, 88]) {
    const p = { sex: 'male', age: '30', height: '175', weight: '90', days: 3, level: 2, goal, waistCm } as unknown as UserProfile;
    const a = calcBodyStats(p, w);
    assert.ok(a);
    assert.deepEqual(calcBodyStats({ ...p, weight: '84' }, w), a, goal);
  }
  for (const f of ['app/tabs/diet.tsx', 'app/tabs/my.tsx']) assert.doesNotMatch(readFileSync(f, 'utf8'), /shouldUpdate|applyTrendWeight/, f);
});
