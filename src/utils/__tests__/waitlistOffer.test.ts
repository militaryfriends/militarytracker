/**
 * 대기자 혜택(2026-11-28 — 결제 수단을 등록해야 무료 기간 시작) — 앱 · 서버 사본이 같은 답을 내는지,
 * 구독 값 정리(normalizeSub)가 새 자격(eligible · waitlistDays)을 지키는지.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerOf, parseOfferCodes, phoneDashes, waitlistPhone, waitlistOffer, OFFER_LABEL, OFFER_TAG } from '../waitlistOffer';
import * as server from '../../../functions/src/offerPure';
import { normalizeSub } from '../subscription';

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

test('오퍼 코드 목록 읽기 — 머리글 · 중복 · 짧은 낱말 · 숫자만인 칸은 빠진다', () => {
  const csv = 'Offer Code,Reference,Expires\nAB12CD34EF56GH78,waitlist,20270630\nAB12CD34EF56GH78,waitlist,20270630\n"ZXCV9876ASDF5432"\nshort,SHORT1\nlower12345678';
  const want = ['AB12CD34EF56GH78', 'ZXCV9876ASDF5432'];
  assert.deepEqual(parseOfferCodes(csv), want);
  assert.deepEqual(server.parseOfferCodes(csv), want);
  assert.deepEqual(server.parseOfferCodes(['AB12CD34EF56GH78', 'QWER1234TYUI5678']), ['AB12CD34EF56GH78', 'QWER1234TYUI5678']);
});

test('App Store 코드 사용 주소 — 앱 id 와 코드가 들어간다', () => {
  const u = server.redeemUrl('AB12CD34EF56GH78');
  assert.equal(u, 'https://apps.apple.com/redeem?ctx=offercodes&id=6827046995&code=AB12CD34EF56GH78');
});

test('코드 만료일 — 그날 밤 23:59:59 한국 시각, 형식이 아니면 없음', () => {
  assert.equal(server.kstEndOfDay('2027-06-30'), '2027-06-30T14:59:59.000Z');
  assert.equal(server.kstEndOfDay('2027/06/30'), null);
  assert.equal(server.kstEndOfDay(''), null);
  assert.equal(server.kstEndOfDay(undefined), null);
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
