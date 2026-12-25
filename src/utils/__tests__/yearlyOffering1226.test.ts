/** 연간은 따로 둔 가격표('yearly')에서 온다 — 빌드에 든 옛 코드는 기본 가격표만 읽어서 연간을 모른다 (12/26) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickPackages, REVENUECAT } from '../../config/revenuecat';

const pk = (identifier: string) => ({ product: { identifier } });
const offer = (...ids: string[]) => ({ availablePackages: ids.map(pk) });
const ids = (off: Parameters<typeof pickPackages>[0]) => pickPackages(off).map((k) => k.product.identifier);
const MONTHLY = ['mt_pro_monthly', 'mt_max_monthly'];

test('연간 가격표가 없으면 지금까지와 같다', () => {
  assert.deepEqual(ids({ current: offer(...MONTHLY) }), MONTHLY);
  assert.deepEqual(ids({ current: offer(...MONTHLY), all: { default: offer(...MONTHLY) } }), MONTHLY);
});

test('연간 가격표가 있으면 월간 뒤에 붙는다(애플 · 구글 아이디 모두)', () => {
  assert.equal(REVENUECAT.yearlyOffering, 'yearly');
  for (const y of ['mt_max_yearly', 'mt_max_yearly:yearly']) {
    assert.deepEqual(ids({ current: offer(...MONTHLY), all: { default: offer(...MONTHLY), yearly: offer(y) } }), [...MONTHLY, y]);
  }
});

test('같은 상품은 한 번만, 기본 가격표가 비면 빈 목록 그대로', () => {
  assert.deepEqual(ids({ current: offer(...MONTHLY, 'mt_max_yearly'), all: { yearly: offer('mt_max_yearly') } }), [...MONTHLY, 'mt_max_yearly']);
  assert.deepEqual(ids({ current: null, all: { yearly: offer('mt_max_yearly') } }), []);
  assert.deepEqual(ids({ current: offer(), all: { yearly: offer('mt_max_yearly') } }), []);
});
