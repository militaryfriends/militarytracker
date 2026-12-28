import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chevrons, planNote } from '../planMark';
import { normalizeSub } from '../subscription';

const T0 = Date.parse('2027-01-01T00:00:00Z');
const sub = (o: object) => normalizeSub({ tier: 'pro', status: 'active', source: 'android', productId: 'x', expiresAt: '2027-01-11T00:00:00Z', ...o });

test('마크: 프리미엄 두 줄 · 맥스 세 줄이고 24칸 안에 든다', () => {
  for (const n of [2, 3] as const) {
    const d = chevrons(n);
    assert.equal(d.split('M').length - 1, n);
    const nums = d.match(/[\d.]+/g)!.map(Number);
    assert.ok(Math.min(...nums) >= 0 && Math.max(...nums) <= 24);
  }
});

test('남은 날: 저절로 이어지는 구독에는 안 보이고, 체험 · 받은 이용권 · 해지 예약에는 보인다', () => {
  assert.equal(planNote(sub({}), T0), null);
  assert.equal(planNote(sub({ status: 'trial' }), T0), 10);
  assert.equal(planNote(sub({ source: 'promo' }), T0), 10);
  assert.equal(planNote(sub({ status: 'canceled' }), T0), 10);
  assert.equal(planNote(sub({ source: 'admin', expiresAt: null }), T0), null);
});
