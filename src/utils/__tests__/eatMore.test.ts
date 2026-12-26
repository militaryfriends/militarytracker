// 골라 담기의 둘째 표(12/26, 더한 브랜드) — 첫째 표와 이어 붙인 뒤의 약속을 지킨다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { joinTables, toItem, toMealItems, toStaple, type BrandKind, type EatData, type EatItem, type EatMore } from '../eatGuide';
import { findKey, stapleKeys } from '../foodFind';
import { BRAND_ALIAS, BRAND_FIRST, BRAND_GROUP, BRAND_OF_FOOD, brandKeys, KIND_WORD, kindOfWord, orderAsked, orderBrands, searchEat, type EatIndexRow } from '../eatSearch';

const read = <T,>(f: string) => JSON.parse(readFileSync(`src/data/${f}.json`, 'utf8')) as T;
const guide = read<EatData>('eatGuide');
const more = read<EatMore>('eatMore');
const kinds = read<BrandKind[]>('eatKinds');
const data = joinTables(guide, more);
const ordered = orderBrands(data.brands);
const keys = brandKeys(ordered.map((b) => b.n));
const index: EatIndexRow<EatItem>[] = [
  ...Object.entries(data.staples).map(([k, r]) => ({ prefix: '', it: toStaple(k, r) as EatItem, ...stapleKeys(r[0], r[0]) })),
  ...data.dishes.map((d) => ({ prefix: '', it: toItem(d), nk: findKey(d[0]), name: findKey(d[0]) })),
  ...ordered.flatMap((b) => b.i.map((r) => ({ prefix: b.n, it: toItem(r), nk: findKey(b.n + r[0]), name: findKey(r[0]), low: 'abcx'.includes(r[4]) }))),
];
const find = (q: string) => searchEat(index, keys, q);

test('두 표를 이어도 첫째 표의 브랜드 · 줄 · 번호는 그대로다', () => {
  // 둘째 표의 무기질 · 비타민 번호는 첫째 표의 종류 목록 바로 뒤에서 이어진다 — 첫째 표를 다시 만들어 종류가 늘면 둘째 표도 다시 만들어야 한다(scripts/food-db/README.md)
  assert.equal(more.mb, guide.micro.t.length);
  assert.equal(more.mt.length, more.mn.length);
  guide.brands.forEach((b, i) => assert.equal(data.brands[i], b));
  assert.equal(data.micro.t.length, guide.micro.t.length + more.mt.length);
  assert.equal(data.dishes, guide.dishes);
});

test('브랜드 이름은 겹치지 않고, 업종마다 한 번씩 빠짐없이 들어 있다', () => {
  const names = data.brands.map((b) => b.n);
  assert.equal(new Set(names).size, names.length);
  const listed = kinds.flatMap(([, v]) => v);
  assert.deepEqual([...listed].sort(), [...names].sort());
  for (const [k, v] of kinds) assert.ok(v.length >= 3, k);
});

test('줄마다 열량과 탄수화물 · 단백질 · 지방이 맞고, 추정은 추정이라고 적혀 있다', () => {
  for (const b of more.brands) {
    assert.ok(b.i.length >= 2, b.n); // 꽈배기집처럼 공식 메뉴가 원래 둘뿐인 곳이 있다
    assert.equal(new Set(b.i.map((r) => r[0])).size, b.i.length, b.n);
    let est = 0;
    for (const r of b.i) {
      const [n, kcal, p, g, , flags, nut, m] = r;
      const at = `${b.n} ${n}`;
      assert.ok(n.length > 0 && n.length <= 44 && !n.includes('—') && !/\s{2}|^\s|\s$/.test(n), at);
      assert.ok(Number.isInteger(kcal) && kcal >= 0 && g >= 0, at); // 무게 0 은 '무게를 공개하지 않음'(첫째 표와 같은 약속)
      if (flags && flags.includes('h')) assert.equal(g, 100, at);
      if (m !== undefined && m !== null) assert.ok(Number.isInteger(m) && m >= 0 && m < data.micro.t.length, at);
      if (Array.isArray(nut) && nut[5] === 3) {
        est += 1;
        assert.ok(g > 0, at);
        assert.equal(p, null, at); // 추정 단백질은 일곱째 칸에만 — 공식 값처럼 보이지 않게
        const e = 4 * (nut[0] ?? 0) + 4 * (nut[6] ?? 0) + 9 * (nut[1] ?? 0);
        assert.ok(Math.abs(e - kcal) <= Math.max(12, kcal * 0.05), `${at}: ${kcal} 과 ${e.toFixed(0)}`);
        assert.ok((nut[2] ?? 0) <= (nut[0] ?? 0) + 0.2 && (nut[3] ?? 0) <= (nut[1] ?? 0) + 0.2, at);
      }
    }
    if (b.s === 'm') assert.equal(est, 0, b.n); // 식약처 표에서만 온 곳 — 추정이 섞이지 않는다
    else assert.equal(b.s, est * 2 >= b.i.length ? 'e' : 'o', b.n); // 절반 넘게 공식 값이어야 '공식 영양성분표'라고 말한다
  }
});

test('업종 안의 한 음식을 부르면 그 음식을 파는 곳부터 — 빠지거나 겹치는 곳은 없다', () => {
  const menus = (n: string) => data.brands.find((b) => b.n === n)?.i.map((r) => r[0]) ?? [];
  const asked = (w: string) => orderAsked(w, kinds.find(([k]) => k === kindOfWord(w))![1], menus);
  for (const [k, words] of Object.entries(KIND_WORD)) {
    const names = kinds.find(([n]) => n === k)![1];
    for (const w of words) assert.deepEqual([...asked(w)].sort(), [...names].sort(), w);
  }
  const first = (w: string, want: string[]) => { const got = asked(w).slice(0, 8); for (const n of want) assert.ok(got.includes(n), `${w}: ${n} / ${got.join(' ')}`); };
  first('국밥집', ['큰맘할매순대국', '신의주찹쌀순대', '한촌설렁탕']);
  first('중국집', ['홍콩반점', '교동짬뽕']);
  first('초밥집', ['미카도스시', '스시로']);
  first('국수집', ['국수나무', '미분당', '현풍닭칼국수']);
  first('뷔페', ['애슐리', '쿠우쿠우', '빕스']);
  assert.ok(!asked('국밥집').slice(0, 8).includes('본죽')); // 죽집은 국밥집이 아니다
  assert.deepEqual(asked('치킨집'), kinds.find(([k]) => k === '치킨')![1]); // 업종 전체를 부르는 말은 차례를 안 바꾼다
});

test('업종을 부르는 말 — 가리키는 업종이 있고, 한 말이 두 업종을 가리키지 않는다', () => {
  const have = new Set(kinds.map(([k]) => k));
  const seen = new Map<string, string>();
  for (const [k, words] of Object.entries(KIND_WORD)) {
    assert.ok(have.has(k), k);
    for (const w of words) {
      assert.ok(!seen.has(findKey(w)), w);
      seen.set(findKey(w), k);
      assert.equal(kindOfWord(w), k);
      assert.equal(find(w).brand, null, w); // 업종 말이 어느 한 브랜드로 넘어가면 안 된다
    }
  }
  assert.equal(kindOfWord('치킨 샐러드'), null);
  assert.equal(kindOfWord(''), null);
  const of = (k: string) => kinds.find(([n]) => n === k)![1];
  assert.deepEqual([...of('편의점')].sort(), [...BRAND_GROUP['편의점']].sort());
  assert.deepEqual([...of('닭가슴살')].sort(), [...BRAND_OF_FOOD['닭가슴살']].sort());
});

test('처음 화면의 브랜드와 줄임말은 두 표 가운데 어디에든 있다', () => {
  const have = new Set(data.brands.map((b) => b.n));
  for (const n of [...BRAND_FIRST, ...Object.keys(BRAND_ALIAS)]) assert.ok(have.has(n), n);
  // 한 말이 두 브랜드를 가리키지 않고, 다른 브랜드의 진짜 이름을 가로채지 않는다
  const seen = new Map<string, string>();
  for (const b of keys) {
    for (const k of b.keys) {
      assert.ok(!seen.has(k), `${k}: ${seen.get(k)} · ${b.n}`);
      seen.set(k, b.n);
    }
  }
});

test('더한 브랜드도 이름 · 줄임말로 열리고, 이어 적으면 그 안에서 찾는다', () => {
  for (const b of more.brands) {
    const r = find(b.n);
    assert.equal(r.brand, b.n, b.n);
    assert.equal(r.brandMenus.length, b.i.length, b.n);
  }
});

test('브랜드가 많아져도 음식 이름은 음식으로 찾는다 — 그 말로 시작하는 브랜드가 하나뿐이어도 그리로 넘어가지 않는다', () => {
  for (const q of FOODS) assert.equal(find(q).brand, null, q);
});
const FOODS = ['국수', '짬뽕', '막창', '명태', '마라', '돼지', '샤브', '떡볶이', '김밥', '우동', '감자탕', '육회', '파스타', '찜닭', '족발', '만두', '국밥', '해장국', '초밥', '돈까스', '치킨', '커피', '피자', '삼겹살', '냉면', '라면'];

test('추정 브랜드의 메뉴를 담으면 브랜드 이름과 그 열량이 기록에 적힌다', () => {
  const b = more.brands.find((x) => x.s === 'e');
  assert.ok(b);
  const r = b!.i.find((x) => Array.isArray(x[6]) && x[6][5] === 3)!;
  const [m] = toMealItems([{ it: toItem(r), q: 1 }], b!.n, data.micro);
  assert.ok(m.n.startsWith(b!.n));
  assert.equal(Math.round(m.kcal), r[1]);
});
