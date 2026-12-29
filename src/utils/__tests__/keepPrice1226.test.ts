/** 가격 인상 날짜(2027-04-01)와 해지 전 한 번 알림(12/26 대표) */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PRODUCTS, PRICE_RISE, YEARLY_ON_SALE, keepPriceOf, priceRiseOf, type SubProduct } from '../../config/entitlements';

const read = (p: string) => readFileSync(p, 'utf8');
/** 스토어가 답한 목록 — 값이 같아도 새 물건이다(기본값과 구분) */
const store = (more: Partial<SubProduct> = {}): SubProduct[] => DEFAULT_PRODUCTS.map((p) => (p.id === 'mt_pro_monthly' ? { ...p, ...more } : { ...p }));

test('올리는 날은 2027년 4월 1일, 전날까지만 예고한다', () => {
  assert.deepEqual(PRICE_RISE, { from: '2027-04-01', amount: 12900 });
  const prem = store()[0];
  assert.deepEqual(priceRiseOf(prem, '2027-03-31'), { from: '2027-04-01', price: '12,900' });
  assert.equal(priceRiseOf(prem, '2027-04-01'), null);
  // 그날까지 연간은 맥스만 판다(프리미엄 연간은 4월 1일에)
  assert.deepEqual(YEARLY_ON_SALE, ['mt_max_yearly']);
});

test('해지 전 알림 — 출시가로 시작한 PREMIUM 월간(대기자용 · Play 요금제 이름 포함)에게만', () => {
  const want = { now: '9,900', from: '2027-04-01', price: '12,900', raised: false };
  for (const id of ['mt_pro_monthly', 'mt_pro_monthly:monthly', 'mt_pro_monthly_wait3m', 'mt_pro_monthly_wait1m']) {
    assert.deepEqual(keepPriceOf(id, store(), '2027-01-10'), want, id);
  }
  for (const id of [null, undefined, '', 'mt_max_monthly', 'mt_max_yearly:yearly', 'mt_pro_yearly', 'mt_pro_monthly_2']) {
    assert.equal(keepPriceOf(id, store(), '2027-01-10'), null, String(id));
  }
});

test('스토어 값을 못 받았거나 원화가 아니면 가격을 말하지 않는다', () => {
  assert.equal(keepPriceOf('mt_pro_monthly', [...DEFAULT_PRODUCTS], '2027-01-10'), null);
  assert.equal(keepPriceOf('mt_pro_monthly', [], '2027-01-10'), null);
  assert.equal(keepPriceOf('mt_pro_monthly', store({ amount: 6.99, currency: 'USD' }), '2027-01-10'), null);
  assert.equal(keepPriceOf('mt_pro_monthly', store({ amount: 12900 }), '2027-01-10'), null);
  assert.equal(keepPriceOf('mt_pro_monthly', store(), '2027-01-10', { from: '', amount: 12900 }), null);
});

test('올리는 날부터는 12,900원 상품이 정말 팔릴 때만 말한다', () => {
  assert.equal(keepPriceOf('mt_pro_monthly', store(), '2027-04-01'), null);
  const fresh: SubProduct = { id: 'mt_pro_monthly_2', label: 'PREMIUM', price: '₩12,900', period: '/월', amount: 12900, currency: 'KRW' };
  assert.equal(keepPriceOf('mt_pro_monthly', [...store(), { ...fresh, unavailable: true }], '2027-04-01'), null);
  assert.equal(keepPriceOf('mt_pro_monthly', [...store(), fresh], '2027-04-01')?.raised, true);
});

test('막지 않는다 — 한 번만, 채운 버튼은 스토어를 여는 쪽, 계정 삭제 길에는 없다', () => {
  const s = read('src/services/manageSub.ts');
  assert.match(s, /AsyncStorage\.setItem\(seenKey\(uid\), '1'\)/);
  assert.match(s, /\[\{ text: '닫기', style: 'cancel' \}, \{ text: '구독 화면 열기', onPress: \(\) => openManageSubscription\(url\) \}\]/);
  assert.match(s, /sub\.status === 'canceled'/);
  const set = read('app/profile/settings.tsx');
  assert.match(set, /billing \? \[\{ text: '구독 관리 · 해지', onPress: \(\) => openManageSubscription\(manageUrl\) \}\]/);
  // 돈 내는 회원의 해지 버튼은 이 길로. 무료 기간의 [취소하기]는 되묻는 한 장에 같은 사실을 담았다(12/29)
  assert.equal(read('app/subscribe.tsx').split('openManage(manageUrl, sub)').length - 1, 1);
  assert.equal(set.split('openManage(manageUrl, sub)').length - 1, 1);
});
