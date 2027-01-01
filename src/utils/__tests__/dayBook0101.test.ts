/** 내 기록 달력(2027-01-01) — 날짜로 모으기 · 달 넘기기 · 하루 식단 묶기 · 앞 달을 더 읽어야 하나 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addYm, countIn, dayBook, lastDay, mealRows, monthWeeks, needsOlder, nextView, prevView, recentWeeks, weightOn } from '../dayBook';
import type { MealRecord, WeightRecord, WorkoutLog } from '../../types';

const log = (date: string, o: Partial<WorkoutLog> = {}) => ({ userId: 'u', date, dayIdx: 0, dayName: '가슴', exercises: [], totalSets: 10, totalVolume: 0, durationSec: 0, createdAt: `${date}T10:00:00.000Z`, ...o }) as WorkoutLog;
const meal = (date: string, t: string, kcal: number, names: string[], hh = '08') => ({ userId: 'u', date, t, kcal, p: 10, src: 'manual', createdAt: `${date}T${hh}:00:00.000Z`, items: names.map((n) => ({ n })) }) as unknown as MealRecord;

test('달 넘기기: 해가 바뀌어도 맞다', () => {
  assert.equal(addYm('2027-01', -1), '2026-12');
  assert.equal(addYm('2026-12', 1), '2027-01');
  assert.equal(addYm('2027-03', -14), '2026-01');
  assert.equal(addYm('2027-05', 0), '2027-05');
});

test('달력: 월요일부터, 그달 날짜가 빠짐없이 한 번씩', () => {
  for (const ym of ['2027-01', '2027-02', '2028-02', '2026-11', '2027-08']) {
    const w = monthWeeks(ym);
    assert.ok(w.every((x) => x.length === 7), ym);
    const days = w.flat().filter((x): x is string => !!x);
    assert.equal(days.length, lastDay(ym), ym);
    assert.equal(days[0], `${ym}-01`);
    assert.equal(new Set(days).size, days.length);
    // 첫 칸은 월요일
    const i = w[1].findIndex(Boolean);
    assert.equal(new Date(`${w[1][i]}T00:00:00`).getDay(), 1, ym);
  }
  assert.equal(monthWeeks('2027-01')[0].indexOf('2027-01-01'), 4, '2027년 1월 1일은 금요일');
  assert.equal(lastDay('2028-02'), 29);
});

test('적은 날: 유산소 · PT 도 운동한 날, 같은 날 여러 번은 하루', () => {
  const b = dayBook([log('2027-01-01'), log('2027-01-01'), log('2026-12-30', { dayIdx: -2, totalSets: 0, durationSec: 1200 }), log('2026-12-29', { dayIdx: -3, totalSets: 0 }), log('2026-12-28', { totalSets: 0 })], [meal('2027-01-01', '아침', 300, ['밥'])]);
  assert.deepEqual([...b.work].sort(), ['2026-12-29', '2026-12-30', '2027-01-01']);
  assert.equal(countIn(b.work, monthWeeks('2026-12').flat()), 2);
  assert.equal(countIn(b.meal, [null, '2027-01-01', '2027-01-02']), 1);
});

test('하루 식단: 끼니 순서로, 같은 끼니는 한 줄로 더한다', () => {
  const r = mealRows([meal('2027-01-01', '간식', 100, ['바나나'], '15'), meal('2027-01-01', '점심', 300, ['국'], '13'), meal('2027-01-01', '점심', 500, ['밥'], '12'), meal('2027-01-01', '아침', 200, ['빵'])]);
  assert.deepEqual(r.map((x) => [x.t, x.kcal, x.names.join()]), [['아침', 200, '빵'], ['점심', 800, '밥,국'], ['간식', 100, '바나나']]);
});

test('체중: 하루에 여러 번 쟀으면 마지막 것', () => {
  const w = (date: string, kg: number, hh: string) => ({ userId: 'u', date, kg, createdAt: `${date}T${hh}:00:00.000Z` }) as WeightRecord;
  assert.equal(weightOn([w('2027-01-01', 73, '20'), w('2027-01-01', 72.5, '07')], '2027-01-01'), 73);
  assert.equal(weightOn([], '2027-01-01'), null);
});

test('앞 달: 기기에 60건이 다 차 있고 그달 1일까지 안 닿을 때만 더 읽는다', () => {
  assert.equal(needsOlder('2026-11-01', '2026-12-10', true), true);
  assert.equal(needsOlder('2026-12-01', '2026-11-20', true), false);
  assert.equal(needsOlder('2026-12-01', '2026-12-01', true), true, '1일 기록이 더 있을 수 있다');
  assert.equal(needsOlder('2026-10-01', '2026-12-10', false), false, '60건이 안 되면 그게 전부다');
});

test('최근 5주: 이번 주가 마지막 줄, 하루도 겹치거나 빠지지 않는다', () => {
  for (const today of ['2027-01-01', '2027-03-31', '2027-08-31', '2028-02-29', '2026-12-28', '2027-01-03']) {
    const days = recentWeeks(today).flat();
    assert.equal(days.length, 35);
    assert.ok(recentWeeks(today)[4].includes(today), today);
    assert.equal(new Date(`${days[0]}T00:00:00`).getDay(), 1, today);
    for (let i = 1; i < 35; i++) assert.equal(Math.round((Date.parse(`${days[i]}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`)) / 86_400_000), 1);
  }
  assert.equal(recentWeeks('2027-01-01')[0][0], '2026-11-30');
});

test('넘기기: 어느 날에 열어도 앞뒤로 빠지는 날이 없고, 끝까지 가면 최근 5주로 돌아온다', () => {
  for (let i = 0; i < 400; i++) {
    const x = new Date(2027, 0, 1 + i);
    const today = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const back = prevView(null, today);
    assert.ok(`${back}-${lastDay(back)}` >= recentWeeks(today)[0][0] || addYm(back, 1) === today.slice(0, 7), today);
    // 지난달 말일 다음 날이 최근 5주 안에 있다
    const nextDay = new Date(Number(back.slice(0, 4)), Number(back.slice(5)), 1);
    const nd = `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, '0')}-01`;
    if (back !== today.slice(0, 7)) assert.ok(recentWeeks(today)[0][0] <= nd, today);
    assert.equal(nextView(back, today), null, today);
    assert.equal(prevView(back, today), addYm(back, -1));
    assert.equal(nextView(addYm(back, -1), today), back, today);
  }
  assert.equal(nextView(null, '2027-01-01'), null);
});
