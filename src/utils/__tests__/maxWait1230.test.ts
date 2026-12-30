/** 무료 기간 중인 대기자가 MAX 로 올릴 때의 값(12/30 대표): 무료로 남은 달만큼 월 9,900원, 그 뒤 월 19,900원 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_WAIT_IOS, MAX_WAIT_TAGS, dealFits, isMaxWaitTag, maxWaitMonths } from '../maxWait';
import { WAITLIST_TAGS } from '../waitlistOffer';
import { normalizeSub } from '../subscription';
import type { Subscription } from '../../types';

const at = (s: string) => new Date(`${s}T12:00:00`).getTime();
const iso = (s: string) => new Date(`${s}T12:00:00`).toISOString();
const wait = (o: Partial<Subscription> = {}) => normalizeSub({ tier: 'pro', status: 'trial', source: 'android', productId: 'mt_pro_monthly:p1m', expiresAt: iso('2027-04-01'), trialUsed: true, waitlist: 'claimed', waitlistDays: 90, ...o });

test('3개월 받은 사람: 올린 날부터 무료가 끝나던 날까지 남은 달만', () => {
  for (const [day, n] of [['2027-01-01', 3], ['2027-01-31', 3], ['2027-02-01', 2], ['2027-02-20', 2], ['2027-03-01', 1], ['2027-03-31', 1]] as const) {
    assert.equal(maxWaitMonths(wait(), true, at(day)), n, day);
  }
  assert.equal(maxWaitMonths(wait(), true, at('2027-04-01')), null, '무료가 끝난 순간부터는 없다');
});

test('1개월 받은 사람은 언제 올려도 첫 달만', () => {
  for (const d of ['2027-01-01', '2027-01-15', '2027-01-31']) assert.equal(maxWaitMonths(wait({ waitlistDays: 30, expiresAt: iso('2027-02-01') }), true, at(d)), 1, d);
});

test('받은 달보다 길게 주지 않는다: 스토어가 하루 이틀 길게 잡아도 3개월까지', () => {
  assert.equal(maxWaitMonths(wait({ expiresAt: iso('2027-04-03') }), true, at('2027-01-01')), 3);
  assert.equal(maxWaitMonths(wait({ expiresAt: iso('2027-05-31') }), true, at('2027-02-28')), 3, '월말');
});

test('대상이 아닌 사람: 14일 무료 · 초대 코드 · 이미 결제 중 · 이미 MAX · 무료가 아니라는 스토어 답', () => {
  const now = at('2027-01-10');
  assert.equal(maxWaitMonths(wait({ waitlist: 'none' }), true, now), null);
  assert.equal(maxWaitMonths(wait({ waitlist: undefined }), true, now), null);
  assert.equal(maxWaitMonths(wait({ waitlistFrom: 'code' }), true, now), null);
  assert.equal(maxWaitMonths(wait({ status: 'active' }), true, now), null);
  assert.equal(maxWaitMonths(wait({ plan: 'max' }), true, now), null);
  assert.equal(maxWaitMonths(wait(), false, now), null);
  assert.equal(maxWaitMonths(null, true, now), null);
  // 무료 중에 미리 취소해 둔 사람은 받는다
  assert.equal(maxWaitMonths(wait({ status: 'canceled' }), true, now), 3);
});

test('스토어의 혜택이 약속과 다르면 쓰지 않는다: 달 수 · 매달 결제 · 0원 · 더 비싼 값', () => {
  const ok = { cycles: 2, unit: 'MONTH', every: 1, amount: 9900 };
  assert.ok(dealFits(ok, 2, 19900));
  for (const bad of [{ cycles: 3 }, { cycles: null }, { unit: 'YEAR' }, { every: 2 }, { amount: 0 }, { amount: 19900 }, { amount: undefined }]) assert.equal(dealFits({ ...ok, ...bad }, 2, 19900), false, JSON.stringify(bad));
});

test('다른 사람에게 이 값으로 팔리지 않는다', () => {
  const native = readFileSync('src/services/storeIap.native.ts', 'utf8');
  for (const tag of Object.values(MAX_WAIT_TAGS)) { assert.ok(isMaxWaitTag(tag)); assert.ok(!WAITLIST_TAGS.includes(tag)); }
  assert.equal(new Set(Object.values(MAX_WAIT_IOS)).size, 3);
  // 일반 구매가 고르는 옵션에서 이 태그를 뺀다
  assert.match(native, /const isWaitlistOpt = .*WAITLIST_TAGS\.includes\(t\) \|\| isMaxWaitTag\(t\)/);
  // 못 찾거나 서명을 못 받으면 19,900원으로 몰래 팔지 않고 멈춘다
  const buy = native.slice(native.indexOf('export async function buyMaxWait'), native.indexOf('/** 결제는 끝났는데 앱이 꺼져'));
  assert.equal(buy.match(/return 'missing'/g)?.length, 2);
  assert.doesNotMatch(buy, /purchasePackage\(/);
});
