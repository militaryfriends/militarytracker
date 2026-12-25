// 사람들이 실제로 칠 말로 음식 찾기(12/25) — 골라 담기의 한 칸 검색과 글로 적기(서버 음식표)를 같이 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toItem, toStaple, type EatData, type EatItem } from '../eatGuide';
import { findKey, stapleKeys } from '../foodFind';
import { bareOfQty, brandKeys, orderBrands, searchEat, type EatIndexRow } from '../eatSearch';
import { textItems, textMeal } from '../../../functions/src/photoMeal';

// 서버 음식표(functions/data)는 __dirname 옆에서 읽는다 — 시험은 ESM 이라 자리를 알려 준다
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const data = JSON.parse(readFileSync('src/data/eatGuide.json', 'utf8')) as EatData;
const ordered = orderBrands(data.brands);
const keys = brandKeys(ordered.map((b) => b.n));
const index: EatIndexRow<EatItem>[] = [
  ...Object.entries(data.staples).map(([k, r]) => ({ prefix: '', it: toStaple(k, r) as EatItem, ...stapleKeys(r[0], r[0]) })),
  ...data.dishes.map((d) => ({ prefix: '', it: toItem(d), nk: findKey(d[0]), name: findKey(d[0]) })),
  ...ordered.flatMap((b) => b.i.map((r) => ({ prefix: b.n, it: toItem(r), nk: findKey(b.n + r[0]), name: findKey(r[0]), low: 'abcx'.includes(r[4]) }))),
];
const find = (q: string) => searchEat(index, keys, q);
const first = (q: string) => { const r = find(q); return ([...r.brandMenus, ...r.foods, ...r.menus][0]?.it.n ?? '').replace(/\s/g, ''); };
const sum = (...lines: string[]) => textMeal(lines).reduce((a, i) => a + i.kcal, 0);
const names = (...lines: string[]) => textMeal(lines).map((i) => i.n);

test('골라 담기 — 줄임말 · 다르게 적는 말 · 양을 붙인 말도 그 음식이 먼저 나온다', () => {
  const pairs: [string, string][] = [
    ['공기밥', '쌀밥'], ['밥 한공기', '쌀밥'], ['햇반', '즉석밥'], ['삼김', '삼각김밥'], ['닭찌', '닭가슴살'], ['닭가슴살 100g', '닭가슴살'],
    ['계란프라이', '계란후라이'], ['달걀후라이', '계란후라이'], ['순댓국', '순대국'], ['닭도리탕', '닭볶음탕'], ['감튀', '감자튀김'], ['콜라제로', '제로콜라'],
  ];
  for (const [q, want] of pairs) assert.equal(first(q), want, q);
  assert.match(first('아아'), /아이스아메리카노/);
  assert.equal(bareOfQty('닭가슴살 200g'), '닭가슴살');
  assert.equal(bareOfQty('비비큐'), null);
});

test('골라 담기 — 버거 세트는 버거를 보여 주고, 하나씩 담으라고 알린다', () => {
  for (const q of ['빅맥 세트', '맥도날드 빅맥 세트', '와퍼셋트', '싸이버거 세트']) assert.equal(find(q).set, true, q);
  assert.equal(first('빅맥 세트'), '빅맥');
  assert.equal(first('와퍼 세트'), '와퍼');
  // 세트 이름이 표에 있으면 그대로
  const own = data.brands.flatMap((b) => b.i).find((r) => /세트$/.test(r[0]));
  if (own) assert.ok(!find(own[0]).set, own[0]);
  assert.ok(!find('치킨 세트').set);
});

test('글로 적기 — 버거 세트에 감자튀김과 콜라가 들어간다. 따로 적은 음료가 있으면 겹치지 않는다', () => {
  assert.deepEqual(names('빅맥 세트'), ['빅맥', '감자튀김', '콜라']);
  assert.ok(sum('빅맥 세트') > sum('빅맥') + 350);
  assert.equal(sum('빅맥 세트 2개'), 2 * sum('빅맥 세트'));
  assert.deepEqual(names('빅맥 세트', '제로콜라'), ['빅맥', '감자튀김', '제로콜라']);
  assert.deepEqual(names('싸이버거 세트', '치즈스틱', '사이다').filter((n) => n === '콜라' || n === '감자튀김'), []);
  assert.deepEqual(names('점심에 와퍼셋트 먹음'), ['와퍼', '감자튀김', '콜라']);
  // 버거가 아닌 세트는 무엇이 딸려 오는지 모른다 — 그대로
  for (const q of ['초밥 세트', '김밥 세트', '치킨 세트']) assert.equal(names(q).length, 1, q);
});

test('글로 적기 — 과자 하나가 몇 배로 적히지 않는다', () => {
  assert.ok(sum('초코파이 1개') > 150 && sum('초코파이 1개') < 200);
  assert.ok(Math.abs(sum('초코파이 2개') - 2 * sum('초코파이')) <= 2);
  assert.ok(sum('새우깡 한봉지') > 430 && sum('새우깡 한봉지') < 490);
  for (const q of ['포카칩', '홈런볼', '꼬북칩', '빼빼로', '프링글스']) assert.ok(sum(q) < 500, `${q} ${sum(q)}`);
  assert.ok(sum('차돌박이') > 500); // 고기는 그대로
});

test('글로 적기 — 자주 치는 이름이 0kcal 로 나오지 않는다', () => {
  for (const q of ['짜파게티', '농심 짜파게티', '까르보불닭', '포카리', '이온음료', '오돌뼈', '게란 2개', '닭가슴쌀 200g', '햇반', '신라면', '감자탕', '마라샹궈', '셀렉스', '프로틴 음료']) {
    assert.ok(textItems(q).every((i) => i.kcal > 0 && !i.miss), q);
  }
});

test('골라 담기 — 재료의 단위("1공기")도 다른 언어로 나온다', () => {
  assert.match(readFileSync('app/eat.tsx', 'utf8'), /\$\{tr\(it\.n\)\} \$\{tr\(it\.label\)\}/);
  const units = [...new Set(Object.values(data.staples).map((r) => String(r[4])))].filter((u) => /[가-힣]/.test(u));
  for (const l of ['en', 'ja', 'zh']) {
    const dict = readFileSync(`src/i18n/${l}/ui.json`, 'utf8');
    const all = [dict, ...['catalog', 'exercises', 'food', 'foods', 'data'].map((f) => { try { return readFileSync(`src/i18n/${l}/${f}.json`, 'utf8'); } catch { return ''; } })].join('');
    for (const u of units) assert.ok(all.includes(`${JSON.stringify(u)}:`), `${l} ${u}`);
  }
});

test('골라 담기 — 연결이 끊겨 못 찾은 것을 "없어요"라고 하지 않는다', () => {
  const eat = readFileSync('app/eat.tsx', 'utf8');
  assert.ok(eat.indexOf('wide.failed ? t(') > 0 && eat.indexOf('wide.failed ? t(') < eat.indexOf("t('찾는 음식이 없어요."));
});
