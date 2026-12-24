// 골라 담기의 한 칸 검색(12/25) — 실제 표(src/data/eatGuide.json)로 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toItem, toStaple, type EatData, type EatItem } from '../eatGuide';
import { findKey, stapleKeys } from '../foodFind';
import { BRAND_ALIAS, brandKeys, orderBrands, searchEat, splitBrand, type EatIndexRow } from '../eatSearch';

const data = JSON.parse(readFileSync('src/data/eatGuide.json', 'utf8')) as EatData;
const ordered = orderBrands(data.brands);
const keys = brandKeys(ordered.map((b) => b.n));
const index: EatIndexRow<EatItem>[] = [
  ...Object.entries(data.staples).map(([k, r]) => ({ prefix: '', it: toStaple(k, r) as EatItem, ...stapleKeys(r[0], r[0] === '삶은 계란' ? 'Boiled egg' : r[0]) })),
  ...data.dishes.map((d) => ({ prefix: '', it: toItem(d), nk: findKey(d[0]), name: findKey(d[0]) })),
  ...ordered.flatMap((b) => b.i.map((r) => ({ prefix: b.n, it: toItem(r), nk: findKey(b.n + r[0]), name: findKey(r[0]), low: 'abcx'.includes(r[4]) }))),
];
const find = (q: string) => searchEat(index, keys, q);
const count = (n: string) => data.brands.find((b) => b.n === n)!.i.length;

test('브랜드 이름을 치면 그 브랜드의 메뉴가 전부 나온다', () => {
  for (const n of ['맥도날드', '버거킹', '지정환피자', '스타벅스', '한솥도시락']) {
    const r = find(n);
    assert.equal(r.brand, n);
    assert.equal(r.brandMenus.length, count(n), n);
  }
});

test('이어 적으면 그 브랜드 안에서 좁힌다 — 붙여 써도, 낱말을 띄어도', () => {
  const cola = find('맥도날드 콜라');
  assert.equal(cola.brand, '맥도날드');
  assert.ok(cola.brandMenus.length >= 1 && cola.brandMenus.length < 20);
  assert.ok(cola.brandMenus.every((x) => x.name.includes('콜라')));
  assert.ok(find('맥도날드빅맥').brandMenus.some((x) => x.it.n.includes('빅맥')));
  assert.ok(find('맥도날드 콜라 라지').brandMenus.every((x) => x.name.includes('콜라') && x.name.includes('라지')));
  assert.ok(find('맥도날드 콜라 라지').brandMenus.length >= 1);
});

test('줄임말 · 덜 적은 이름 · 영어 이름으로도 브랜드를 찾는다', () => {
  const pairs: [string, string][] = [
    ['맥날', '맥도날드'], ['맥도', '맥도날드'], ['스벅', '스타벅스'], ['맘터', '맘스터치'], ['롯리', '롯데리아'], ['써브웨이', '서브웨이'],
    ['메가커피', '메가MGC커피'], ['메가 커피', '메가MGC커피'], ['bbq', '비비큐'], ['베라', '배스킨라빈스'], ['파바', '파리바게뜨'], ['한솥', '한솥도시락'],
    ['starbucks', '스타벅스'], ['Burger King', '버거킹'], ['bhc', 'BHC'], ['kfc', 'KFC'],
  ];
  for (const [q, n] of pairs) assert.equal(find(q).brand, n, q);
  assert.ok(find('스벅 아메리카노').brandMenus.length >= 1);
  assert.ok(find('메가 커피 아메리카노').brandMenus.every((x) => x.name.includes('아메리카노')));
});

test('이름이 겹치는 브랜드가 여럿이면 고르게 하고, 메뉴는 이름으로 찾는다', () => {
  const r = find('버거');
  assert.equal(r.brand, null);
  assert.ok(r.brands.includes('버거킹') && r.brands.includes('뉴욕버거'));
  // 브랜드 이름에만 '버거'가 든 메뉴(버거킹 콜라)는 나오지 않는다
  assert.ok(r.menus.length > 0 && r.menus.every((x) => x.name.includes('버거')));
  assert.ok(!r.menus.slice(0, 20).some((x) => x.low)); // 추가 토핑('버거패티')은 뒤로
});

test('음식 이름 — 똑같은 것이 맨 앞, 재료 · 식당 메뉴와 브랜드 메뉴를 나눠 준다', () => {
  const w = find('와퍼');
  assert.equal(w.menus[0].name, '와퍼');
  const kimchi = find('김치찌게'); // 다르게 적은 말
  assert.equal(kimchi.foods[0].name, '김치찌개');
  assert.equal(find('egg').foods[0].it.n, '삶은 계란');
  // 브랜드 이름으로 시작할 뿐인 말은 브랜드로 읽지 않는다
  const dal = find('달콤바삭치즈볼');
  assert.equal(dal.brand, null);
  assert.ok(dal.menus.some((x) => x.prefix === 'BHC'));
});

test('한 글자는 재료 · 식당 메뉴에서만, 빈 칸 · 없는 말은 아무것도 없다', () => {
  assert.ok(find('밥').foods.some((x) => x.it.n === '쌀밥') && find('밥').menus.length === 0);
  assert.ok(find('김').foods[0].name.startsWith('김')); // 그 말로 시작하는 것 먼저
  assert.equal(find('a').foods.length, 0);
  for (const q of ['', '   ', '없는음식이름xyz']) {
    const r = find(q);
    assert.equal(r.brand, null);
    assert.equal(r.foods.length + r.menus.length + r.brandMenus.length, 0);
  }
});

test('줄임말 표 — 한 말이 두 브랜드를 가리키지 않고, 다른 브랜드의 진짜 이름을 가로채지 않는다', () => {
  const seen = new Map<string, string>();
  for (const [n, xs] of Object.entries(BRAND_ALIAS)) {
    for (const x of xs) {
      const k = findKey(x);
      assert.ok(!seen.has(k) || seen.get(k) === n, `${x}: ${seen.get(k)} / ${n}`);
      seen.set(k, n);
      const real = data.brands.find((b) => findKey(b.n) === k);
      assert.ok(!real || real.n === n, `${x} 는 ${real?.n} 의 이름`);
    }
  }
  assert.equal(splitBrand(keys, '피자헛치즈')?.brand, '피자헛');
});

test('빠르기 — 글자 하나를 칠 때마다 도는 계산이라 가볍게', () => {
  const t0 = performance.now();
  for (const q of ['버거', '아메리카노', '맥도날드 콜라', '치즈', '라떼']) find(q);
  assert.ok((performance.now() - t0) / 5 < 60, '한 번에 60ms 안');
});
