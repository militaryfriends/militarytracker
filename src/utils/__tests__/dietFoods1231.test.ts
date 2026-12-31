/** AI 가 식단에 쓰는 음식 목록(12/31) — 전부 음식표로 재지고, 못 먹는 음식은 숨은 재료까지 빠진다 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { dietDishes, dietFoods, foodRules } from '../../../functions/src/dietFoods';
import { fitMeal, plainItem } from '../../../functions/src/dietFit';
import { allergyRegex } from '../allergy';
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const names = (env: string, al = '') => dietFoods(env, allergyRegex(al)).flatMap((g) => g.list);

test('목록의 음식은 하나도 빠짐없이 음식표로 재진다', () => {
  assert.equal(names('집밥').length, 7 + 14 + 6 + 9 + 10);
  assert.equal(names('편의점').length, 9 + 6 + 5 + 6);
  assert.equal(names('외식').length, 19 + 9 + 12);
  for (const env of ['집밥', '편의점', '외식']) for (const f of names(env)) assert.match(f, /^.+ \d+(g|ml|개|장|줄|그릇|인분|스쿱)\([1-9]\d*kcal·단\d+g\)$/, f);
});

test('못 먹는 음식은 이름에 안 보여도 뺀다', () => {
  const none = (al: string, re: RegExp) => { for (const env of ['집밥', '자취 요리', '편의점', '외식']) for (const f of names(env, al)) assert.doesNotMatch(f, re, `${al} · ${env} · ${f}`); };
  none('유제품', /우유|요거트|치즈|프로틴|단백질 음료|샌드위치|샐러드/);
  none('계란', /달걀|마요|샌드위치|김밥|도시락|비빔밥|초밥/);
  none('견과류', /아몬드|호두|견과|프로틴바|포케/);
  none('갑각류', /새우|초밥|돼지국밥|^김치/);
  none('돼지고기', /제육|돼지|보쌈|김치찌개/);
  for (const env of ['집밥', '편의점', '외식']) for (const al of ['유제품', '계란', '견과류, 달걀', '밀', '콩', '유제품, 계란, 견과류']) assert.ok(names(env, al).length >= 8, `${env} ${al} ${names(env, al).length}`);
});

test('설명을 걷어 내고 첫 번째 음식만 읽는다', () => {
  assert.equal(plainItem('닭가슴살 도시락 1개(닭가슴살 200g 기준)'), '닭가슴살 도시락 1개');
  assert.equal(plainItem('단백질 음료 1병(단백질 15g 이상) 또는 치즈 스틱 2개'), '단백질 음료 1병');
  assert.equal(plainItem('우유 한 팩(200ml)'), '우유 한 팩(200ml)');
  assert.equal(plainItem('현미밥 150g'), '현미밥 150g');
});

test('재지 못하는 음식은 빼고 남은 것으로 목표를 채운다', () => {
  const r = fitMeal('듣도보도못한무언가 1개, 현미밥 150g, 닭가슴살 100g', { t: '점심', kcal: 600, protein: 40 });
  assert.doesNotMatch(r.m, /듣도/);
  assert.ok(r.kcal != null && Math.abs(r.kcal / 600 - 1) <= 0.1, r.k);
  assert.doesNotMatch(fitMeal('두부 100g, 사과 1개', { t: '저녁', kcal: 700, protein: 30 }).m, /사과 [3-9]개/);
});

test('지시문에는 고를 음식과 쓰는 꼴이 있다', () => {
  const t = foodRules('편의점').join('\n');
  assert.match(t, /아래 목록에서만/); assert.match(t, /삼각김밥 1개\(\d+kcal/); assert.doesNotMatch(t, /된장찌개/);
});

test('한 그릇이 목표보다 크면 맞는 그릇으로 바꾸고, 너무 큰 것은 처음부터 안 보여 준다', () => {
  const o = { dishes: dietDishes('외식'), avoid: null };
  for (const [m, kcal] of [['회덮밥 1그릇', 420], ['제육덮밥 1그릇', 720], ['돼지국밥 1그릇', 610]] as const) {
    const r = fitMeal(m, { t: '점심', kcal, protein: 35 }, o);
    assert.ok(r.kcal != null && Math.abs(r.kcal / kcal - 1) <= 0.15, `${m} ${kcal} → ${r.m} ${r.k}`);
  }
  assert.ok(!dietDishes('외식', allergyRegex('계란')).some((f) => /비빔밥|초밥/.test(f)));
  assert.doesNotMatch(dietFoods('외식', null, 510).flatMap((g) => g.list).join(), /회덮밥|돼지국밥|제육덮밥/);
});

test('양 뒤에 적은 조리법은 음식으로 세지 않는다', async () => {
  const { textMeal } = await import('../../../functions/src/photoMeal');
  const one = (q: string) => { const r = textMeal([q]); assert.equal(r.length, 1, `${q}: ${r.map((x) => x.n)}`); return r[0]; };
  assert.equal(one('닭가슴살 150g 구이').kcal, 219); assert.ok(one('두부 80g 구이').kcal < 100); assert.equal(one('고등어 100g 구이').n, '고등어구이');
  assert.ok(one('소고기 살코기 120g 구이').kcal > 120); assert.ok(one('생선 100g 조림').kcal > 50); assert.ok(one('계란 2개 프라이').kcal < 260);
  assert.equal(one('구이 1인분').q, 200); assert.equal(one('김말이 2개').q, 70); assert.ok(one('불짬뽕').kcal < 1100);
});
