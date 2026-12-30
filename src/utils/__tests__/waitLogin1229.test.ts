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
  assert.match(s, /getItem\(askedBuyKey\(u\.uid\)\)[\s\S]{0,120}go\(\); return;/);
  // 12/30: '신청했어요'는 끝난 답이 아니다. 확인되기 전에 또 누르면 한 번 더 알린다
  assert.match(s, /if \(asked && asked !== BUY_WAITING\) \{ go\(\); return; \}/);
  assert.match(s, /text: '신청했어요', onPress: \(\) => \{ answer\(BUY_WAITING\); setPhoneOpen\(true\); \}/);
  assert.match(s, /text: '그냥 시작하기', onPress: \(\) => \{ answer\('1'\); go\(\); \}/);
  assert.notEqual(app.askedBuyKey('u'), app.noSignupKey('u'));
});

test('이메일로만 신청한 사람(12/30): 인증 전이면 이메일과 번호 중에 고르고, 메일 화면이 확인된 답을 받는다', () => {
  const w = read('src/components/WaitlistPhone.tsx');
  assert.match(w, /emailVerified === false \? 'pick' : 'phone'/);
  assert.match(w, /onPress=\{\(\) => void sendMail\(\)\}[^>]*>\s*<Text style=\{s\.pickTxt\}>이메일</);
  assert.match(w, /refreshIdToken\(\)[\s\S]{0,200}refreshSub\(\{ claim: true \}\)/);
  assert.match(w, /setOfferPage\(true\);\s*return \(\) => setOfferPage\(false\);/);
  for (const p of ['app/subscribe.tsx', 'src/components/WaitlistNote.tsx']) assert.doesNotMatch(read(p), /휴대폰 번호로 (확인|무료)/, p);
  assert.match(read('app/auth/signup.tsx'), /가입하시면 이 주소로 인증 메일이 가요\./);
});

test('다시 묻기: 14일 무료 · 구독 중에는 자격을 걸지 않고, 돌아올 때도 다시 묻는다', () => {
  const s = read('src/services/session.ts');
  assert.match(s, /atStart = false\) \{\n[^\n]*\n  if \(isProSub\([^\n]*return;/);
  assert.match(s, /now < SIGNUP_ASK_UNTIL \? 1 : 24/);
  assert.doesNotMatch(s, /fu\.emailVerified !== false/);
  // 늦게 온 옛 답이 방금 시작한 구독을 덮지 않는다
  assert.match(s, /if \(isProSub\(useAuthStore\.getState\(\)\.user\?\.sub\) && !isProSub\(next\)\) return;/);
});
