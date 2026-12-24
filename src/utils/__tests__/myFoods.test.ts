import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MY_FOOD_MAX, cleanFood, foodItem, labelDoubts, liveFoods, makeRecipe, matchMyFood, mergeFoods, newFoodId, numText, perPiece, recipePer, sameFoods, type MyFood } from '../myFoods';
import { toMealItems } from '../eatGuide';
import { toReused } from '../mealReuse';
import type { MealEntryItem } from '../../types';

const at = (n: number) => new Date(Date.UTC(2026, 11, 25, 0, 0, n)).toISOString();
const F = (id: string, n: string, kcal: number, p: number, sec = 0, more: Partial<MyFood> = {}): MyFood => ({ id, n, u: '개', kcal, p, src: 'manual', at: at(sec), ...more });
const part = (n: string, q: number, u: string, kcal: number, p: number, x?: MealEntryItem['x'], xe?: string[]): MealEntryItem => ({ n, q, u, kcal, p, k1: kcal / q, p1: p / q, ...(x ? { x } : {}), ...(xe ? { xe } : {}) });

test('100g당 표 → 1개 값: 300g 한 봉지', () => {
  const v = perPiece({ basis: 100, unitG: 300, kcal: 250, p: 8, x: { c: 40, f: 6.5, na: 480 } });
  assert.deepEqual(v, { kcal: 750, p: 24, g: 300, x: { c: 120, f: 19.5, na: 1440 } });
  // 기준량만 적으면 그만큼이 1개 · 아무것도 안 적으면 통째 값
  assert.deepEqual(perPiece({ basis: 45, kcal: 200, p: 15 }), { kcal: 200, p: 15, g: 45 });
  assert.deepEqual(perPiece({ kcal: 200, p: 15 }), { kcal: 200, p: 15 });
  // 1개 무게가 기준량보다 작아도(30g 스쿱) 맞게 줄어든다. 모르는 성분은 열쇠가 없다
  const s = perPiece({ basis: 100, unitG: 30, kcal: 400, p: 80, x: {} });
  assert.equal(s.kcal, 120); assert.equal(s.p, 24); assert.equal('x' in s, false);
});

test('옮겨 적은 숫자가 서로 안 맞으면 한 번 더 보라고 한다', () => {
  assert.deepEqual(labelDoubts({ kcal: 250, p: 8, x: { c: 40, f: 6.5, su: 10, sf: 2 }, basis: 100 }), []);
  assert.deepEqual(labelDoubts({ kcal: 520, p: 8, x: { c: 40, f: 6.5 } }), ['energy']);
  assert.deepEqual(labelDoubts({ kcal: 250, p: 8, x: { c: 10, f: 19.8, su: 40, sf: 2 } }).includes('sugar'), true);
  assert.deepEqual(labelDoubts({ kcal: 250, p: 8, x: { c: 40, f: 6.5, sf: 9 } }), ['satfat']);
  assert.equal(labelDoubts({ kcal: 400, p: 60, x: { c: 40, f: 10 }, basis: 100 }).includes('huge'), true);
  // 식이섬유가 많은 단백질바 — 틀렸다고 하지 않는다
  assert.deepEqual(labelDoubts({ kcal: 190, p: 20, x: { c: 25, f: 7, fb: 15 } }), []);
  // 탄수화물 · 지방을 안 적었으면 견주지 않는다
  assert.deepEqual(labelDoubts({ kcal: 999, p: 1 }), []);
});

test('레시피 — 재료 합 ÷ 인분, 하나라도 모르는 성분은 비운다', () => {
  const parts = [
    part('돼지고기', 200, 'g', 480, 40, { c: 0, f: 0.17, na: 0.6 }),
    part('김치', 200, 'g', 40, 4, { c: 0.04, na: 6 }, ['na']),
    part('두부', 150, 'g', 146, 15, { c: 0.03, f: 0.05, na: 0.1 }),
  ];
  const r = recipePer(parts, 2);
  assert.equal(r.kcal, 333); assert.equal(r.p, 29.5); assert.equal(r.g, 275);
  assert.equal(r.x!.na, (200 * 0.6 + 200 * 6 + 150 * 0.1) / 2);
  assert.deepEqual(r.xe, ['na']);
  assert.equal(r.x!.f, undefined); // 김치의 지방을 모른다 — 0 으로 치지 않는다
  // 10kcal 아래 재료(물 · 간장 조금)는 값이 없어도 된다
  assert.ok(recipePer([...parts.map((x) => ({ ...x, x: { f: 0.1 } })), part('물', 500, 'ml', 0, 0)], 1).x!.f != null);
  // 개수 재료가 섞이면 무게는 모른다
  assert.equal(recipePer([part('계란', 2, '개', 144, 12), part('밥', 210, 'g', 310, 6)], 1).g, undefined);
});

test('레시피 저장 → 다시 읽기 → 기록 한 줄까지 값이 같다', () => {
  const m = makeRecipe('  엄마   김치찌개 ', [part('김치', 200, 'g', 40, 4), part('돼지고기', 200, 'g', 480, 40)], 2, 'fabc12', at(1))!;
  assert.equal(m.n, '엄마 김치찌개'); assert.equal(m.u, '인분'); assert.equal(m.kcal, 260);
  const back = cleanFood(JSON.parse(JSON.stringify(m)))!;
  assert.deepEqual(back, m);
  assert.deepEqual(foodItem(back, 1.5), { n: '엄마 김치찌개', q: 1.5, u: '인분', kcal: 390, p: 33, k1: 260, p1: 22, sure: 'high' });
  // 골라 담기 → 기록: 두 번 담으면 2인분
  assert.equal(toMealItems([{ it: toReused(foodItem(back)), q: 2 }])[0].kcal, 520);
  assert.equal(makeRecipe('빈 것', [], 1, 'fabc12', at(1)), null);
  assert.equal(makeRecipe('', [part('김치', 200, 'g', 40, 4)], 1, 'fabc12', at(1)), null);
});

test('Firestore 에 올릴 꼴 — undefined 가 없다', () => {
  const m = makeRecipe('국', [part('무', 100, 'g', 20, 1)], 1, 'fabc12', at(1))!;
  const walk = (v: unknown): void => { assert.notEqual(v, undefined); if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(m); walk(cleanFood(F('fzzzz1', '바', 200, 20))); walk(cleanFood({ id: 'fzzzz1', at: at(1), del: true }));
});

test('두 기기 합치기 — 나중에 고친 쪽 · 지운 것은 되살아나지 않는다', () => {
  const a = F('faaaa1', '바', 200, 20, 1), a2 = F('faaaa1', '바(고침)', 210, 20, 5), b = F('fbbbb1', '국', 100, 5, 2);
  assert.deepEqual(mergeFoods([a, b], [a2]).map((f) => f.n), ['바(고침)', '국']);
  assert.deepEqual(liveFoods(mergeFoods([a2, b], [{ id: 'faaaa1', at: at(9), del: true }])).map((f) => f.n), ['국']);
  // 지운 뒤에 옛 사본이 와도 그대로
  assert.equal(liveFoods(mergeFoods([{ id: 'faaaa1', at: at(9), del: true }], [a2])).length, 0);
  // 순서를 바꿔 합쳐도 같다
  assert.equal(sameFoods(mergeFoods([a, b], [a2]), mergeFoods([a2], [b, a])), true);
  const many = Array.from({ length: 130 }, (_, i) => F(`fm${String(i).padStart(4, '0')}`, `음식${i}`, 100, 5, i));
  assert.equal(liveFoods(mergeFoods(many, [])).length, MY_FOOD_MAX);
  assert.equal(mergeFoods([null, 3, { id: 'x' }, { ...a, kcal: NaN }], []).length, 0);
});

test('글로 적기 — 이름이 통째로 같을 때만 내 음식', () => {
  const foods = [F('faaaa1', '엄마 김치찌개', 260, 22, 1, { u: '인분' }), F('fbbbb1', '프로틴 바', 200, 20, 2)];
  assert.equal(matchMyFood('엄마김치찌개', foods)!.kcal, 260);
  assert.equal(matchMyFood('엄마 김치찌개 2인분', foods)!.kcal, 520);
  assert.equal(matchMyFood('프로틴바 반 개', foods)!.q, 0.5);
  assert.equal(matchMyFood('프로틴 바 두 개', foods)!.kcal, 400);
  assert.equal(matchMyFood('김치찌개', foods), null);
  assert.equal(matchMyFood('프로틴 바 초코맛', foods), null);
  assert.equal(matchMyFood('프로틴 바 80', foods), null);
  assert.equal(matchMyFood('', foods), null);
  assert.equal(matchMyFood('프로틴 바', [{ ...foods[1], del: true }]), null);
});

test('칸의 글자 · id', () => {
  assert.equal(numText('1,250'), 1250); assert.equal(numText(' '), undefined); assert.ok(Number.isNaN(numText('1.2.3')));
  assert.ok(cleanFood(F(newFoodId(), 'x', 1, 1)));
});
