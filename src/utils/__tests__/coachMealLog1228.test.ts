/** 코치 식단 카드 → 식단 기록(12/28) — 카드에 보인 칼로리와 기록이 같아야 한다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachMealItems, coachMealSlot } from '../coachMealLog';

test('끼니 — 네 끼는 그대로, 운동 전후는 간식, 모르면 지금 끼니', () => {
  for (const t of ['아침', '점심', '저녁', '간식']) assert.equal(coachMealSlot(t, '저녁'), t);
  assert.equal(coachMealSlot('운동 전', '저녁'), '간식');
  assert.equal(coachMealSlot('운동 후', '아침'), '간식');
  assert.equal(coachMealSlot('식단', '점심'), '점심');
});

test('음식 — 양 · 칼로리 · 단백질은 카드 그대로, 단위당 값을 채운다', () => {
  const [a, b] = coachMealItems([
    { n: '현미밥', q: 200, u: 'g', kcal: 304, p: 6 },
    { n: '두부김치', q: 1, u: '개', kcal: 250, p: 14, approx: true },
  ]);
  assert.equal(a.kcal, 304);
  assert.equal(a.p, 6);
  assert.equal(Math.round(a.k1 * a.q), 304);
  assert.equal(a.approx, undefined);
  assert.equal(b.approx, true);
});

test('말이 안 되는 줄은 빼고, 한 끼 한도를 넘지 않는다', () => {
  assert.deepEqual(coachMealItems([{ n: ' ', q: 1, u: 'g', kcal: 1, p: 0 }, { n: '밥', q: 0, u: 'g', kcal: 1, p: 0 }]), []);
  assert.ok(coachMealItems(Array.from({ length: 30 }, (_, i) => ({ n: `음식${i}`, q: 1, u: '개', kcal: 10, p: 1 }))).length <= 12);
});
