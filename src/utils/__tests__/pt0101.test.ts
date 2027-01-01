// PT 받는 날(1/1 회원 의견) — 기록 모양 · 주간 횟수 · 다음 운동 고르기 · 물어볼 시각
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EX } from '../../data/exercises';
import { normalizeLog } from '../../services/workoutService';
import type { Plan, PtPart, WorkoutLog } from '../../types';
import { PT_DAY_IDX, fillWeek, normPtWeek, overlap, ptAskTimes, ptDays, ptLog, ptName, ptNext, ptOf, togglePtDay, trained, weekGoalOf } from '../pt';
import { defaultWeek } from '../nudge';
import { doneToday, lastRecordOf, nextDayIdx } from '../stats';
import { nextOf, pickDayOf, todayDayOf } from '../todayDay';

const read = (p: string) => readFileSync(p, 'utf8');
const of = (part: string, n = 3) => EX.filter((e) => e.part === part).slice(0, n).map((e) => e.id);
const day = (name: string, ids: string[]) => ({ id: name, name, focus: name, ids });
const PPL: Plan = { days: [day('푸시', [...of('chest'), ...of('triceps', 2)]), day('풀', [...of('back'), ...of('biceps', 2)]), day('레그', [...of('legs', 5)])], planSrc: 'LOCAL', planReason: '' };
const FULL: Plan = { days: [day('전신 A', [...of('chest', 2), ...of('legs', 2), ...of('back', 2)]), day('전신 B', [...of('shoulders', 2), ...of('legs', 2), ...of('back', 2)])], planSrc: 'LOCAL', planReason: '' };
const pt = (date: string, parts: PtPart[], hard: 1 | 2 | 3 = 2, at = '12:00'): WorkoutLog => ({ id: date, ...ptLog({ userId: 'u', date, createdAt: `${date}T${at}:00.000Z`, info: { parts, hard } }) });
const own = (date: string, plan: Plan, idx: number, at = '10:00'): WorkoutLog => ({
  id: date, userId: 'u', date, dayIdx: idx, dayName: plan.days[idx].name, exercises: plan.days[idx].ids.map((id) => ({ id, sets: 3, volume: 100 })),
  totalSets: 15, totalVolume: 500, durationSec: 3000, createdAt: `${date}T${at}:00.000Z`,
});

test('기록: 서버 규칙 안의 모양이고, 부위만 눌러도 되고, 다시 읽어도 그대로다', () => {
  const l = ptLog({ userId: 'u', date: '2027-01-05', createdAt: '2027-01-05T11:00:00.000Z', info: { parts: ['legs', 'abs'], hard: 3, memo: ' 무릎 ' }, exs: [{ id: of('legs')[0], sets: 4 }] });
  assert.equal(l.dayIdx, PT_DAY_IDX);
  assert.equal(l.dayName, 'PT · 하체 · 복근');
  assert.equal(l.totalSets, 4);
  assert.ok(l.exercises.length >= 1 && l.exercises.length <= 30 && l.dayName.length <= 40);
  const back = normalizeLog('x', JSON.parse(JSON.stringify(l)));
  assert.deepEqual(ptOf(back), { parts: ['legs', 'abs'], hard: 3, memo: '무릎' });
  // 규칙이 아는 칸만 쓴다
  const keys = /function validLog\(d\) \{[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/.exec(read('firestore.rules'))![1];
  for (const k of Object.keys(l)) assert.ok(keys.includes(`'${k}'`), k);
  assert.ok(ptName(['chest', 'back', 'legs', 'shoulders', 'arms', 'abs', 'full']).length <= 40);
  // 깨진 값
  assert.equal(ptOf({ dayIdx: PT_DAY_IDX, exercises: [{ id: 'pt', sets: 0, volume: 0 }] }), undefined);
});

test('PT 날도 운동한 날이고, 이번 주 목표에 PT 수가 더해진다. 유산소는 아니다', () => {
  assert.ok(trained({ dayIdx: PT_DAY_IDX, totalSets: 0 }));
  assert.ok(!trained({ dayIdx: -2, totalSets: 0 }));
  const now = new Date(); const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  assert.ok(doneToday([pt(ymd, ['legs'])]));
  const w = togglePtDay(togglePtDay(null, 2), 5);
  assert.equal(ptDays(w), 2);
  assert.equal(weekGoalOf(3, w), 5);
  assert.equal(weekGoalOf(3, null), 3);
  // 모두 끄면 안 받는 사람
  assert.equal(togglePtDay(togglePtDay(w, 2), 5), null);
  assert.equal(normPtWeek([1, 2]), null);
  // PT 에서 한 종목은 무게가 없어 '지난 기록'으로 쓰지 않는다
  const id = of('legs')[0];
  const withEx: WorkoutLog = { id: 'a', ...ptLog({ userId: 'u', date: '2027-01-05', createdAt: '2027-01-05T11:00:00.000Z', info: { parts: ['legs'], hard: 2 }, exs: [{ id, sets: 4 }] }) };
  assert.equal(lastRecordOf([withEx], id), null);
});

test('다음 운동: 어제 PT 에서 한 부위가 차례면 그날은 한 것으로 치고 다음으로 간다', () => {
  // 월 푸시 · 화 풀 → 차례는 레그. 수 PT 하체 → 목요일은 푸시
  const logs = [pt('2027-01-06', ['legs']), own('2027-01-05', PPL, 1), own('2027-01-04', PPL, 0)];
  assert.equal(nextDayIdx(logs, PPL), 2);
  const r = ptNext(PPL, logs, 2, '2027-01-07');
  assert.deepEqual([r.idx, r.why, r.date], [0, 'done', '2027-01-06']);
  // 프리미엄이 아니면 루틴 순서 그대로
  assert.equal(nextOf(PPL, logs, '2027-01-07').idx, 2);
  assert.equal(nextOf(PPL, logs, '2027-01-07', true).idx, 0);
});

test('다음 운동: 겹치면 피하고, 쉬는 날이 지나면 다시 순서대로. 힘들었으면 하루 더', () => {
  // 차례는 푸시(가슴 · 삼두). PT 에서 가슴 · 등을 했다 → 겹치지 않는 레그
  const plan: Plan = { ...PPL, days: [day('상체', [...of('chest', 2), ...of('back', 2), ...of('shoulders', 2)]), day('레그', of('legs', 5))] };
  const at = (today: string, hard: 1 | 2 | 3) => ptNext(plan, [pt('2027-01-06', ['chest', 'shoulders'], hard), own('2027-01-03', plan, 1)], 0, today);
  // 상체의 2/3 가 겹친다(60% 이상) → 한 것으로 치고 레그로
  assert.deepEqual([at('2027-01-07', 2).idx, at('2027-01-07', 2).why], [1, 'done']);
  // 절반만 겹치면 '한 것'은 아니고 피하기만 한다
  const half = (today: string, hard: 1 | 2 | 3) => ptNext(plan, [pt('2027-01-06', ['chest'], hard), own('2027-01-03', plan, 1)], 0, today);
  assert.equal(overlap(plan.days[0].ids, new Set(['chest'])) < 0.34, true);
  assert.equal(half('2027-01-07', 2).why, null);
  const mid: Plan = { ...plan, days: [day('상체', [...of('chest', 2), ...of('back', 2)]), day('레그', of('legs', 5))] };
  const m = (today: string, hard: 1 | 2 | 3) => ptNext(mid, [pt('2027-01-06', ['chest'], hard), own('2027-01-03', mid, 1)], 0, today);
  assert.deepEqual([m('2027-01-07', 2).idx, m('2027-01-07', 2).why], [1, 'avoid']);
  assert.deepEqual([m('2027-01-08', 2).idx, m('2027-01-08', 2).why], [0, null]);
  assert.deepEqual([m('2027-01-08', 3).idx, m('2027-01-08', 3).why], [1, 'avoid']);
  assert.equal(m('2027-01-09', 3).why, null);
});

test('다음 운동: 어제 혼자 한 부위를 도로 권하지 않고, 전신 PT 뒤에는 쉬라고 한다', () => {
  // 화 푸시(개인) · 수 PT 등 → 목: 차례인 풀은 겹친다. 푸시는 그제, 레그는 안 겹친다
  const logs = [pt('2027-01-06', ['back']), own('2027-01-05', PPL, 0)];
  const r = ptNext(PPL, logs, 1, '2027-01-07');
  assert.equal(PPL.days[r.idx].name, '레그');
  const rest = ptNext(FULL, [pt('2027-01-06', ['full'])], 0, '2027-01-07');
  assert.equal(rest.why, 'rest');
  // PT 기록이 없으면 아무것도 바꾸지 않는다
  assert.deepEqual(ptNext(PPL, [own('2027-01-05', PPL, 0)], 1, '2027-01-06'), { idx: 1, why: null, parts: [], date: null });
});

test('날 고르기: PT 에 맞춘 차례를 두고 원래 순서의 날을 골라도 고른 대로 된다', () => {
  const logs = [pt('2027-01-06', ['legs']), own('2027-01-05', PPL, 1)];
  const on = '2027-01-07';
  const picked = pickDayOf(2, PPL, logs, on, true);
  assert.ok(picked);
  assert.equal(todayDayOf({ plan: PPL, logs, pickedDay: picked, ptSmart: true }, on).idx, 2);
  assert.equal(todayDayOf({ plan: PPL, logs, ptSmart: true }, on).idx, 0);
  assert.equal(pickDayOf(0, PPL, logs, on, true), null);
});

test('개인운동 요일을 정한 적이 없으면 PT 날을 비켜 같은 수만큼 고른다', () => {
  const base = defaultWeek(3, 18); // 월 · 수 · 금
  const pt = togglePtDay(togglePtDay(null, 1), 4); // PT 월 · 목
  const w = fillWeek(base, pt, 18);
  assert.equal(ptDays(w), 3);
  for (const d of [1, 4]) assert.equal(w[d], null);
  assert.deepEqual(fillWeek(base, null, 18), base);
  // 비킬 날이 없으면 되는 만큼만
  let all: (number | null)[] | null = null;
  for (let d = 0; d < 6; d++) all = togglePtDay(all, d);
  assert.equal(ptDays(fillWeek(base, all, 18)), 1);
});

test('물어볼 시각: PT 시작 1시간 뒤, 이미 적은 날은 빼고 7일 치', () => {
  const now = new Date(2027, 0, 4, 9, 0).getTime(); // 월요일
  const week = togglePtDay(togglePtDay(null, 2, 19), 5, 7);
  const at = ptAskTimes(week, [], now);
  assert.deepEqual(at.map((d) => [d.getDay(), d.getHours(), d.getMinutes()]), [[2, 20, 5], [5, 8, 5]]);
  assert.equal(ptAskTimes(week, ['2027-01-05'], now).length, 1);
  assert.equal(ptAskTimes(null, [], now).length, 0);
});

test('화면: 온보딩은 질문을 늘리지 않고, 고치기는 운동 횟수를 두 번 세지 않는다', () => {
  assert.doesNotMatch(read('src/components/onboard/flowPath.ts'), /'pt'/);
  const q = read('src/components/onboard/questionSteps.tsx');
  assert.match(q, /PT도 받고 있어요/);
  assert.match(read('src/components/onboard/OnboardFlow.tsx'), /setPtWeek\(d\.ptWeek\)/);
  const save = read('src/services/ptSave.ts');
  assert.match(save, /if \(!o\.was \|\| o\.was\.id\?\.startsWith\('local-'\)\) return \(await persistLog/);
  assert.match(save, /addLog\(await saveWorkoutLog\(log\)\)/);
  assert.match(read('src/services/reminders.ts'), /TAP_ROUTES = \['\/tabs\/home', '\/pt'/);
});
