import { test } from 'node:test';
import assert from 'node:assert/strict';
import raw from '../../data/eatGuide.json';
import { ageBand, isCap, KDRI, refOf } from '../kdri';
import { knownKeys, lowRows, MICRO_KEYS, nutRows, richFoods, shareOf, windowOf } from '../nutrition';
import { NUT_KEYS } from '../mealNut';
import { toItem, toMealItems, toStaple, withMicro, type EatData } from '../eatGuide';
import type { MealRecord } from '../../types';

const data = raw as unknown as EatData;
const man = { sex: 'male' as const, age: 21 };

test('섭취기준: 원문 요약표의 값(2025, 보건복지부)', () => {
  const v = (k: Parameters<typeof refOf>[0], sex: 'male' | 'female', age: number) => refOf(k, { sex, age }, 2000)?.v;
  assert.deepEqual([18, 21, 40, 55, 70, 80].map((a) => v('va', 'male', a)), [850, 800, 800, 750, 700, 700]);
  assert.deepEqual([18, 21, 40, 55, 70, 80].map((a) => v('fe', 'female', a)), [12, 12, 12, 7, 6, 6]);
  assert.deepEqual([18, 21, 40, 55, 70, 80].map((a) => v('ca', 'female', a)), [700, 650, 650, 750, 750, 750]);
  assert.deepEqual([18, 21, 40, 55, 70, 80].map((a) => v('na', 'male', a)), [2300, 2300, 2300, 2300, 1900, 1800]);
  assert.equal(v('ca', 'male', 13), 950);
  assert.equal(refOf('ca', { sex: 'male', age: 25 }, 2000)?.ul, 3000);
  assert.equal(refOf('ca', { sex: 'female', age: 35 }, 2000)?.ul, 2000);
});

test('섭취기준: 비율로 정한 것은 하루 열량으로, 없는 것은 null', () => {
  assert.equal(refOf('su', man, 2000)?.v, 100);      // 20% ÷ 4
  assert.equal(refOf('sf', man, 1800)?.v, 14);       // 7% ÷ 9
  assert.equal(refOf('sf', { sex: 'male', age: 17 }, 1800)?.v, 16); // 19세 아래는 8%
  assert.equal(refOf('ch', { sex: 'male', age: 17 }, 2000), null);  // 콜레스테롤 권고는 19세부터
  assert.equal(refOf('tf', man, 2000), null);
  assert.equal(refOf('ca', { sex: 'male', age: NaN }, 2000), null);
  assert.equal(ageBand(11), null);
  assert.equal(ageBand(120), 6);
  for (const d of Object.values(KDRI)) for (const r of [d!.m, d!.f]) assert.ok(r.length === 7 && r.every((x) => x > 0));
  assert.equal(isCap(refOf('na', man, 2000)!.kind), true);
  assert.equal(isCap(refOf('k', man, 2000)!.kind), false);
});

test('성분 줄: 값이 없는 음식을 0 으로 치지 않고, 절반이 안 되면 말하지 않는다', () => {
  const items = [
    { n: '우유', q: 200, kcal: 130, p: 6, x: { ca: 1 } },
    { n: '빅맥', q: 1, kcal: 582, p: 27, x: { ca: 58 }, xe: ['ca'] },
    { n: '직접 적은 것', q: 1, kcal: 900, p: 0 },
    { n: '아메리카노', q: 1, kcal: 10, p: 0 },
  ];
  const [r] = nutRows(items, ['ca'], man, 2000);
  assert.equal(r.v, 258);
  assert.equal(r.pct, 32);
  assert.equal(r.miss, 1);              // 아메리카노는 세지 않는다
  assert.equal(r.est, true);
  assert.equal(r.ok, false);            // 712 / 1622 < 0.5
  assert.deepEqual(lowRows([r]), []);
  const [w] = nutRows(items.slice(0, 2), ['ca'], man, 2000, 2);
  assert.equal(w.v, 129);
  assert.equal(w.ok, true);
  assert.deepEqual(lowRows([w]).map((x) => x.k), ['ca']);
  const from = [{ n: '우유', v: 100, est: false }, { n: '빅맥', v: 58, est: true }, { n: '우유', v: 42, est: false }, { n: '물', v: 0, est: false }];
  assert.deepEqual(shareOf(from), [{ n: '우유', v: 142, est: false, pct: 71 }, { n: '빅맥', v: 58, est: true, pct: 29 }]);
  assert.deepEqual(shareOf([]), []);
  assert.equal(nutRows([], ['ca'], man, 2000)[0].cov, 0);
});

test('7일: 기록한 날만 센다 · 다른 계정 · 창 밖은 뺀다', () => {
  const m = (date: string, userId = 'u'): MealRecord => ({ userId, date, createdAt: '', t: '점심', items: [{ n: 'a', q: 1, u: '개', kcal: 100, p: 1, k1: 100, p1: 1 }], kcal: 100, p: 1, src: 'manual' });
  const r = windowOf([m('2026-12-25'), m('2026-12-25'), m('2026-12-19'), m('2026-12-18'), m('2026-12-26'), m('2026-12-24', 'x')], 'u', '2026-12-25', 7);
  assert.equal(r.logged, 2);
  assert.equal(r.items.length, 3);
  assert.equal(windowOf([m('2026-12-31'), m('2027-01-01')], 'u', '2027-01-01', 2).logged, 2);
});

test('골라 담기 표: 재료 · 식당 메뉴에 성분이 붙어 있고 열량과 맞는다', () => {
  assert.ok(knownKeys(data.micro.k));
  assert.equal(data.micro.t.every((r) => r.length === data.micro.k.length), true);
  for (const it of [...data.dishes.map(toItem), ...Object.entries(data.staples).map(([k, r]) => toStaple(k, r))]) {
    assert.ok(it.x?.c != null && it.x.f != null, `${it.n} 탄수화물 · 지방`);
    if (/소주|맥주|막걸리/.test(it.n)) continue; // 술은 알코올 열량이 따로 있다
    const calc = 4 * it.x!.c! + 4 * (it.p ?? 0) + 9 * it.x!.f!;
    assert.ok(Math.abs(calc - it.kcal) <= Math.max(30, it.kcal * 0.15), `${it.n} ${it.kcal} vs ${Math.round(calc)}`);
    assert.ok((it.x!.su ?? 0) <= it.x!.c! + 0.01 && (it.x!.sf ?? 0) <= it.x!.f! + 0.01, it.n);
  }
  const rice = toMealItems([{ it: toStaple('rice', data.staples.rice), q: 1 }])[0];
  assert.equal(rice.u, 'g');
  assert.ok(Math.abs(rice.x!.c! * rice.q - 78) < 4, '밥 한 공기 탄수화물');
});

test('브랜드 메뉴: 무기질 · 비타민은 같은 종류 값으로 어림하고 표시한 다섯 가지는 그대로', () => {
  const mc = data.brands.find((b) => b.n === '맥도날드')!;
  const raw = toItem(mc.i.find((r) => r[0] === '빅맥')!);
  const it = withMicro(raw, data.micro);
  assert.equal(it.x!.na, raw.x!.na);
  assert.equal(it.x!.c, raw.x!.c);
  assert.ok(it.x!.ca! > 20 && it.x!.ca! < 300);
  assert.ok(it.xe!.includes('ca') && it.xe!.includes('vc'));
  const [rec] = toMealItems([{ it: raw, q: 2 }], '맥도날드', data.micro);
  assert.ok(Math.abs(rec.x!.ca! - it.x!.ca!) < 0.1);
  assert.equal(toMealItems([{ it: raw, q: 1 }], '맥도날드')[0].x!.ca, undefined); // 표를 안 주면 붙이지 않는다
  // 모든 줄의 종류 번호가 표 안에 있고, 1인분 값이 터무니없지 않다(칼슘 · 칼륨 · 철)
  for (const b of data.brands) for (const r of b.i) {
    if (r[7] == null) continue;
    assert.ok(data.micro.t[r[7]], `${b.n} ${r[0]}`);
    const x = withMicro(toItem(r), data.micro).x!;
    if (r[1] > 1200) continue; // 한 판 · 한 마리
    assert.ok((x.ca ?? 0) < 1500 && (x.k ?? 0) < 3500 && (x.fe ?? 0) < 25, `${b.n} ${r[0]} ${JSON.stringify(x)}`);
  }
});

test('많은 음식: 하루 기준의 10% 이상만, 많은 순', () => {
  const foods = Object.entries(data.staples).map(([k, r]) => toStaple(k, r));
  const ca = richFoods('ca', foods, refOf('ca', man, 2000)!);
  assert.ok(ca.length >= 2 && ca.every((f, i) => f.pct >= 10 && (!i || f.v <= ca[i - 1].v)));
  assert.ok(ca.some((f) => f.n.includes('우유')));
  for (const k of MICRO_KEYS) assert.ok(NUT_KEYS.includes(k));
});
