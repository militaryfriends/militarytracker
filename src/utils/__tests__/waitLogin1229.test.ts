/**
 * 구글 · 애플로 들어온 대기자가 무료 혜택을 놓치지 않게(2026-12-29).
 * 모든 경우를 로그인 에뮬레이터와 서버 코드로 돌린 표는 mtr/out/app_waitlist_login_1228/검수표.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as app from '../waitlistOffer';

const read = (p: string) => readFileSync(p, 'utf8');
const DAY1 = Date.parse('2027-01-01T00:00:00+09:00');

test("홈에서 묻는 사람: 인증된 이메일인데 명단에 없으면 출시일부터 2월 말까지, 로그인 방법과 상관없이", () => {
  const google = { verified: true, email: 'a@gmail.com', waited: false };
  assert.equal(app.askSignup({ ...google, waitlist: 'none', now: DAY1 }), true);
  assert.equal(app.askSignup({ ...google, waitlist: 'none', now: DAY1 - 1 }), false);
  assert.equal(app.askSignup({ ...google, waitlist: 'none', now: app.SIGNUP_ASK_UNTIL - 1 }), true);
  assert.equal(app.askSignup({ ...google, waitlist: 'none', now: app.SIGNUP_ASK_UNTIL }), false);
  // 서버 답을 기다리는 동안은 조용하고, 답이 안 오면 묻는다
  assert.equal(app.askSignup({ ...google, now: DAY1 }), false);
  assert.equal(app.askSignup({ ...google, waited: true, now: DAY1 }), true);
  // 이미 있거나 쓴 사람에게는 묻지 않는다
  for (const waitlist of ['eligible', 'claimed']) for (const verified of [true, false]) assert.equal(app.askSignup({ ...google, verified, waitlist, waited: true, now: DAY1 }), false);
  // 전부터 묻던 사람(인증 전 · 이메일 없음 · 애플 가림)은 날짜와 상관없이 그대로
  for (const now of [DAY1 - 9e9, DAY1, app.SIGNUP_ASK_UNTIL + 9e9]) {
    assert.equal(app.askSignup({ ...google, verified: false, now }), true);
    assert.equal(app.askSignup({ ...google, email: null, now }), true);
    assert.equal(app.askSignup({ ...google, email: 'x9@privaterelay.appleid.com', waitlist: 'none', now }), true);
  }
});

test('번호 창의 다음 안내는 서버 글로 가른다. 서버 글이 바뀌면 여기서 걸린다', () => {
  assert.ok(read('functions/src/subscription.ts').includes(`'${app.PHONE_MISSING}'`));
  assert.ok(read('functions/src/waitlist.ts').includes(`'${app.PHONE_TAKEN}'`));
  assert.equal(app.phoneFail(app.PHONE_MISSING), 'missing');
  assert.equal(app.phoneFail(app.PHONE_TAKEN), 'taken');
  assert.equal(app.phoneFail('코드를 확인하지 못했습니다.'), null);
});

test('화면: 홈 안내는 번호 창을 바로 열고, 창은 안내가 바뀌어도 남는 자리에 있다', () => {
  const n = read('src/components/WaitlistNote.tsx');
  assert.ok(n.indexOf('<WaitlistPhoneSheet') < n.indexOf('function Note('));
  assert.match(n, /onPress=\{onPhone\}[\s\S]{0,80}사전 신청하셨나요\?/);
});

test('결제창 앞: 새로 시작하는 사람에게만, 닫은 적 없을 때 한 번 묻는다', () => {
  const s = read('app/subscribe.tsx');
  assert.match(s, /onPress=\{\(\) => askSignupFirst\(\(\) => keepFreeFirst\(/);
  assert.match(s, /if \(!u \|\| pro \|\| upgrade \|\| period \|\| sub\.waitlist === 'eligible' \|\| sub\.waitlist === 'claimed' \|\| Date\.now\(\) >= SIGNUP_ASK_UNTIL\) \{ go\(\); return; \}/);
  // 홈 안내를 닫은 것과 따로 적는다. 안 읽고 닫은 대기자도 결제창 앞에서는 한 번 듣는다
  assert.match(s, /getItem\(askedBuyKey\(u\.uid\)\)[\s\S]{0,60}go\(\); return;/);
  assert.notEqual(app.askedBuyKey('u'), app.noSignupKey('u'));
});

test('다시 묻기: 14일 무료 · 구독 중에는 자격을 걸지 않고, 돌아올 때도 다시 묻는다', () => {
  const s = read('src/services/session.ts');
  assert.match(s, /atStart = false\) \{\n[^\n]*\n  if \(isProSub\([^\n]*return;/);
  assert.match(s, /now < SIGNUP_ASK_UNTIL \? 1 : 24/);
  assert.doesNotMatch(s, /fu\.emailVerified !== false/);
  // 늦게 온 옛 답이 방금 시작한 구독을 덮지 않는다
  assert.match(s, /if \(isProSub\(useAuthStore\.getState\(\)\.user\?\.sub\) && !isProSub\(next\)\) return;/);
});
