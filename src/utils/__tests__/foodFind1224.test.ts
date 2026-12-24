/**
 * 골라 담기 찾기(12/24) — 앱에 들어 있는 진짜 표(src/data/eatGuide.json)로 돌린다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findFoods, findKey, stapleKeys } from '../foodFind';

type Row = [string, ...unknown[]];
const data = JSON.parse(readFileSync('src/data/eatGuide.json', 'utf8')) as { dishes: Row[]; brands: { n: string; i: Row[] }[] };
const index = [
  ...data.dishes.map((d) => ({ prefix: '', n: d[0], nk: findKey(d[0]), name: findKey(d[0]) })),
  ...data.brands.flatMap((b) => b.i.map((r) => ({ prefix: b.n, n: r[0], nk: findKey(b.n + r[0]), name: findKey(r[0]) }))),
];
const find = (q: string) => findFoods(index, q);

test('흔한 오타 · 다른 표기로도 찾는다(전에는 0건)', () => {
  assert.equal(find('김치찌게')[0].n, '김치찌개');
  assert.equal(find('떡볶기')[0].n, '떡볶이');
  assert.equal(find('떡복이')[0].n, '떡볶이');
  assert.equal(find('자장면')[0].n, '짜장면');
  for (const q of ['BBQ 황금올리브', 'bbq황금올리브']) assert.ok(find(q).length > 0 && find(q).every((x) => x.prefix === '비비큐'), q);
  for (const q of ['메가커피 아메리카노', '메가 커피 아메리카노', '메가MGC커피 아메리카노', '메가mgc 아메리카노']) {
    assert.ok(find(q).length > 0 && find(q).every((x) => x.prefix === '메가MGC커피'), q);
  }
});

test('표에 두 가지로 적힌 말은 어느 쪽으로 쳐도 같은 것이 나온다', () => {
  const names = (q: string) => findFoods(index, q, 9999).map((x) => x.prefix + x.n).sort();
  for (const [a, b] of [['케이크', '케익'], ['주스', '쥬스'], ['소시지', '소세지'], ['초콜릿', '초콜렛'], ['마끼아또', '마키아토'], ['돈까스', '돈가스']]) {
    assert.ok(names(a).length > 0, a);
    assert.deepEqual(names(a), names(b), `${a} = ${b}`);
  }
});

test('이름이 똑같은 것이 맨 앞 — 자르기 전에 순서를 정한다', () => {
  for (const q of ['와퍼', '불고기버거', '참치마요', '빅맥']) {
    assert.ok(index.some((x) => x.name === findKey(q)), `${q} 가 표에 없다`);
    assert.equal(find(q)[0].name, findKey(q), q);
  }
  assert.equal(find('라떼').length, 60);
});

test('한 글자는 찾지 않고, 없는 것은 0건 그대로', () => {
  assert.equal(find('닭').length, 0);
  assert.equal(find('').length, 0);
  assert.equal(find('없는음식이름').length, 0);
});

test('재료는 화면에 보이는 번역 이름으로도, 한국어 이름으로도 찾는다', () => {
  // app/eat.tsx 가 재료 줄을 만드는 그대로: stapleKeys(한국어 이름, 화면에 보이는 이름)
  const rows = [
    { id: 'egg', ...stapleKeys('계란', 'Egg') },
    { id: 'chicken', ...stapleKeys('닭가슴살', 'Chicken breast') },
    { id: 'rice', ...stapleKeys('밥', '밥') }, // 한국어 화면: 두 이름이 같다
  ];
  const ids = (q: string) => findFoods(rows, q).map((x) => x.id);
  assert.deepEqual(ids('egg'), ['egg']);
  assert.deepEqual(ids('계란'), ['egg']);
  assert.deepEqual(ids('chicken breast'), ['chicken']);
  assert.deepEqual(ids('Chicken'), ['chicken']);
  assert.deepEqual(ids('닭가슴살'), ['chicken']);
  assert.equal(rows[2].nk, '밥'); // 같은 이름은 한 번만
  // 두 이름을 붙인 것이 다른 말로 읽히지 않는다(경계 글자)
  assert.equal(rows[0].nk, '계란|egg');
  assert.deepEqual(ids('란e'), []);
  assert.match(readFileSync('app/eat.tsx', 'utf8'), /out\.push\(\{ prefix: '', it: x, \.\.\.stapleKeys\(x\.n, tr\(x\.n\)\) \}\);/);
});
