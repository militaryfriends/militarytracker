/** 구독 화면에서 무엇을 고르고 있나(12/25 대표 — 프리미엄은 월간만, 맥스는 월간과 연간) — 이용 상태마다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PRODUCTS, PRODUCTS, YEARLY_ON_SALE, YEARLY_PRODUCTS, isMaxProduct, listed, onSale, type SubProduct } from '../../config/entitlements';
import { planPick, type Tier } from '../planPick';
import { normalizeSub } from '../subscription';
import type { Subscription } from '../../types';

const ids = [...PRODUCTS, ...YEARLY_PRODUCTS].map((p) => p.id);
/** 스토어가 준 목록 — have 에 없는 것은 billingService 처럼 unavailable */
const store = (have: string[] = ids, more: Partial<SubProduct> = {}) => [...PRODUCTS, ...YEARLY_PRODUCTS].map((p) => (have.includes(p.id) ? { ...p, ...more } : { ...p, unavailable: true }));
const ALL = store();
const NO_YEAR = store(PRODUCTS.map((p) => p.id));   // 지금의 App Store
const later = new Date(Date.now() + 20 * 86_400_000).toISOString();
const S = (o: Partial<Subscription>) => normalizeSub({ tier: 'pro', status: 'active', source: 'android', productId: 'mt_pro_monthly:p1m', expiresAt: later, trialUsed: true, updatedAt: '', ...o });
const NONE = normalizeSub(null);

type In = Partial<Parameters<typeof planPick>[0]>;
/** 맥스를 팔던 때의 규칙(MAX_ON_SALE 을 다시 켜면 이대로 돈다) */
const OLD = (p: SubProduct) => !p.unavailable && (!p.yearly || p.id === 'mt_max_yearly');
const free = (tier: Tier, yearly = false, o: In = {}) => planPick({ products: ALL, store: true, sub: NONE, pro: false, max: false, upgrade: false, here: true, choosing: true, tier, yearly, sale: OLD, ...o });
const premium = (yearly: boolean, o: In = {}, s: Partial<Subscription> = {}) => planPick({ products: ALL, store: true, sub: S(s), pro: true, max: false, upgrade: true, here: true, choosing: true, tier: 'max', yearly, sale: OLD, ...o });
const maxed = (yearly: boolean, o: In = {}, s: Partial<Subscription> = {}) => planPick({ products: ALL, store: true, sub: S({ productId: 'mt_max_monthly:p1m', ...s }), pro: true, max: true, upgrade: false, here: true, choosing: false, tier: 'premium', yearly, sale: OLD, ...o });
const cols = (r: ReturnType<typeof planPick>) => r.cols.map((c) => c.id).join(' ');
const M = 'mt_pro_monthly mt_max_monthly';

test('지금 파는 것은 PREMIUM 월간 · 연간뿐이다 — 스토어에 MAX가 남아 있어도 앱은 팔지 않는다(2027-01-03 대표)', () => {
  assert.deepEqual([...YEARLY_ON_SALE], ['mt_pro_yearly']);
  assert.deepEqual(ALL.filter(onSale).map((p) => p.id), ['mt_pro_monthly', 'mt_pro_yearly']);
  assert.equal(YEARLY_PRODUCTS.find((p) => p.id === 'mt_pro_yearly')!.amount, 59900);
  // 스토어가 답하기 전에는 월간만. 월간은 기본값 그대로(같은 것인지로 '받았나'를 가린다)
  assert.deepEqual(DEFAULT_PRODUCTS.filter(onSale).map((p) => p.id), ['mt_pro_monthly']);
  assert.equal(DEFAULT_PRODUCTS[0], PRODUCTS[0]);
  assert.ok(listed(ALL).filter((p) => isMaxProduct(p.id)).every((p) => p.unavailable));
});

test('PREMIUM 하나: 처음 온 사람은 표 위에서 연간 · 월간을 고르고, 쓰는 사람은 주기만 바꾼다', () => {
  const now = { sale: onSale, products: listed(ALL) };
  const m = free('premium', false, now), y = free('premium', true, now);
  assert.equal(m.toggle, 'both'); assert.equal(m.product.id, 'mt_pro_monthly'); assert.equal(m.period, false);
  assert.equal(y.product.id, 'mt_pro_yearly'); assert.equal(y.save, 49);
  // 스토어에 연간을 올리기 전에는 월간만
  assert.equal(free('premium', true, { ...now, products: listed(NO_YEAR) }).toggle, null);
  assert.equal(free('premium', true, { ...now, products: listed(NO_YEAR) }).product.id, 'mt_pro_monthly');
  const use = (yearly: boolean, s: Partial<Subscription> = {}, o: In = {}) => premium(yearly, { ...now, upgrade: false, choosing: false, turn: true, tier: 'premium', ...o }, s);
  assert.equal(use(false).toggle, 'both'); assert.equal(use(false).period, false);
  const t = use(true);
  assert.equal(t.product.id, 'mt_pro_yearly'); assert.equal(t.period, true); assert.equal(t.away, true);
  assert.equal(use(false, { productId: 'mt_pro_yearly:p1y' }).product.id, 'mt_pro_monthly');
  for (const s of [{ status: 'grace' }, { source: 'promo', productId: 'CODE' }] as Partial<Subscription>[]) { assert.equal(use(true, s).period, false); assert.equal(use(true, s).toggle, null); }
  assert.equal(use(true, {}, { here: false }).toggle, null, '다른 스토어에서 산 사람');
  // 맥스를 쓰던 사람에게는 고를 것이 없다 — 내리는 길은 구독 화면의 글이 안내한다
  assert.equal(maxed(true, now).toggle, null); assert.equal(maxed(false, now).period, false);
});

test('처음 온 사람: PREMIUM에는 고를 것이 늘지 않고, MAX를 고르면 [연간 · 월간]이 나온다', () => {
  const p = free('premium');
  assert.equal(p.toggle, null); assert.equal(cols(p), M); assert.equal(p.product.id, 'mt_pro_monthly');
  const m = free('max');
  assert.equal(m.toggle, 'max'); assert.equal(m.save, 33); assert.equal(cols(m), M); assert.equal(m.product.id, 'mt_max_monthly');
  const y = free('max', true);
  assert.equal(cols(y), 'mt_pro_monthly mt_max_yearly', 'PREMIUM 칸은 월간 그대로');
  assert.equal(y.product.id, 'mt_max_yearly'); assert.equal(y.month.max.id, 'mt_max_monthly');
  for (const r of [p, m, y]) { assert.equal(r.period, false); assert.equal(r.away, false); }
});

test('스토어에 MAX 연간이 없거나 아직 답을 못 받았으면 월간만 — 눌려 있던 연간도 따라가지 않는다', () => {
  for (const o of [{ products: NO_YEAR }, { products: [...DEFAULT_PRODUCTS] }, { store: false }] as In[]) {
    for (const y of [false, true]) {
      const r = free('max', y, o);
      assert.equal(r.toggle, null); assert.equal(r.product.id, 'mt_max_monthly'); assert.equal(cols(r), M); assert.equal(r.save, 0);
    }
    assert.equal(maxed(true, o).toggle, null);
  }
});

test('PREMIUM을 쓰는 사람이 살 것은 MAX 하나 — 월간이든 연간이든 올리기다', () => {
  for (const tier of ['premium', 'max'] as const) {
    const m = premium(false, { tier });
    assert.equal(m.tier, 'max'); assert.equal(m.toggle, 'max'); assert.equal(m.product.id, 'mt_max_monthly');
    const y = premium(true, { tier });
    assert.equal(y.product.id, 'mt_max_yearly'); assert.equal(cols(y), 'mt_pro_monthly mt_max_yearly');
    for (const r of [m, y]) { assert.equal(r.period, false, '올리기는 바로 바뀐다'); assert.equal(r.away, false, "PREMIUM 칸의 '지금'은 그대로"); }
  }
  // 무료 기간 중(대기자 상품)도 같다
  assert.equal(premium(true, {}, { status: 'trial', source: 'ios', productId: 'mt_pro_monthly_wait3m' }).product.id, 'mt_max_yearly');
});

test('PREMIUM 연간을 이미 쓰는 사람에게는 자기 값이 보이고, 어느 쪽을 눌러도 그 칸은 바뀌지 않는다', () => {
  for (const products of [ALL, NO_YEAR]) for (const y of [true, false]) {
    const r = premium(y, { products }, { productId: 'mt_pro_yearly:p1y' });
    assert.equal(r.cols[0].id, 'mt_pro_yearly'); assert.ok(!r.cols[0].unavailable, "'준비 중'이 아니다");
    assert.ok(isMaxProduct(r.product.id)); assert.equal(r.period, false);
  }
});

test('MAX를 결제하는 사람은 월간 ↔ 연간을 바꿀 수 있다 — 다른 쪽을 눌렀을 때만 바꾸는 중', () => {
  const at = (productId: string, yearly: boolean) => maxed(yearly, {}, { productId });
  for (const [own, other] of [['mt_max_monthly', 'mt_max_yearly'], ['mt_max_yearly', 'mt_max_monthly']]) {
    const same = at(own, own === 'mt_max_yearly'); const turn = at(own, own !== 'mt_max_yearly');
    assert.equal(same.toggle, 'max'); assert.equal(same.product.id, own); assert.equal(same.period, false); assert.equal(same.away, false);
    assert.equal(turn.toggle, 'max'); assert.equal(turn.product.id, other); assert.equal(turn.period, true); assert.equal(turn.away, true, "다른 주기를 보는 동안 '지금'을 떼 둔다");
    assert.equal(turn.cols[0].id, 'mt_pro_monthly');
  }
  assert.equal(maxed(true, {}, { status: 'canceled' }).period, true, '취소해 둔 사람도');
  // 바꿀 결제가 없는 사람 — 결제 실패 · 초대 코드 · 다른 스토어나 관리자 · 프리미엄을 결제하며 맥스를 받은 사람
  const no: [string, ReturnType<typeof planPick>][] = [
    ['결제 실패', maxed(true, {}, { status: 'grace' })],
    ['초대 코드', maxed(true, {}, { source: 'promo', productId: 'CODE' })],
    ['다른 스토어 · 관리자', maxed(true, { here: false })],
    ['PREMIUM을 결제', maxed(true, {}, { productId: 'mt_pro_monthly' })],
  ];
  for (const [who, r] of no) { assert.equal(r.toggle, null, who); assert.equal(r.period, false, who); }
  // 스토어 목록을 못 받아도 연간을 내는 사람 칸에는 자기 값
  const lost = maxed(true, { products: [...DEFAULT_PRODUCTS] }, { productId: 'mt_max_yearly:p1y' });
  assert.equal(lost.cols[1].id, 'mt_max_yearly'); assert.ok(!lost.cols[1].unavailable);
});

test('무료 자격이 있는 사람에게는 주기를 묻지 않는다', () => {
  const r = free('premium', false, { choosing: false });
  assert.equal(r.toggle, null); assert.equal(cols(r), M);
});

test('두 요금제를 팔며 PREMIUM 연간도 열면 — 표 위에서 두 칸이 같이 바뀐다', () => {
  const sale = (p: SubProduct) => !p.unavailable;
  assert.equal(free('premium', false, { sale }).toggle, 'both');
  assert.equal(cols(free('premium', true, { sale })), 'mt_pro_yearly mt_max_yearly');
  assert.equal(free('max', true, { sale }).toggle, 'both', '표 아래에 한 줄이 더 생기지 않는다');
  const y = premium(true, { sale, tier: 'premium' });
  assert.equal(y.product.id, 'mt_pro_yearly'); assert.equal(y.period, true); assert.equal(y.away, true);
  assert.equal(premium(false, { sale, tier: 'premium' }).tier, 'max', '쓰는 주기를 볼 때는 자기 칸을 못 산다');
  const up = premium(true, { sale, tier: 'max' });
  assert.equal(up.product.id, 'mt_max_yearly'); assert.equal(up.period, false); assert.equal(up.away, true);
  for (const [who, s] of [['결제 실패', { status: 'grace' }], ['초대 코드', { source: 'promo', productId: 'CODE' }]] as [string, Partial<Subscription>][]) {
    assert.equal(premium(true, { sale, tier: 'premium' }, s).tier, 'max', who);
  }
  assert.equal(premium(true, { sale, tier: 'premium' }, { status: 'canceled' }).period, true, '취소해 둠');
});

test('원화가 아니면 절약을 말하지 않는다', () => {
  assert.equal(free('max', false, { products: store(ids, { currency: 'USD', amount: 14.99 }) }).save, 0);
});

test('화면: 표 위 · 표 아래 자리, 칸마다 자기 주기, 바꿀 때 옛 상품을 넘긴다', () => {
  const src = readFileSync('app/subscribe.tsx', 'utf8');
  const at = (x: string) => { const i = src.indexOf(x); assert.ok(i > 0, x); return i; };
  assert.ok(at("{toggle === 'both'") < at('<PlanTable products={pick.cols}') && at('<PlanTable products={pick.cols}') < at("{toggle === 'max' ? periodRow("));
  assert.ok(at("{toggle === 'max' ? periodRow(") < at('<BuyBtn\n              label={period'));
  assert.match(src, /c\.year \? '\/년' : '\/월'/);
  // 안드로이드는 옛 상품을 알려 줘야 구독이 둘이 되지 않는다 — 맥스를 쓰는 사람의 주기 바꾸기도
  assert.match(src, /purchase\(picked, \{ \.\.\.\(upgrade \|\| period \? \{ upgradeFrom: isStoreSub\(sub\) \? sub\.productId : null, deal, sub \} : \{\}\), onAttached:/);
  // 대기자 값이 뜨기 전에 눌러도 원래 값으로 결제창을 열지 않고, 값을 다시 받는다(12/31)
  const bill = readFileSync('src/services/billingService.ts', 'utf8');
  const guard = bill.indexOf('if (opts?.sub && opts.upgradeFrom && !opts.deal && productId === MAX_MONTHLY)');
  assert.ok(guard > 0 && guard < bill.indexOf('const undo = await markWaiting(uid, want);'));
  assert.match(src, /setDealTry\(\(n\) => n \+ 1\); throw e;/);
  // 맥스를 쓰는 사람도 스토어 목록을 받아야 연간이 있는지 안다
  assert.match(src, /if \(!storeReady \|\| \(max && !inTrial && !isStoreSub\(sub\)\)\) return;/);
  // 하루로 쪼갠 말은 맥스에 쓰지 않는다(12/25 대표: 맥스를 떠밀지 않는다)
  assert.match(src, /\{isMaxProduct\(pickedProduct\.id\) \? null : \(\s*<Text style=\{s\.dayTxt\}>/);
});
