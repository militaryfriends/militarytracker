/**
 * 결제 흐름(2026-12-25) — 초대 코드도 결제 수단 등록 뒤 시작, 무료가 끝난 뒤 결제로 넘어가는 길.
 * 앱 사본(src/utils)과 서버(functions/src/*Pure.ts)가 같은 답을 내는지, 스토어 상태마다 sub 가 어떻게 바뀌는지.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as app from '../subscription';
import * as offer from '../waitlistOffer';
import { PRODUCTS, TRIAL_DAYS, YEARLY_PRODUCTS, playChangeMode } from '../../config/entitlements';
import { storeErrorCode } from '../storeError';
import { storeAsk, waitMark } from '../storeWait';
import { subNotices } from '../subNotice';
import * as srv from '../../../functions/src/subPure';
import * as srvOffer from '../../../functions/src/offerPure';
import { answeredLater, nextStoreSub, sameSub, type RcSub, type RcSubscriber } from '../../../functions/src/storePure';

const H = 3_600_000;
const D = 24 * H;
const T0 = Date.parse('2027-01-05T03:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();

/** 스토어 구독 하나만 가진 RevenueCat 답. 프리미엄은 'pro' 권한, 맥스는 'pro' · 'max' 둘 다 */
function rc(product: string, r: RcSub): RcSubscriber {
  const ent = { product_identifier: product, expires_date: r.expires_date, grace_period_expires_date: r.grace_period_expires_date };
  return {
    entitlements: { pro: ent, ...(product.startsWith('mt_max') ? { max: { ...ent } } : {}) },
    subscriptions: { [product]: r },
  };
}
const sub = (over: Partial<srv.Subscription> = {}): srv.Subscription => ({ ...srv.FREE_SUB, ...over });
/** 서버가 저장한 뒤의 값 */
const saved = (cur: srv.Subscription, s: RcSubscriber, now: number): srv.Subscription => {
  const n = nextStoreSub(cur, s, now);
  return n ? { ...n, updatedAt: iso(now) } : cur;
};

// ─── ① 초대 코드 ──────────────────────────────────────────────────────────
test('초대 코드: 한국 시각 2027-01-01 0시부터 결제 수단 등록이 필요하다(앱 · 서버 같음)', () => {
  const at = Date.parse('2027-01-01T00:00:00+09:00');
  for (const m of [offer, srvOffer]) {
    assert.equal(m.CODE_CARD_FROM, at);
    assert.equal(m.codeNeedsCard(at - 1), false);
    assert.equal(m.codeNeedsCard(at), true);
    assert.equal(m.codeNeedsCard(Date.parse('2026-12-31T14:59:59.999Z')), false);
    assert.equal(m.codeNeedsCard(Date.parse('2026-12-31T15:00:00.000Z')), true);
  }
});

test('초대 코드: 코드에 적힌 일수는 스토어 혜택 두 가지(90 · 30일)로 맞춘다', () => {
  for (const [days, want] of [[90, 90], [100, 90], [400, 90], [60, 90], [59, 30], [30, 30], [14, 30], [1, 30]] as const) {
    assert.equal(srvOffer.offerDays(days), want, `${days}일`);
    assert.equal(offer.offerOf(srvOffer.offerDays(days)), offer.offerOf(days), `${days}일 — 화면 글과 같은 혜택`);
  }
});

test('초대 코드: 이용 중 · 이미 자격 · 이미 받은 계정은 까닭이 나오고, 처음이거나 끝난 계정은 받는다', () => {
  const { codeBlock } = srvOffer;
  assert.equal(codeBlock({ pro: false, usedCode: false }), null);
  assert.equal(codeBlock({ pro: false, waitlist: 'none', usedCode: false }), null);
  assert.equal(codeBlock({ pro: true, usedCode: false }), 'using');
  assert.equal(codeBlock({ pro: false, waitlist: 'eligible', usedCode: false }), 'eligible');
  assert.equal(codeBlock({ pro: false, waitlist: 'claimed', usedCode: false }), 'used');
  assert.equal(codeBlock({ pro: false, waitlist: 'none', usedCode: true }), 'used');
  // 겹치면 더 정확한 까닭 — 자격만 있는 사람이 같은 코드를 또 넣으면 할 일을, 무료를 받은 사람에게는 '기간이 끝난 뒤 다시'라고 하지 않는다
  assert.equal(codeBlock({ pro: false, waitlist: 'eligible', usedCode: true }), 'eligible');
  assert.equal(codeBlock({ pro: true, waitlist: 'claimed', usedCode: false }), 'used');
  assert.equal(codeBlock({ pro: true, usedCode: true }), 'used');
});

// ─── 앱 · 서버 사본 ───────────────────────────────────────────────────────
test('normalizeSub · isProSub · isMaxSub: 앱과 서버가 같은 답', () => {
  assert.equal(app.RENEW_LEEWAY_MS, srv.RENEW_LEEWAY_MS);
  const ends = [null, undefined, 12345, 'garbage', iso(T0 - 4 * D), iso(T0 - 3 * D), iso(T0 - 1), iso(T0), iso(T0 + 1), iso(T0 + 40 * D)];
  let n = 0;
  for (const tier of ['pro', 'free', 'x']) {
    for (const status of ['none', 'trial', 'active', 'grace', 'expired', 'canceled', 'x']) {
      for (const source of ['none', 'ios', 'android', 'promo', 'admin', 'x']) {
        for (const expiresAt of ends) {
          for (const extra of [{}, { plan: 'max' }, { maxUntil: iso(T0 + D) }, { maxUntil: iso(T0 - D), waitlist: 'claimed' }]) {
            const raw = { tier, status, source, expiresAt, productId: 'mt_pro_monthly', waitlistFrom: 'code', waitlistDays: 90, checkedAt: iso(T0), ...extra };
            const a = app.normalizeSub(raw);
            const { checkedAt, ...b } = srv.normalizeSub(raw);
            assert.equal(checkedAt, iso(T0));
            assert.deepEqual(a, b);
            assert.equal(app.isProSub(a, T0), srv.isProSub(b, T0), JSON.stringify(raw));
            assert.equal(app.isMaxSub(a, T0), srv.isMaxSub(b, T0), JSON.stringify(raw));
            assert.equal(app.isStoreSub(a), srv.isStoreSub(b));
            n++;
          }
        }
      }
    }
  }
  assert.ok(n > 4000);
});

test('normalizeSub: 코드에서 온 자격을 지키고, 모르는 값은 버린다', () => {
  const s = app.normalizeSub({ waitlist: 'eligible', waitlistDays: 30, waitlistFrom: 'code' });
  assert.ok(offer.byInviteCode(s));
  assert.equal(offer.waitlistOffer(s), 'm1');
  assert.ok(!offer.byInviteCode(app.normalizeSub({ waitlist: 'eligible' })));
  assert.equal(app.normalizeSub({ waitlistFrom: 'friend' }).waitlistFrom, undefined);
  assert.equal(srv.normalizeSub({ waitlistFrom: 1, checkedAt: 'x' }).checkedAt, undefined);
});

// ─── ② 무료 → 결제 ────────────────────────────────────────────────────────
const codeEligible = sub({ waitlist: 'eligible', waitlistDays: 90, waitlistFrom: 'code' });
const listEligible = sub({ waitlist: 'eligible', waitlistDays: 90 });

test('무료 시작(안드로이드): 무료 체험으로 적고, 무료 동안도 끝난 뒤에도 PREMIUM이다', () => {
  const end = T0 + 92 * D;
  for (const cur of [codeEligible, listEligible]) {
    const s = saved(cur, rc('mt_pro_monthly:monthly', { store: 'play_store', period_type: 'trial', purchase_date: iso(T0), expires_date: iso(end) }), T0 + 5000);
    assert.equal(s.status, 'trial');
    assert.equal(s.waitlist, 'claimed');
    assert.equal(s.source, 'android');
    assert.equal(s.trialUsed, true);
    assert.equal(s.maxUntil, undefined);
    assert.equal(s.waitlistFrom, cur.waitlistFrom);
    assert.ok(srv.isProSub(s, end - 1000) && !srv.isMaxSub(s, T0 + D));
    assert.equal(app.planOf(s, T0 + D), 'premium');
    assert.equal(app.subPhase(s, T0 + D), 'renews');
  }
});

test('무료 시작(아이폰 전용 상품): 무료 체험으로 적고, 끝나면 같은 상품이 PREMIUM으로 이어진다', () => {
  for (const [days, len] of [[90, 89], [90, 92], [30, 28], [30, 31]] as const) {
    const product = offer.WAITLIST_IOS[offer.offerOf(days)];
    const end = T0 + len * D;
    const base = { store: 'app_store', purchase_date: iso(T0), expires_date: iso(end) };
    for (const r of [{ period_type: 'trial' }, { period_type: 'normal', price: { amount: 0, currency: 'KRW' } }]) {
      const s = saved({ ...listEligible, waitlistDays: days }, rc(product, { ...base, ...r }), T0 + 5000);
      assert.equal(s.status, 'trial', JSON.stringify(r));
      assert.equal(app.planOf(s, T0 + 5000), 'premium');
      assert.equal(s.source, 'ios');
      const paid = saved(s, rc(product, { ...base, period_type: 'normal', price: { amount: 9900, currency: 'KRW' }, purchase_date: iso(end), expires_date: iso(end + 30 * D) }), end + H);
      assert.equal(paid.status, 'active');
      assert.equal(app.planOf(paid, end + H), 'premium');
    }
  }
});

test('일반 무료 체험(12/25 대표: 14일): 앱 · 서버의 일수가 같고, 끝나기 전에 세 번 알린다', () => {
  const server = /const TRIAL_DAYS = (\d+);/.exec(readFileSync('functions/src/subscription.ts', 'utf8'))?.[1];
  assert.equal(Number(server), TRIAL_DAYS);
  assert.equal(TRIAL_DAYS, 14);
  const n = subNotices(sub({ tier: 'pro', status: 'trial', source: 'ios', expiresAt: iso(T0 + TRIAL_DAYS * D) }), T0);
  assert.deepEqual(n.map((x) => x.key), ['trial-7', 'trial-2', 'trial-last']);
  // 한국 스토어의 결제 동의 안내는 일주일 전 알림에 있다 — 7일 체험일 때는 이 알림이 없었다
  assert.ok(/스토어가 물을 때 동의/.test(n[0].body), n[0].body);
});

test('구독 화면의 다음 결제 줄: 전용 상품 · 안드로이드 요금제 이름도 가격표의 상품으로 찾는다', () => {
  const list = [...PRODUCTS, ...YEARLY_PRODUCTS].map((p) => p.id);
  for (const id of Object.values(offer.WAITLIST_IOS)) assert.equal(offer.listedProductId(id), 'mt_pro_monthly');
  assert.equal(offer.listedProductId('mt_pro_monthly:monthly'), 'mt_pro_monthly');
  assert.equal(offer.listedProductId('mt_max_yearly:yearly'), 'mt_max_yearly');
  for (const id of [...Object.values(offer.WAITLIST_IOS), ...list]) assert.ok(list.includes(offer.listedProductId(id)), id);
  assert.equal(offer.listedProductId(null), '');
});

test('무료가 끝나고 자동 결제: 쓰던 PREMIUM이 그대로 이어진다. 그 사이 한순간도 잠기지 않는다', () => {
  const end = T0 + 90 * D;
  const free = saved(codeEligible, rc('mt_pro_monthly', { store: 'app_store', period_type: 'trial', purchase_date: iso(T0), expires_date: iso(end) }), T0);
  // 결제됐는데 아직 아무도 안 물어본 때 — 사흘까지 열려 있고, 그동안 '확인하는 중'
  for (const late of [1000, 12 * H, 2.9 * D]) {
    assert.ok(srv.isProSub(free, end + late), `${late}`);
    assert.equal(app.subPhase(free, end + late), 'checking');
    assert.ok(app.subOverdue(free, end + late));
    assert.ok(srv.storeCheckDue(free, end + late));
  }
  assert.ok(!srv.isProSub(free, end + 3 * D + 1000));
  const paid = saved(free, rc('mt_pro_monthly', {
    store: 'app_store', period_type: 'normal', price: { amount: 9900, currency: 'KRW' }, purchase_date: iso(end), expires_date: iso(end + 30 * D),
  }), end + 2 * D);
  assert.equal(paid.status, 'active');
  assert.equal(paid.expiresAt, iso(end + 30 * D));
  assert.equal(paid.waitlist, 'claimed');
  assert.ok(srv.isProSub(paid, end + 2 * D) && !srv.isMaxSub(paid, end + 2 * D));
  assert.equal(app.planOf(paid, end + 2 * D), 'premium');
});

test('무료 중 해지: 끝나는 날까지 쓰고 바로 닫힌다(사흘 여유는 자동 갱신 중인 사람만)', () => {
  const end = T0 + 90 * D;
  const free = saved(listEligible, rc('mt_pro_monthly', { store: 'app_store', period_type: 'trial', purchase_date: iso(T0), expires_date: iso(end) }), T0);
  const off = saved(free, rc('mt_pro_monthly', { store: 'app_store', period_type: 'trial', purchase_date: iso(T0), expires_date: iso(end), unsubscribe_detected_at: iso(T0 + D) }), T0 + D);
  assert.equal(off.status, 'canceled');
  assert.equal(app.subPhase(off, T0 + D), 'until');
  assert.ok(srv.isProSub(off, end - 1000));
  assert.ok(!srv.isProSub(off, end + 1000));
});

test('결제 실패(유예): 유예가 끝나는 때까지 열고, 끝나면 만료', () => {
  const end = T0 + 30 * D;
  const cur = sub({ tier: 'pro', status: 'active', source: 'ios', productId: 'mt_pro_monthly', expiresAt: iso(end) });
  const r: RcSub = { store: 'app_store', period_type: 'normal', expires_date: iso(end), grace_period_expires_date: iso(end + 16 * D), billing_issues_detected_at: iso(end) };
  const g = saved(cur, rc('mt_pro_monthly', r), end + H);
  assert.equal(g.status, 'grace');
  assert.equal(g.expiresAt, iso(end + 16 * D));
  assert.ok(srv.isProSub(g, end + 15 * D) && !srv.isProSub(g, end + 16 * D + 1000));
  const over = saved(g, rc('mt_pro_monthly', r), end + 17 * D);
  assert.equal(over.status, 'expired');
  assert.equal(over.tier, 'free');
});

test('환불 · 이전: 스토어가 끝났다고 하면 바로 닫힌다', () => {
  const cur = sub({ tier: 'pro', status: 'active', source: 'android', productId: 'mt_pro_yearly:yearly', expiresAt: iso(T0 + 300 * D) });
  const refunded = saved(cur, rc('mt_pro_yearly:yearly', { store: 'play_store', expires_date: iso(T0 - 1000), refunded_at: iso(T0 - 1000) }), T0);
  assert.equal(refunded.status, 'expired');
  assert.ok(!srv.isProSub(refunded, T0));
  // 다른 앱 계정이 복원해 가면 이 계정에는 아무것도 남지 않는다
  const moved = saved(cur, {}, T0);
  assert.equal(moved.status, 'expired');
  assert.equal(nextStoreSub(moved, {}, T0), null);
});

test('구글 갱신 순간의 빈틈: 자동 갱신이 켜진 채 막 지났으면 만료로 적지 않는다', () => {
  const end = T0;
  const cur = sub({ tier: 'pro', status: 'active', source: 'android', productId: 'mt_pro_monthly:monthly', expiresAt: iso(end) });
  const r: RcSub = { store: 'play_store', period_type: 'normal', expires_date: iso(end) };
  const soon = saved(cur, rc('mt_pro_monthly:monthly', r), end + 2 * H);
  assert.ok(sameSub(cur, soon));
  assert.ok(srv.isProSub(soon, end + 2 * H));
  // 한동안 앱을 안 열어 기록이 낡았거나, 해지했다 다시 켰거나, 산 것을 아직 못 적은 사람도 이 빈틈에 잠기지 않는다
  for (const old of [
    { ...cur, status: 'trial' as const, expiresAt: iso(end - 60 * D) },
    { ...cur, status: 'canceled' as const },
    { ...cur, tier: 'free' as const, status: 'expired' as const, expiresAt: iso(end - 40 * D) },
    sub({ waitlist: 'eligible', waitlistDays: 30 }),
  ]) {
    const next = saved(old, rc('mt_pro_monthly:monthly', r), end + 2 * H);
    assert.deepEqual([next.status, next.expiresAt, srv.isProSub(next, end + 2 * H)], ['active', iso(end), true]);
    assert.equal(nextStoreSub(next, rc('mt_pro_monthly:monthly', r), end + 7 * H)?.status, 'expired');
  }
  // 코드 · 관리자 지급으로 쓰는 중이면 확인될 때까지 그쪽을 둔다
  const given = sub({ tier: 'pro', status: 'active', source: 'admin', plan: 'max', expiresAt: iso(end + 20 * D) });
  assert.equal(nextStoreSub(given, rc('mt_pro_monthly:monthly', r), end + 2 * H), null);
  assert.equal(nextStoreSub(cur, rc('mt_pro_monthly:monthly', r), end + 7 * H)?.status, 'expired');
  assert.equal(nextStoreSub(cur, rc('mt_pro_monthly:monthly', { ...r, unsubscribe_detected_at: iso(end - D) }), end + H)?.status, 'expired');
  // 아이폰도 레베뉴캣이 갱신을 늦게 알 수 있다 : 여섯 시간까지 잠그지 않는다(12/31). 해지했거나 환불받은 사람은 바로 끝난다
  const ios = { ...cur, source: 'ios' as const, productId: 'mt_pro_monthly' }, ir = { ...r, store: 'app_store' };
  const kept = nextStoreSub(ios, rc('mt_pro_monthly', ir), end + H);
  assert.deepEqual([kept?.tier, kept?.status, kept?.source], ['pro', 'active', 'ios']);
  assert.equal(nextStoreSub(ios, rc('mt_pro_monthly', ir), end + 7 * H)?.status, 'expired');
  assert.equal(nextStoreSub(ios, rc('mt_pro_monthly', { ...ir, unsubscribe_detected_at: iso(end - D) }), end + H)?.status, 'expired');
  assert.equal(nextStoreSub(ios, rc('mt_pro_monthly', { ...ir, refunded_at: iso(end - D) }), end + H)?.status, 'expired');
});

test('다시 구독 · 요금제 바꾸기: MAX를 내리면 MAX 표시도 없어진다', () => {
  const cur = sub({ tier: 'free', status: 'expired', source: 'ios', productId: 'mt_max_monthly', plan: 'max', expiresAt: iso(T0 - 40 * D) });
  const paid = { store: 'app_store', period_type: 'normal', price: { amount: 9900, currency: 'KRW' }, purchase_date: iso(T0), expires_date: iso(T0 + 30 * D) };
  const again = saved(cur, rc('mt_pro_monthly', paid), T0);
  assert.equal(again.status, 'active');
  assert.equal(again.plan, undefined);
  assert.ok(!('plan' in again));
  const up = saved(again, rc('mt_max_yearly', { ...paid, expires_date: iso(T0 + 365 * D) }), T0);
  assert.equal(up.plan, 'max');
  assert.equal(app.planOf(up, T0), 'max');
});

test('무료 자격과 다른 경로가 겹칠 때', () => {
  const paid = { store: 'app_store', period_type: 'normal', price: { amount: 9900, currency: 'KRW' }, purchase_date: iso(T0 - 5 * D), expires_date: iso(T0 + 25 * D) };
  // 코드 · 명단으로 온 자격 — 산 상품 그대로 프리미엄이다. 맥스는 붙지 않는다
  const code = saved(codeEligible, rc('mt_pro_monthly', paid), T0);
  assert.equal(code.waitlist, 'claimed');
  assert.equal(code.maxUntil, undefined);
  const list = saved(listEligible, rc('mt_pro_monthly', paid), T0);
  assert.equal(list.waitlist, 'claimed');
  assert.equal(list.maxUntil, undefined);
  // 이미 맥스로 약속해 적어 둔 날은 줄이지 않는다
  const promised = saved({ ...list, maxUntil: iso(T0 + 50 * D) }, rc('mt_pro_monthly', { ...paid, expires_date: iso(T0 + 55 * D) }), T0 + 26 * D);
  assert.equal(promised.maxUntil, iso(T0 + 50 * D));
  // 테스터(12월 코드 · 관리자 지급) — 약속한 날까지는 맥스
  const tester = sub({ tier: 'pro', status: 'active', source: 'promo', productId: 'CODE', plan: 'max', expiresAt: iso(T0 + 60 * D) });
  const bought = saved(tester, rc('mt_pro_monthly', paid), T0);
  assert.equal(bought.maxUntil, iso(T0 + 60 * D));
  assert.equal(bought.plan, undefined);
  assert.ok(srv.isMaxSub(bought, T0 + 20 * D));
  // 스토어 구독이 없거나 끝났으면 코드 · 관리자 지급은 그대로
  assert.equal(nextStoreSub(tester, {}, T0), null);
  assert.equal(nextStoreSub(tester, rc('mt_pro_monthly', { ...paid, expires_date: iso(T0 - D) }), T0), null);
  // 기한 없는 맥스 지급은 스토어 구독이 있어도 그대로
  assert.equal(nextStoreSub({ ...tester, source: 'admin', expiresAt: null }, rc('mt_pro_monthly', paid), T0), null);
});

test('무료 중에 MAX로 올리면 바로 MAX — 자격은 다 쓴 것으로 남고, MAX를 끊으면 스토어에 남은 것만 쓴다', () => {
  const end = T0 + 90 * D; const day3 = T0 + 3 * D;
  const max = { period_type: 'normal', price: { amount: 19900, currency: 'KRW' }, purchase_date: iso(day3) };
  for (const from of [codeEligible, listEligible]) {
    // 아이폰 — 레베뉴캣은 옛 무료와 맥스를 둘 다 살아 있다고 알려 줄 수 있다. 그때도 맥스로 본다
    const wait = offer.WAITLIST_IOS.m3;
    const old: RcSub = { store: 'app_store', period_type: 'trial', purchase_date: iso(T0), expires_date: iso(end) };
    const free = saved(from, rc(wait, old), T0 + 5000);
    const month = iso(day3 + 30 * D);
    const both = rc('mt_max_monthly', { ...max, store: 'app_store', expires_date: month });
    const up = saved(free, { ...both, subscriptions: { ...both.subscriptions, [wait]: old } }, day3 + 5000);
    assert.deepEqual([up.status, up.plan, up.waitlist, up.expiresAt], ['active', 'max', 'claimed', month]);
    assert.equal(app.planOf(up, day3 + D), 'max');
    // 맥스를 끊고 그 달이 지났다 — 옛 무료가 살아 있으면 프리미엄으로 돌아가고, 없으면 끝난다
    const back = saved(up, rc(wait, old), day3 + 31 * D);
    assert.deepEqual([back.status, app.planOf(back, day3 + 31 * D), back.expiresAt], ['trial', 'premium', iso(end)]);
    const gone = saved(up, rc('mt_max_monthly', { ...max, store: 'app_store', expires_date: month, unsubscribe_detected_at: iso(day3 + D) }), day3 + 31 * D);
    assert.equal(app.planOf(gone, day3 + 31 * D), 'free');
    // 안드로이드 — 옛 구독이 맥스로 바뀌고 결제일은 무료가 끝나던 날 그대로
    const play = saved(from, rc('mt_pro_monthly:monthly', { ...old, store: 'play_store' }), T0 + 5000);
    const swapped = saved(play, rc('mt_max_monthly:monthly', { ...max, store: 'play_store', expires_date: iso(end) }), day3 + 5000);
    assert.deepEqual([swapped.status, swapped.plan, swapped.waitlist, swapped.expiresAt], ['active', 'max', 'claimed', iso(end)]);
  }
});

test('권한을 상품에 안 붙인 실수가 있어도 돈 낸 사람은 열린다', () => {
  const s = saved(sub(), { subscriptions: { 'mt_max_yearly:yearly': { store: 'play_store', period_type: 'normal', expires_date: iso(T0 + 200 * D) } } }, T0);
  assert.equal(s.status, 'active');
  assert.equal(s.plan, 'max');
  assert.equal(nextStoreSub(sub(), { subscriptions: { other_app_product: { store: 'play_store', expires_date: iso(T0 + D) } } }, T0), null);
});

test('바뀐 것이 없으면 같은 값 — 확인한 때(checkedAt)는 보지 않는다', () => {
  const r = rc('mt_pro_monthly', { store: 'app_store', period_type: 'normal', price: { amount: 9900 }, purchase_date: iso(T0), expires_date: iso(T0 + 30 * D) });
  const s = saved(sub(), r, T0);
  assert.ok(sameSub({ ...s, checkedAt: iso(T0) }, nextStoreSub(s, r, T0 + D)!));
});

test('스토어에 다시 묻는 때: 살아 있으면 반나절, 지났거나 끝났으면 10분, 코드 · 관리자 지급은 묻지 않는다', () => {
  const live = sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + 10 * D) });
  assert.ok(srv.storeCheckDue(live, T0));
  assert.ok(!srv.storeCheckDue({ ...live, checkedAt: iso(T0 - 11 * H) }, T0));
  assert.ok(srv.storeCheckDue({ ...live, checkedAt: iso(T0 - 12 * H) }, T0));
  const over = { ...live, expiresAt: iso(T0 - H) };
  assert.ok(!srv.storeCheckDue({ ...over, checkedAt: iso(T0 - 9 * 60_000) }, T0));
  assert.ok(srv.storeCheckDue({ ...over, checkedAt: iso(T0 - 10 * 60_000) }, T0));
  assert.ok(srv.storeCheckDue({ ...over, tier: 'free', status: 'expired', checkedAt: iso(T0 - H) }, T0));
  for (const source of ['promo', 'admin', 'none'] as const) assert.ok(!srv.storeCheckDue({ ...live, source }, T0));
});

test('늦게 온 옛 답은 쓰지 않는다 — 더 나중에 물은 답이 이미 적혀 있을 때만', () => {
  const paid = sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + 30 * D), checkedAt: iso(T0) });
  assert.ok(answeredLater(paid, iso(T0 - 1)));
  assert.ok(!answeredLater(paid, iso(T0)));
  assert.ok(!answeredLater(paid, iso(T0 + 1)));
  assert.ok(!answeredLater(sub(), iso(T0))); // 스토어에 물어본 적 없는 계정
});

test('앱이 서버에 다시 묻는 간격: 지난 채면 1분, 끝난 스토어 구독은 10분, 살아 있으면 6시간, 나머지는 묻지 않는다', () => {
  const live = sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + 10 * D) });
  assert.equal(app.recheckEvery(live, T0), 6 * H);
  assert.equal(app.recheckEvery({ ...live, expiresAt: iso(T0 - H) }, T0), 60_000);
  const gone = { ...live, tier: 'free' as const, status: 'expired' as const, expiresAt: iso(T0 - H) };
  assert.equal(app.recheckEvery(gone, T0), srv.STORE_RECHECK_ENDED_MS); // 앱이 더 느리면 늦게 결제한 사람이 잠긴 채로 있다
  assert.equal(app.recheckEvery({ ...gone, source: 'promo' }, T0), null);
  assert.equal(app.recheckEvery({ ...live, source: 'admin' }, T0), null);
  assert.equal(app.recheckEvery({ ...live, source: 'admin', expiresAt: iso(T0 - H) }, T0), 60_000);
  for (const none of [sub(), null, undefined]) assert.equal(app.recheckEvery(none, T0), null);
});

test('다른 스토어에서 산 구독은 이 폰에서 올리지 않는다 — 구독이 둘이 되어 돈이 두 번 나간다', () => {
  for (const source of ['ios', 'android'] as const) {
    assert.equal(app.fromOtherStore(sub({ tier: 'pro', status: 'active', source }), source), false);
    assert.equal(app.fromOtherStore(sub({ tier: 'pro', status: 'active', source }), source === 'ios' ? 'android' : 'ios'), true);
  }
  for (const source of ['promo', 'admin', 'none'] as const) assert.equal(app.fromOtherStore(sub({ source }), 'ios'), false);
});

test('구글에서 올리기: 1년 구독에서 월 구독으로 갈 때만 새 가격을 받는다 — 1년치 차액이 한 번에 나가지 않게', () => {
  assert.equal(playChangeMode('mt_pro_yearly', 'mt_max_monthly'), 'CHARGE_FULL_PRICE');
  assert.equal(playChangeMode('mt_pro_yearly:p1y', 'mt_max_monthly:p1m'), 'CHARGE_FULL_PRICE');
  assert.equal(playChangeMode('mt_pro_monthly:p1m', 'mt_max_monthly:p1m'), 'CHARGE_PRORATED_PRICE');
  assert.equal(playChangeMode('mt_pro_monthly', 'mt_max_yearly'), 'CHARGE_PRORATED_PRICE');
  assert.equal(playChangeMode('mt_pro_yearly', 'mt_max_yearly'), 'CHARGE_PRORATED_PRICE');
  // 무료가 한 달 넘게 남았으면 차액 방식이 버튼에 적힌 월 가격보다 많이 받는다(12/31)
  for (const [d, m] of [[89, 'CHARGE_FULL_PRICE'], [31, 'CHARGE_FULL_PRICE'], [30, 'CHARGE_PRORATED_PRICE'], [14, 'CHARGE_PRORATED_PRICE']] as const) {
    assert.equal(playChangeMode('mt_pro_monthly:monthly', 'mt_max_monthly:monthly', d * D), m, String(d));
    if (m === 'CHARGE_PRORATED_PRICE') assert.ok(((19900 - 9900) / 30) * d <= 19900);
  }
  assert.equal(playChangeMode('mt_pro_monthly', 'mt_max_yearly', 89 * D), 'CHARGE_PRORATED_PRICE');
});

test('구독 화면에 할 말: 결제일 · 끝나는 날 · 자동 결제 없음을 섞지 않는다', () => {
  const s = (over: Partial<srv.Subscription>) => app.subPhase(sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + D), ...over }), T0);
  assert.equal(s({}), 'renews');
  assert.equal(s({ status: 'trial', source: 'android' }), 'renews');
  assert.equal(s({ status: 'canceled' }), 'until');
  assert.equal(s({ status: 'grace' }), 'until');
  assert.equal(s({ source: 'promo' }), 'gift');
  assert.equal(s({ source: 'admin' }), 'gift');
  assert.equal(s({ source: 'admin', expiresAt: null }), 'forever');
  assert.equal(s({ expiresAt: iso(T0 - H) }), 'checking');
  assert.ok(!app.subOverdue(sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + D) }), T0));
  assert.ok(!app.subOverdue(sub({ tier: 'free', status: 'expired', source: 'ios', expiresAt: iso(T0 - D) }), T0));
  assert.ok(app.subOverdue(sub({ tier: 'pro', status: 'active', source: 'promo', expiresAt: iso(T0 - D) }), T0));
});

// ─── 앱을 켤 때 무엇으로 확인하나 ──────────────────────────────────────────
test('무료 자격만 있는 계정은 서버에만 묻는다 — 기기의 구매를 올리면 같은 폰의 다른 계정 구독이 옮겨진다', () => {
  const free = sub({ waitlist: 'eligible', waitlistDays: 90 });
  assert.deepEqual(storeAsk(free, null, T0), { ask: 'server', want: null, stale: false });
  // 버튼을 누른 계정만 기기까지. 결제 직후 앱이 꺼지고 한참 뒤에 켜도 시작될 때까지 이어서 본다
  assert.deepEqual(storeAsk(free, waitMark('pro', T0 - 30 * D), T0), { ask: 'device', want: 'pro', stale: false });
  assert.deepEqual(storeAsk(sub(), null, T0), { ask: null, want: null, stale: false });
});
test('결제창을 연 계정은 이레 동안 기기까지 확인하고, 열렸거나 지났거나 깨진 표시는 지운다', () => {
  const paid = sub({ tier: 'pro', status: 'active', source: 'ios', expiresAt: iso(T0 + 20 * D) });
  assert.equal(storeAsk(sub(), waitMark('pro', T0 - 6 * D), T0).ask, 'device');
  assert.deepEqual(storeAsk(paid, waitMark('max', T0 - H), T0), { ask: 'device', want: 'max', stale: false }); // MAX로 올리는 중
  const drop = { ask: null, want: null, stale: true };
  assert.deepEqual(storeAsk(paid, waitMark('pro', T0 - H), T0), drop);
  assert.deepEqual(storeAsk(sub(), waitMark('pro', T0 - 8 * D), T0), drop);
  for (const bad of ['{', 'null', '{}']) assert.deepEqual(storeAsk(sub(), bad, T0), drop);
});

// ─── 스토어 오류 이름 ─────────────────────────────────────────────────────
test('스토어 오류: 아이폰 · 안드로이드의 다른 이름을 하나로 맞춘다', () => {
  assert.equal(storeErrorCode({ code: '6', readableErrorCode: 'PRODUCT_ALREADY_PURCHASED' }), 'PRODUCT_ALREADY_PURCHASED');
  assert.equal(storeErrorCode({ code: '6', readableErrorCode: 'ProductAlreadyPurchasedError' }), 'PRODUCT_ALREADY_PURCHASED');
  assert.equal(storeErrorCode({ code: 7, readableErrorCode: 'ReceiptAlreadyInUseError' }), 'RECEIPT_ALREADY_IN_USE');
  assert.equal(storeErrorCode({ code: '20', readableErrorCode: 'PaymentPendingError' }), 'PAYMENT_PENDING_ERROR');
  assert.equal(storeErrorCode({ code: '16', readableErrorCode: 'UNKNOWN_BACKEND_ERROR' }), 'UNKNOWN_BACKEND_ERROR');
  assert.equal(storeErrorCode(new Error('x')), '');
  assert.equal(storeErrorCode(null), '');
});
