/** 가격 인상 날짜(아직 안 정함, 12/31 대표)와 해지 전 한 번 알림(12/26 대표) */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PRODUCTS, PRICE_RISE, YEARLY_ON_SALE, keepPriceOf as keepOf, priceRiseOf as riseOf, type SubProduct } from '../../config/entitlements';

/** 날짜를 정했을 때의 규칙은 예를 든 날짜로 본다 */
const DAY = { from: '2027-04-01', amount: 12900 };
const priceRiseOf = (p: SubProduct, today: string) => riseOf(p, today, DAY);
const keepPriceOf = (id: string | null | undefined, list: readonly SubProduct[], today: string, rise = DAY) => keepOf(id, list, today, rise);

const read = (p: string) => readFileSync(p, 'utf8');
/** 스토어가 답한 목록 — 값이 같아도 새 물건이다(기본값과 구분) */
const store = (more: Partial<SubProduct> = {}): SubProduct[] => DEFAULT_PRODUCTS.map((p) => (p.id === 'mt_pro_monthly' ? { ...p, ...more } : { ...p }));

test('올리는 날을 아직 안 정했다 — 작게 한 줄, 날짜는 말하지 않는다', () => {
  assert.equal(PRICE_RISE.from, '');
  for (const d of ['2027-01-01', '2027-03-30', '2027-04-01', '2027-06-01']) {
    assert.deepEqual(riseOf(store()[0], d), { from: '', price: '12,900' });
    assert.equal(keepOf('mt_pro_monthly_wait3m', store(), d), null);
  }
});

test('날짜를 정하면 전날까지만 예고한다', () => {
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

test('막지 않는다 — 평생 한 번, 두 버튼은 똑같고, 계정 삭제 길에는 없다(12/29 한 장으로 합침)', () => {
  const s = read('src/services/manageSub.ts');
  assert.match(s, /AsyncStorage\.setItem\(seenKey\(uid\), '1'\)/);
  // 못 읽었거나 못 적으면 보이지 않고 바로 연다. 이미 해지 · 무료 · 결제 밀림도 바로
  assert.match(s, /getItem\(seenKey\(uid\)\)\.catch\(\(\) => '1'\)/);
  assert.match(s, /if \(!wrote\) \{ openManageSubscription\(url\); return; \}/);
  assert.match(s, /sub\.status !== 'active'/);
  const sheet = read('src/components/LeaveSheet.tsx');
  assert.equal(sheet.split('<PressableScale style={s.btn} onPress=').length - 1, 2);
  assert.match(sheet, /<\/ScrollView>[\s\S]*계속 쓰기[\s\S]*openManageSubscription\(at\.url\)[\s\S]*해지하러 가기/);
  const set = read('app/profile/settings.tsx');
  assert.match(set, /billing \? \[\{ text: '구독 관리 · 해지', onPress: \(\) => openManageSubscription\(manageUrl\) \}\]/);
  // 나머지 해지 버튼은 모두 이 길로
  const page = read('app/subscribe.tsx');
  assert.equal(page.split('leave(manageUrl, sub)').length - 1, 2);
  assert.equal(set.split('leave(manageUrl, sub)').length - 1, 1);
  // 무료 기간의 [취소하기]는 거기서 한 번 물었으니 또 묻지 않는다
  assert.match(page, /const go = \(\) => openManageSubscription\(manageUrl\);/);
});
