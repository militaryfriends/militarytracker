/** 식단 엣지 점검(2026-12-25) — 기록 합치기 · 자정 · 글 나누기 · 숫자 칸 · 주 평균 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { MealEntryItem, MealRecord } from '../../types';
import { MEAL_KEEP_MAX, MEAL_READ_MAX, MEAL_SAVED_MAX, mergeMeals, putMeal, savedMeals } from '../mealMerge';
import { mealTooBig, readNum, splitFoods } from '../mealText';
import { weekOf } from '../nutrition';
import { numText } from '../myFoods';
import { calcBodyStats } from '../body';
import { manualMealItem } from '../barcodeItem';

const it = (n: string, kcal = 100, p = 5): MealEntryItem => ({ n, q: 1, u: '개', kcal, p, k1: kcal, p1: p });
const M = (at: string, over: Partial<MealRecord> = {}): MealRecord => ({ userId: 'u', date: at.slice(0, 10), createdAt: at, t: '점심', items: [it('밥')], kcal: 100, p: 5, lo: 80, hi: 120, src: 'manual', ...over });
const day = (n: number, h = 3) => new Date(Date.UTC(2026, 11, 25 - n, h)).toISOString();
const none = { saves: new Map<string, MealRecord>(), dels: new Set<string>() };

test('하나 적어도 지난 날 기록이 남는다 — 읽은 240건이 80건으로 줄지 않는다', () => {
  assert.ok(MEAL_KEEP_MAX > MEAL_READ_MAX);
  const list = Array.from({ length: MEAL_READ_MAX }, (_, i) => M(new Date(Date.UTC(2026, 11, 25) - i * 3 * 3600_000).toISOString()));
  const next = putMeal(list, M('2026-12-25T05:00:00.000Z'));
  assert.equal(next.length, MEAL_READ_MAX + 1);
  assert.equal(next[next.length - 1].createdAt, list[list.length - 1].createdAt);
});

test('지난 날을 채워도 시각 순서 — 같은 끼니는 갈아끼운다', () => {
  const next = putMeal([M(day(0)), M(day(2))], M(day(1)));
  assert.deepEqual(next.map((m) => m.createdAt), [day(0), day(1), day(2)]);
  assert.equal(putMeal(next, M(day(1), { kcal: 999 })).filter((m) => m.createdAt === day(1))[0].kcal, 999);
  assert.equal(putMeal(next, M(day(1), { kcal: 999 })).length, 3);
});

test('저장본에서 잘라 냈으면 다시 켤 때 바로 서버를 읽는다', () => {
  const list = Array.from({ length: MEAL_SAVED_MAX + 1 }, (_, i) => M(new Date(Date.UTC(2026, 11, 25) - i * 3600_000).toISOString()));
  assert.deepEqual([savedMeals(list, 1234).meals.length, savedMeals(list, 1234).mealsAt], [MEAL_SAVED_MAX, 0]);
  assert.equal(savedMeals(list.slice(0, 10), 1234).mealsAt, 1234);
});

test('다른 기기에서 지운 끼니는 가장 최근 것이라도 사라진다', () => {
  const a = M(day(1)), b = M(day(0));
  assert.deepEqual(mergeMeals('u', [a], [b, a], [b, a], none).map((m) => m.createdAt), [a.createdAt]);
});

test('오프라인에서 고친 기록은 서버의 옛 값에 덮이지 않는다 · 지우기 대기는 되살아나지 않는다', () => {
  const old = M(day(1), { kcal: 100 }), mine = M(day(1), { kcal: 700 }), gone = M(day(2));
  const out = mergeMeals('u', [old, gone], [mine], [mine], { saves: new Map([[mine.createdAt, mine]]), dels: new Set([gone.createdAt]) });
  assert.deepEqual(out.map((m) => m.kcal), [700]);
});

test('서버를 읽는 사이 적은 것 · 고친 것 · 지운 것이 살아 있다', () => {
  const a = M(day(1)), b = M(day(2)), late = M(day(3)); // late = 지난 날에 채운 기록(가장 최근 시각이 아니다)
  const fixed = M(day(1), { kcal: 555 });
  const out = mergeMeals('u', [a, b], [a, b], [fixed, late], none);
  assert.deepEqual(out.map((m) => [m.createdAt, m.kcal]), [[a.createdAt, 555], [late.createdAt, 100]]);
  // 다른 계정의 기록은 섞이지 않는다
  assert.equal(mergeMeals('u', [], [], [M(day(0), { userId: 'other' })], none).length, 0);
});

test('글 나누기 — 숫자 속 쉼표 · 괄호 속은 나누지 않는다', () => {
  assert.deepEqual(splitFoods('우유 1,000ml, 계란 2개'), ['우유 1000ml', '계란 2개']);
  assert.deepEqual(splitFoods('우유 1,5L'), ['우유 1.5L']);
  assert.deepEqual(splitFoods('편의점 도시락(닭 · 제육), 우유'), ['편의점 도시락(닭 · 제육)', '우유']);
  assert.deepEqual(splitFoods('샐러드 (토마토, 양상추) + 계란'), ['샐러드 (토마토, 양상추)', '계란']);
  // 닫지 않은 괄호는 괄호로 보지 않는다
  assert.deepEqual(splitFoods('밥(현미, 국, 김치'), ['밥(현미', '국', '김치']);
  assert.deepEqual(splitFoods('밥 그리고 국 하고 김치 및 계란'), ['밥', '국', '김치', '계란']);
  assert.deepEqual(splitFoods('밥\n국\r\n김치、계란，우유'), ['밥', '국', '김치', '계란', '우유']);
  assert.deepEqual(splitFoods(' , · ... '), []);
  // 13번째부터 말없이 빼지 않는다 — 화면이 알린다
  assert.equal(splitFoods(Array.from({ length: 15 }, (_, i) => `음식${i}`).join(',')).length, 15);
});

test('숫자 칸 — 소수점 쉼표 · 천 단위 · 전각', () => {
  assert.equal(readNum('0,5'), 0.5); assert.equal(readNum('1,200'), 1200); assert.equal(readNum('１５０'), 150);
  assert.equal(readNum('150g'), 150); assert.equal(readNum('12.'), 12); assert.equal(readNum(''), undefined); assert.equal(readNum('g'), undefined);
  assert.ok(Number.isNaN(readNum('1.2.3')));
  assert.equal(numText('0,5'), 0.5); assert.equal(numText('1,250'), 1250); assert.ok(Number.isNaN(numText('열')));
});

test('한 끼 한도 — 서버 규칙과 같은 값', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /d\.kcal < 20000/); assert.match(rules, /d\.p < 2000/); assert.match(rules, /d\.items\.size\(\) <= 12/);
  assert.equal(mealTooBig([it('x', 9999), it('y', 9999)]), false);
  assert.equal(mealTooBig([it('x', 9999), it('y', 9999), it('z', 2)]), true);
  assert.equal(mealTooBig([it('x', 1, 1999)]), false); assert.equal(mealTooBig([it('x', 1, 2000)]), true);
});

test('7일 평균 — 아직 다 적지 않은 오늘은 빼고, 지난 기록이 없으면 오늘 것이라도', () => {
  const m = (date: string) => M(`${date}T03:00:00.000Z`, { date });
  const w = weekOf([m('2026-12-25'), m('2026-12-24'), m('2026-12-18'), m('2026-12-17')], 'u', '2026-12-25', '2026-12-25');
  assert.deepEqual([w.logged, w.upToYesterday], [2, true]);
  const only = weekOf([m('2026-12-25')], 'u', '2026-12-25', '2026-12-25');
  assert.deepEqual([only.logged, only.upToYesterday], [1, false]);
  // 지난 날을 보고 있으면 그날까지 7일
  assert.deepEqual([weekOf([m('2026-12-24'), m('2026-12-18')], 'u', '2026-12-24', '2026-12-25').logged], [2]);
});

test('화면 — 자정 · 기록하기 앞의 찾기 · 나가기 묻기', () => {
  const diet = readFileSync('app/tabs/diet.tsx', 'utf8');
  assert.match(diet, /const date = pickedDate \?\? today;/);
  const ed = readFileSync('src/components/meal/MealEditor.tsx', 'utf8');
  assert.match(ed, /void settle\(\)\.then\(\(ok\) => \{ if \(ok\) checkSave\(\); \}\)/);
  assert.match(ed, /if \(mealTooBig\(rows\)\)/);
  const eat = readFileSync('app/eat.tsx', 'utf8');
  assert.match(eat, /useLeaveGuard\(tray\.length > 0/); assert.match(eat, /leave\(\);\s+goBack\(\);/);
  assert.match(eat, /sameSlotYesterday\(mine, slot, logDate\)/);
  for (const f of ['app/my-food.tsx', 'app/meal.tsx']) assert.match(readFileSync(f, 'utf8'), /leave\(\);\s+goBack\(\);/);
});

test('저체중이 감량을 골라도 고른 대로 계산하고, 권하지 않는다는 표시만 붙인다(대표: 유저 바람대로)', () => {
  const P = (over: object) => ({ sex: 'male', age: '21', height: '175', weight: '75', goal: 'cut', env: 'gym', days: 3, level: 2, food: 'self', allergy: '', ...over }) as never;
  const thin = calcBodyStats(P({ height: '170', weight: '45' }), [], null)!;
  assert.ok(Number(thin.kcal) < Number(thin.tdee), `${thin.kcal} / ${thin.tdee}`);
  assert.equal(thin.thinCut, true);
  assert.match(thin.tagline, /감량/);
  const ok = calcBodyStats(P({}), [], null)!;
  assert.ok(Number(ok.kcal) < Number(ok.tdee));
  assert.equal(ok.thinCut, undefined);
  assert.equal(calcBodyStats(P({ height: '170', weight: '45', goal: 'bulk' }), [], null)!.thinCut, undefined);
  assert.match(readFileSync('src/components/meal/GoalCard.tsx', 'utf8'), /st\.thinCut \?/);
});

test('포장지 값 직접 적기 — 소수점 쉼표가 10배가 되지 않는다', () => {
  assert.equal(manualMealItem('바', '180', '12,5')!.p, 13);
  assert.equal(manualMealItem('바', '1,200', '')!.kcal, 1200);
  assert.equal(manualMealItem('바', '', '3'), null);
});
