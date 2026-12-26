/**
 * 첫 실행의 대기자 무료(2026-12-26) — 스토어에서 막 깐 앱은 첫 실행에 빌드 속 옛 코드로 켜지고, 옛 코드는 대기자 무료를 '맥스'라고 말한다.
 * 지금 주는 것은 프리미엄이라(대표 12/25), 서버는 표시(OFFER_V)를 보내는 앱이 물을 때 자격을 건다. 껐다 켜면 새 코드가 된다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as app from '../waitlistOffer';
import * as srv from '../../../functions/src/offerPure';

const H = 3_600_000;
const T0 = Date.parse('2027-01-01T03:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();
const read = (p: string) => readFileSync(p, 'utf8');

test('표시: 앱과 서버가 같은 값을 쓰고, 자격을 묻는 두 길이 모두 보낸다', () => {
  assert.equal(app.OFFER_V, srv.OFFER_V);
  assert.ok(srv.saysPremium(app.OFFER_V));
  for (const old of [undefined, null, 0, 1, '', 'x', NaN, {}]) assert.equal(srv.saysPremium(old), false, String(old));
  const bill = read('src/services/billingService.ts');
  assert.ok(bill.includes('claim: true, v: OFFER_V'), '이메일로 묻는 길(subStatus)');
  assert.ok(bill.includes('code: clean, v: OFFER_V'), '번호 · 코드로 묻는 길(subRedeemPromo)');
  // 자격을 묻는 부름이 다른 곳에 생기면 표시를 빠뜨린다
  assert.equal(bill.split("'subStatus'").length - 1, 1);
  assert.equal(bill.split("'subRedeemPromo'").length - 1, 1);
});

test('옛 앱이 물으면 기다리고, 하루가 지나도 옛 앱이면 자격을 건다. 새 앱은 기다리지 않는다', () => {
  for (const old of [undefined, null, 1, 'x']) {
    assert.equal(srv.holdOffer(old, undefined, T0), true);
    assert.equal(srv.holdOffer(old, iso(T0), T0 + 1000), true);
    assert.equal(srv.holdOffer(old, iso(T0), T0 + 24 * H - 1), true);
    assert.equal(srv.holdOffer(old, iso(T0), T0 + 24 * H), false);
  }
  for (const now of [app.OFFER_V, String(app.OFFER_V), app.OFFER_V + 1]) {
    assert.equal(srv.holdOffer(now, undefined, T0), false);
    assert.equal(srv.holdOffer(now, iso(T0), T0 + 1000), false);
  }
});

test("서버: 기다릴 때는 자격도 '명단에 없음'도 적지 않는다", () => {
  const w = read('functions/src/waitlist.ts');
  const at = (s: string) => { const i = w.indexOf(s); assert.ok(i > 0, s); return i; };
  // 기다리는 갈림이 자격을 적는 줄보다 먼저다
  assert.ok(at('if (holdOffer(v, heldAt)) {') < at("waitlist: 'eligible', waitlistDays: days"));
  // 옛 앱의 물음은 '명단에 없음'을 적기 전에 끝난다 — 적으면 새 코드가 하루 동안 다시 묻지 못한다
  assert.ok(at('if (!saysPremium(v)) return null;') < at("{ sub: { waitlist: 'none' } }"));
  const s = read('functions/src/subscription.ts');
  assert.ok(/sub === 'held'\) throw new HttpsError\('failed-precondition', PHONE_RESTART/.test(s));
});

test('앱: 옛 코드가 적은 하루 표시에 막히지 않고, 켤 때는 이메일 인증 전이어도 묻는다', () => {
  const s = read('src/services/session.ts');
  assert.ok(s.includes('`mt-wl-check2:${uid}`') && !s.includes('`mt-wl-check:${uid}`'));
  assert.ok(s.includes('void checkWaitlist(u, sub, true);'));
  assert.ok(s.includes('if ((!verified && !atStart) || auth.currentUser?.uid !== u.uid) return;'));
});
