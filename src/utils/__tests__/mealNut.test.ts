import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanNut, fmtNut, nutFields, sumNut, withoutNut } from '../mealNut';
import { cleanEntry } from '../mealReuse';

test('cleanNut: 아는 열쇠 · 0 이상 숫자만 남긴다', () => {
  assert.deepEqual(cleanNut({ c: 10, f: 0, zz: 3, na: -1, su: NaN, ca: '5' }), { c: 10, f: 0 });
  assert.equal(cleanNut({}), undefined);
  assert.equal(cleanNut(null), undefined);
  assert.equal(cleanNut({ zz: 1 }), undefined);
});

test('nutFields: 값이 없으면 아무 열쇠도 싣지 않는다(xe 만 남지 않는다)', () => {
  assert.deepEqual(nutFields({ xe: ['c'] }), {});
  assert.deepEqual(nutFields({ x: { c: 1 }, xe: ['c', 'f', 'zz'] }), { x: { c: 1 }, xe: ['c'] });
  assert.deepEqual(nutFields({ x: { c: 1 }, xe: true }), { x: { c: 1 } });
  assert.deepEqual(nutFields({ x: { c: 1 } }), { x: { c: 1 } });
});

test('sumNut: 양만큼 곱해 더하고, 값이 없는 음식은 0 으로 치지 않고 개수에서 뺀다', () => {
  const r = sumNut([
    { q: 300, x: { c: 0.03, f: 0.03, na: 3.5 } },      // 김치찌개 300g
    { q: 1, x: { c: 50, f: 31, ca: 120 }, xe: ['c', 'f', 'ca'] }, // 버거 1개(탄 · 지 · 칼슘 어림)
    { q: 100 },                                         // 값 없는 음식
  ]);
  assert.equal(r.of, 3);
  assert.equal(Math.round(r.t.c!.v), 59);
  assert.equal(r.t.c!.have, 2);
  assert.equal(r.t.c!.est, 1);
  assert.equal(r.t.na!.have, 1);
  assert.equal(Math.round(r.t.na!.v), 1050);
  assert.deepEqual(r.t.ca, { v: 120, have: 1, est: 1 });
  assert.equal(r.t.fe, undefined);
});

test('sumNut: 0 은 값이다(정보 없음과 다르다)', () => {
  const r = sumNut([{ q: 2, x: { su: 0 } }]);
  assert.deepEqual(r.t.su, { v: 0, have: 1, est: 0 });
});

test('withoutNut: 칼로리를 손으로 고친 줄은 나머지 성분을 뗀다', () => {
  const a = { n: 'a', kcal: 1, x: { c: 1 }, xe: ['c'] };
  assert.deepEqual(withoutNut(a), { n: 'a', kcal: 1 });
  const b = { n: 'b' } as { n: string; x?: { c?: number }; xe?: string[] };
  assert.equal(withoutNut(b), b);
});

test('fmtNut: 성분마다 정한 소수 자리', () => {
  assert.equal(fmtNut('c', 59.4), '59');
  assert.equal(fmtNut('fe', 2.04), '2');
  assert.equal(fmtNut('b1', 0.126), '0.13');
});

test('다시 담기(cleanEntry)가 나머지 성분을 들고 간다', () => {
  const e = cleanEntry({ n: '김치찌개', q: 300, u: 'g', kcal: 144, p: 11, k1: 0.48, p1: 0.036, x: { c: 0.03, bad: 1 }, xe: ['c', 'f'] });
  assert.deepEqual(e?.x, { c: 0.03 });
  assert.deepEqual(e?.xe, ['c']);
  const old = cleanEntry({ n: '김치찌개', q: 300, u: 'g', kcal: 144, p: 11, k1: 0.48, p1: 0.036 });
  assert.equal(old && 'x' in old, false);
});
