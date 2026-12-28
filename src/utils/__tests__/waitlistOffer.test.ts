/**
 * 대기자 혜택(2026-11-28 — 결제 수단을 등록해야 무료 기간 시작) — 앱 · 서버 사본이 같은 답을 내는지,
 * 구독 값 정리(normalizeSub)가 새 자격(eligible · waitlistDays)을 지키는지.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerOf, phoneDashes, waitlistPhone, waitlistOffer, OFFER_LABEL, OFFER_TAG, WAITLIST_IOS } from '../waitlistOffer';
import * as server from '../../../functions/src/offerPure';
import { normalizeSub } from '../subscription';
import { readFileSync } from 'node:fs';
import { PRODUCTS, YEARLY_PRODUCTS, isMaxProduct } from '../../config/entitlements';

test('명단 일수 → 혜택: 90 = 3개월, 30 = 1개월, 모르면 3개월', () => {
  assert.equal(offerOf(90), 'm3');
  assert.equal(offerOf(30), 'm1');
  assert.equal(offerOf(60), 'm3');
  assert.equal(offerOf(59), 'm1');
  assert.equal(offerOf(undefined), 'm3');
  assert.equal(OFFER_LABEL[offerOf(30)], '1개월');
  assert.equal(OFFER_TAG.m3, 'waitlist-3m');
});

test('앱 · 서버 offerOf 가 같은 답', () => {
  for (const d of [undefined, null, 0, 1, 7, 29, 30, 31, 59, 60, 61, 90, 120, 400]) {
    assert.equal(offerOf(d), server.offerOf(d), `days=${d}`);
  }
});

test('아이폰 전용 상품 — 3개월 · 1개월이 다르고, 일반 상품 · MAX와 섞이지 않는다', () => {
  assert.equal(WAITLIST_IOS[offerOf(90)], 'mt_pro_monthly_wait3m');
  assert.equal(WAITLIST_IOS[offerOf(30)], 'mt_pro_monthly_wait1m');
  for (const id of Object.values(WAITLIST_IOS)) {
    assert.ok(![...PRODUCTS, ...YEARLY_PRODUCTS].some((p) => p.id === id || id.startsWith(`${p.id}:`)), id);
    assert.equal(isMaxProduct(id), false);
  }
});

test('코드는 쓰지 않는다(12/25 대표) — 무료 기간이 없거나 이미 쓴 계정이면 결제창을 열지 않는다', () => {
  const store = readFileSync('src/services/storeIap.native.ts', 'utf8');
  const f = store.slice(store.indexOf('export async function buyWaitlistProduct'), store.indexOf('/** 결제는 끝났는데'));
  assert.ok(f.indexOf("return 'missing'") < f.indexOf('purchaseStoreProduct') && f.indexOf("return 'used'") < f.indexOf('purchaseStoreProduct'));
  assert.match(f, /introPrice\?\.price !== 0/);
  for (const p of ['app/subscribe.tsx', 'app/profile/waitlist.tsx', 'src/services/billingService.ts', 'functions/src/subscription.ts']) {
    assert.doesNotMatch(readFileSync(p, 'utf8'), /offerCode|redeemCode|오퍼 코드/, p);
  }
});

test('normalizeSub 가 무료 자격을 지킨다 · 깨진 값은 버린다', () => {
  const ok = normalizeSub({ tier: 'free', status: 'none', waitlist: 'eligible', waitlistDays: 30 });
  assert.equal(ok.waitlist, 'eligible');
  assert.equal(ok.waitlistDays, 30);
  assert.equal(waitlistOffer(ok), 'm1');
  const bad = normalizeSub({ waitlist: 'yes', waitlistDays: -3 });
  assert.equal(bad.waitlist, undefined);
  assert.equal(bad.waitlistDays, undefined);
  assert.equal(normalizeSub({ waitlistDays: '90' }).waitlistDays, undefined);
  assert.equal(normalizeSub({ waitlistDays: Number.NaN }).waitlistDays, undefined);
});

test('무료 자격은 eligible 일 때만 — 이미 시작했거나 명단에 없으면 없음', () => {
  assert.equal(waitlistOffer(normalizeSub({ waitlist: 'eligible' })), 'm3');
  assert.equal(waitlistOffer(normalizeSub({ waitlist: 'claimed', waitlistDays: 90 })), null);
  assert.equal(waitlistOffer(normalizeSub({ waitlist: 'none' })), null);
  assert.equal(waitlistOffer(null), null);
});

test('사전 신청 휴대폰 번호 — 하이픈 · 띄어쓰기 · +82 를 같은 번호로, 휴대폰이 아니면 null', () => {
  for (const v of ['01012345678', '010-1234-5678', '010 1234 5678', '010.1234.5678', '+82 10-1234-5678', '821012345678']) {
    assert.equal(waitlistPhone(v), '01012345678', v);
  }
  assert.equal(waitlistPhone('011-234-5678'), '0112345678');
  for (const v of ['', '0212345678', '0101234567890', '010-1234', 'ABCD1234']) assert.equal(waitlistPhone(v), null, v);
});

test('번호를 치는 동안 하이픈 — 지워도 다시 붙여도 숫자는 그대로', () => {
  assert.equal(phoneDashes('010'), '010');
  assert.equal(phoneDashes('0101'), '010-1');
  assert.equal(phoneDashes('0101234'), '010-1234');
  assert.equal(phoneDashes('01012345'), '010-123-45');
  assert.equal(phoneDashes('01012345678'), '010-1234-5678');
  assert.equal(phoneDashes('010123456789'), '010-1234-5678');
  assert.equal(phoneDashes('+82 10 1234 5678'), '010-1234-5678');
});
