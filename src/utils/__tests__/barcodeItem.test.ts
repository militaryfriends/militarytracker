import test from 'node:test';
import assert from 'node:assert/strict';
import { barMealItem, barQty, manualMealItem, parseBarAnswer } from '../barcodeItem';

test('서버 답 — 꺼져 있으면 null, 켜져 있으면 모양을 맞춘다', () => {
  assert.equal(parseBarAnswer({ enabled: false }), null);
  assert.equal(parseBarAnswer(null), null);
  assert.deepEqual(parseBarAnswer({ enabled: true }), { found: false });
  const a = parseBarAnswer({
    enabled: true, found: true, name: ' 육개장사발면 ', maker: '(주)농심',
    item: { n: '육개장사발면', u: '개', q: 1, k1: 374.96, p1: 6.966, g1: 86, x: { c: 53, na: 1590, zz: 3, f: -1 }, xe: ['fe', 7] },
  });
  assert.equal(a?.name, '육개장사발면');
  assert.equal(a?.item?.g1, 86);
  assert.deepEqual(a?.item?.x, { c: 53, na: 1590 }); // 모르는 열쇠 · 음수는 버린다
  assert.deepEqual(a?.item?.xe, ['fe']);
});

test('서버 답 — 숫자가 빠진 줄은 값 없는 상품으로 본다(이름으로 찾기로 넘어간다)', () => {
  const a = parseBarAnswer({ enabled: true, found: true, name: '크런키', item: { n: '크런키', u: 'g', q: 100, k1: 'x', p1: 0 } });
  assert.equal(a?.found, true);
  assert.equal(a?.item, undefined);
});

test('기록 한 줄 — 단위 1 당 값에 양을 곱한다. 나머지 성분은 단위 1 당 값 그대로 싣는다', () => {
  const it = { n: '육개장사발면', u: '개', q: 1, k1: 374.96, p1: 6.966, g1: 86, x: { c: 53, na: 1590 }, xe: ['c'] };
  assert.deepEqual(barMealItem(it, 1), { n: '육개장사발면', q: 1, u: '개', kcal: 375, p: 7, k1: 374.96, p1: 6.966, x: { c: 53, na: 1590 }, xe: ['c'] });
  assert.equal(barMealItem(it, 2).kcal, 750);
  const g = barMealItem({ n: '크런키', u: 'g', q: 100, k1: 5.44, p1: 0.088 }, 34);
  assert.deepEqual([g.q, g.u, g.kcal, g.p, 'x' in g], [34, 'g', 185, 3, false]);
});

test('양 조절 — 개는 반 개씩, 무게는 10씩. 0 아래로 가지 않는다', () => {
  assert.equal(barQty('개', 1, 1), 1.5);
  assert.equal(barQty('개', 0.5, -1), 0.5);
  assert.equal(barQty('g', 100, -1), 90);
  assert.equal(barQty('ml', 3000, 1), 3000);
  assert.equal(barQty('g', 34, 1), 40);
});

test('직접 적기 — 이름과 열량이 있어야 한다. 단백질은 비워도 된다', () => {
  assert.deepEqual(manualMealItem(' 단백질 바 ', '210', '20.5'), { n: '단백질 바', q: 1, u: '개', kcal: 210, p: 21, k1: 210, p1: 20.5 });
  assert.equal(manualMealItem('과자', '1,250', '')?.kcal, 1250);
  assert.equal(manualMealItem('', '200', '10'), null);
  assert.equal(manualMealItem('과자', '', '10'), null);
  assert.equal(manualMealItem('과자', 'abc', '10'), null);
  assert.equal(manualMealItem('과자', '99999', '10'), null);
});
