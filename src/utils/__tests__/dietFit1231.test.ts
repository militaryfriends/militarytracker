/** 짜 준 식단 옆 숫자 = 그대로 먹었을 때 기록되는 값(12/31, 10명 시뮬레이션: 목표 1,730 인데 2,369 가 기록됐다) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fitMeal } from '../../../functions/src/dietFit';
import { textMeal } from '../../../functions/src/photoMeal';
import { splitFoods } from '../mealText';

// 서버 음식표(functions/data)는 __dirname 옆에서 읽는다 — 시험은 ESM 이라 자리를 알려 준다
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');

/** 서버 bodyProject.mealTargets 와 같은 나누기(그 파일은 firebase 를 불러와 시험에서 못 연다) */
const mealTargets = (kcal: number, protein: number) => ([['아침', 0.25], ['점심', 0.35], ['저녁', 0.3], ['간식', 0.1]] as const)
  .map(([t, r]) => ({ t, kcal: Math.round((kcal * r) / 10) * 10, protein: Math.round(protein * r) }));

const DAYS: { kcal: number; p: number; store?: boolean; m: string[] }[] = [
  { kcal: 1730, p: 128, m: ['달걀 3개 (프라이 또는 찜), 두부 100g, 현미밥 150g, 우유 200ml', '닭가슴살 180g (구이), 달걀 1개, 현미밥 200g, 시금치나물 100g', '소고기 우둔 150g (구이), 두부 100g, 현미밥 150g, 채소 샐러드 100g', '두유 250ml, 삶은 달걀 1개'] },
  { kcal: 2960, p: 110, store: true, m: ['삶은 달걀 3개 · 참치마요 삼각김밥 1개 · 저지방 우유 200ml', '제육볶음 도시락 1개 · 닭가슴살 스테이크 100g 1팩 · 참치마요 삼각김밥 1개 · 바나나 1개', '불고기 도시락 1개 · 삶은 달걀 2개 · 저지방 우유 200ml', '단백질 음료 1병(250ml) · 바나나 1개'] },
  { kcal: 1820, p: 156, store: true, m: ['플레인 닭가슴살 150g, 삶은 달걀 2개, 저지방 우유 200ml', '플레인 닭가슴살 120g, 삶은 달걀 2개, 단백질 우유 250ml 1병, 바나나 1개, 샐러드 1팩', '플레인 닭가슴살 150g, 그릭요거트 1개, 삶은 달걀 1개, 참치마요 삼각김밥 1개', '삶은 달걀 2개, 두유 190ml 1팩'] },
];
const eaten = (m: string) => Math.round(textMeal(splitFoods(m)).reduce((a, b) => a + b.kcal, 0));

test('하루 합이 목표의 7% 안이고, 적힌 숫자가 기록될 숫자와 같다', () => {
  for (const d of DAYS) {
    const T = mealTargets(d.kcal, d.p);
    const out = d.m.map((m, i) => fitMeal(m, T[i], { store: d.store }));
    const sum = out.reduce((a, x) => a + eaten(x.m), 0);
    assert.ok(Math.abs(sum / d.kcal - 1) <= 0.07, `${d.kcal} → ${sum} · ${out.map((x) => x.m).join(' / ')}`);
    for (const x of out) { assert.equal(x.kcal, eaten(x.m), x.m); assert.match(x.k, new RegExp(`^약 ${x.kcal}kcal · 단백질 \\d+g$`)); assert.doesNotMatch(x.m, /도시락 [2-9]개/); }
  }
});

test('전부 표에 없거나 다른 말이면 글을 건드리지 않고 목표라고 적는다', () => {
  const t = mealTargets(2000, 120)[1];
  assert.equal(fitMeal('듣도보도못한무언가 1개, 현미밥 150g', t, { fill: false }).m, '듣도보도못한무언가 1개, 현미밥 150g');
  const r = fitMeal('듣도보도못한무언가 1개', t);
  assert.equal(r.m, '듣도보도못한무언가 1개');
  assert.equal(r.k, `목표 ${t.kcal}kcal · 단백질 ${t.protein}g`);
});

test('더하는 음식도 못 먹는 음식은 피한다', () => {
  const t = mealTargets(3000, 120)[1];
  assert.doesNotMatch(fitMeal('닭가슴살 100g', t, { avoid: /아몬드|견과|바나나/ }).m, /아몬드|바나나/);
});
