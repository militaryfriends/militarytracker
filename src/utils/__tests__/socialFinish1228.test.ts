/**
 * 구글 · 애플 로그인을 가입부터 탈퇴까지(12/28) — 막히거나 기록을 잃은 것처럼 보이던 곳들.
 * 같은 이메일이 부딪칠 때 Firebase 가 실제로 하는 일(아래 A~E)은 로컬 에뮬레이터로 돌려 본 결과를 그대로 옮긴 것이다.
 */
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SOCIAL } from '../../config/social';
import { appleOnly, appleRevokeRequest, askAccount, bioElse, codeOf, companiesOf, companiesShown, hiddenMail, loginWays, passwordGone, socialWhy } from '../socialLogin';
import { makePress, type PressHost } from '../socialPress';

const read = (p: string): string => readFileSync(p, 'utf8');
/** 코드에서 a 가 b 보다 먼저 나오는가 */
const before = (src: string, a: string, b: string): void => {
  const i = src.indexOf(a);
  const j = src.indexOf(b);
  assert.ok(i >= 0, `없음: ${a}`);
  assert.ok(j >= 0, `없음: ${b}`);
  assert.ok(i < j, `순서: ${a} → ${b}`);
};

type Kind = 'google' | 'apple';
/** 가짜 로그인으로 버튼을 눌러 본다 — 일어난 일을 차례로 적는다(시간은 아이폰 값) */
function pressing(over: Partial<PressHost<Kind>> = {}) {
  const log: string[] = [];
  const flow = makePress<Kind>({
    agreed: async () => true,
    sheet: (k) => { log.push(k ? `시트 ${k}` : '시트 닫기'); },
    signIn: async (k) => { log.push(`로그인 ${k}`); },
    busy: (k) => { log.push(k ? '잠금' : '풀기'); },
    done: () => { log.push('됨'); },
    failed: () => { log.push('안 됨'); },
    sheetMs: 900,
    holdMs: 12_000,
    ...over,
  });
  return { flow, log };
}
/** 밀린 약속(Promise)이 다 돌 때까지 */
const settle = () => new Promise<void>((r) => { setImmediate(r); });

test('비밀번호가 지워진 계정만 알려 준다 — 에뮬레이터에서 본 이어진 방법 그대로', () => {
  // A 인증 안 한 비밀번호 계정 → 같은 지메일의 구글: 비밀번호가 사라지고 구글만 남는다
  assert.equal(passwordGone('email', ['google.com']), true);
  // D 같은 일이 애플(이메일 공유)에서도, 그 뒤 구글까지 이어도
  assert.equal(passwordGone('email', ['apple.com']), true);
  assert.equal(passwordGone('email', ['apple.com', 'google.com']), true);
  // B 이메일 인증을 마친 계정은 비밀번호가 남는다
  assert.equal(passwordGone('email', ['password', 'google.com']), false);
  // A 뒤에 재설정 메일로 비밀번호를 새로 만들었다
  assert.equal(passwordGone('email', ['password']), false);
  // C 처음부터 구글 · 애플로 가입했다 — 없어진 것이 아니다
  assert.equal(passwordGone('google', ['google.com']), false);
  assert.equal(passwordGone('apple', ['apple.com']), false);
  // 이어진 방법을 아직 못 읽었으면(다른 계정으로 바뀌는 순간) 말하지 않는다
  assert.equal(passwordGone('email', []), false);
});

test('안내 글은 그 화면에 보이는 버튼만 말한다', () => {
  assert.equal(companiesShown({ google: true, apple: true }), 'Google · Apple');
  assert.equal(companiesShown({ google: true, apple: false }), 'Google');
  assert.equal(companiesShown({ google: false, apple: false }), '');
  assert.equal(companiesOf(['password']), '');
  // 버튼이 꺼져 있으면(모두에게 지금) 로그인 화면의 오류 글은 예전 그대로다
  assert.match(read('app/auth/login.tsx'), /names && wrongPassword\(code\)/);
});

test('로그인 방법 — 설정과 로그인 화면에 보이는 말', () => {
  assert.deepEqual(loginWays(['google.com'], 'abc'), ['Google']);
  assert.deepEqual(loginWays(['apple.com', 'google.com', 'password'], 'abc'), ['Google · Apple', '이메일']);
  assert.deepEqual(loginWays(['password'], 'abc'), ['이메일']);
  // 카카오 · 네이버는 이어진 방법 목록에 안 나오고 계정 id 로만 안다
  assert.deepEqual(loginWays([], 'kakao:123'), ['카카오']);
  assert.deepEqual(loginWays([], 'naver:abc'), ['네이버']);
  assert.deepEqual(loginWays([], 'abc'), []);
});

test('애플이 가려 준 이메일을 알아본다 — 사전 신청 명단과 맞을 수 없어 번호로 확인하게 한다', () => {
  assert.equal(hiddenMail('x7k2p@privaterelay.appleid.com'), true);
  assert.equal(hiddenMail(' X7K2P@PrivateRelay.AppleID.com '), true);
  assert.equal(hiddenMail('me@gmail.com'), false);
  assert.equal(hiddenMail('me@privaterelay.appleid.com.example.com'), false);
  assert.equal(hiddenMail(null), false);
  assert.equal(hiddenMail(undefined), false);
});

test('창을 닫은 것은 조용히, 나머지는 까닭을 나눠 알린다', () => {
  for (const c of ['12501', '-5', 'ERR_REQUEST_CANCELED', 'auth/popup-closed-by-user']) assert.equal(socialWhy(c), 'cancel', c);
  for (const c of ['7', '15', '-1009', '-1001', 'auth/network-request-failed']) assert.equal(socialWhy(c), 'network', c);
  assert.equal(socialWhy('PLAY_SERVICES_NOT_AVAILABLE'), 'play');
  assert.equal(socialWhy('ERR_REQUEST_UNKNOWN'), 'appleId');
  assert.equal(socialWhy('auth/account-exists-with-different-credential'), 'otherWay');
  assert.equal(socialWhy('auth/user-disabled'), 'blocked');
  // 설정이 틀린 것(안드로이드 10 = 앱 서명 키 · 클라이언트 ID)은 '그 밖'이라 번호가 화면에 붙는다
  assert.equal(socialWhy('10'), 'fail');
  assert.equal(socialWhy(''), 'fail');
  assert.equal(socialWhy('constructor'), 'fail');
  assert.equal(codeOf({ code: 12501 }), '12501');
  assert.equal(codeOf(new Error('x')), '');
  assert.equal(codeOf(null), '');
});

test('애플 연결 끊기는 인증 코드를 CODE 라고 적어 보낸다 — ACCESS_TOKEN 이라고 적으면 끊기지 않는다', () => {
  const r = appleRevokeRequest({ apiKey: 'k&1', bundleId: 'com.x.y', code: 'c-1', idToken: 'id-1' });
  assert.equal(r.url, 'https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=k%261');
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.headers['X-Ios-Bundle-Identifier'], 'com.x.y');
  assert.deepEqual(JSON.parse(r.init.body), { providerId: 'apple.com', tokenType: 'CODE', token: 'c-1', idToken: 'id-1' });
  assert.doesNotMatch(read('src/services/socialAuth.ts'), /revokeAccessToken\(/);
});

test('계정 삭제는 막히지 않는다 — 애플 연결을 못 끊었으면 그대로 지울지 묻고, 구글은 기다리지 않는다', () => {
  const src = read('app/profile/settings.tsx');
  before(src, 'const why = await revokeApple();', "showAlert('Apple 연결'");
  assert.match(src, /if \(why === null\) \{ await naverThenRun\(\); return; \}/);
  assert.match(src, /onPress: \(\) => \{ void naverThenRun\(\); \}/);
  before(src, 'void revokeGoogle();', 'await deleteUserAccount();');
  before(src, '되돌릴 수 없습니다. 진행할까요?', '삭제를 누르면 Apple 창이 한 번 더 떠요.');
  // 같은 폰을 쓰는 다른 사람의 구글 연결은 건드리지 않는다
  assert.match(read('src/services/socialAuth.ts'), /r\.data\.user\.id === mine\) await GoogleSignin\.revokeAccess\(\)/);
});

test('앱 잠금 — 로그인하자마자 얼굴 · 지문을 또 묻지 않게, 로그인을 시작할 때 적는다', () => {
  const fn = read('src/services/socialAuth.ts').split('export async function signInWithSocial')[1];
  before(fn, 'markLogin(false);', 'await google()');
});

test('빠르게 두 번 눌러도 로그인은 한 번 — 된 뒤에도 화면이 바뀔 때까지 잠가 둔다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { flow, log } = pressing();
  assert.equal(flow.press('google'), true);
  assert.equal(flow.press('google'), false);
  assert.equal(flow.press('apple'), false);
  await settle();
  assert.deepEqual(log, ['잠금', '로그인 google', '됨']);
  assert.equal(flow.press('google'), false);
  // 계정 정보를 끝내 못 받아 화면이 그대로면 다시 누를 수 있어야 한다
  t.mock.timers.tick(12_000);
  assert.equal(log.at(-1), '풀기');
  assert.equal(flow.press('google'), true);
});

test('아이폰 — 동의 시트가 다 닫힌 뒤에 로그인 창을 띄운다(닫히는 중에 띄우면 창이 같이 사라진다)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { flow, log } = pressing({ agreed: async () => false });
  flow.press('apple');
  await settle();
  flow.agree('apple');
  await settle();
  assert.deepEqual(log, ['시트 apple', '시트 닫기']);
  flow.sheetClosed();
  await settle();
  assert.deepEqual(log.slice(2), ['잠금', '로그인 apple', '됨']);
  // 신호가 또 오거나 기다리던 시간이 지나도 로그인은 한 번만
  flow.sheetClosed();
  t.mock.timers.tick(900);
  await settle();
  assert.equal(log.filter((x) => x === '로그인 apple').length, 1);
});

test('시트가 닫혔다는 신호가 안 와도 로그인은 시작되고, 안드로이드는 기다리지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slow = pressing({ agreed: async () => false });
  slow.flow.press('google');
  await settle();
  slow.flow.agree('google');
  t.mock.timers.tick(899);
  await settle();
  assert.ok(!slow.log.includes('로그인 google'));
  t.mock.timers.tick(1);
  await settle();
  assert.ok(slow.log.includes('로그인 google'));

  const android = pressing({ agreed: async () => false, sheetMs: 0 });
  android.flow.press('google');
  await settle();
  android.flow.agree('google');
  await settle();
  assert.deepEqual(android.log, ['시트 google', '시트 닫기', '잠금', '로그인 google', '됨']);
});

test('동의하지 않고 닫거나 로그인이 안 되면 바로 다시 누를 수 있다', async () => {
  // 동의한 적이 있는지 못 읽으면 다시 묻는다
  const no = pressing({ agreed: async () => { throw new Error('저장소'); } });
  no.flow.press('google');
  await settle();
  no.flow.cancel();
  await settle();
  assert.deepEqual(no.log, ['시트 google', '시트 닫기']);
  assert.equal(no.flow.press('google'), true);

  const bad = pressing({ signIn: async () => { throw new Error('창을 닫음'); } });
  bad.flow.press('apple');
  await settle();
  assert.deepEqual(bad.log, ['잠금', '풀기', '안 됨']);
  assert.equal(bad.flow.press('apple'), true);
});

test('화면을 떠났으면 기다리던 로그인을 시작하지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { flow, log } = pressing({ agreed: async () => false });
  flow.press('google');
  await settle();
  flow.agree('google');
  flow.leave();
  t.mock.timers.tick(900);
  flow.sheetClosed();
  await settle();
  assert.deepEqual(log, ['시트 google', '시트 닫기']);
});

test('다음 아이폰 빌드에서 버튼이 사라지지 않게 — 버튼을 켜 두려면 app.json 에 애플 권한이 있어야 한다', () => {
  const { expo } = JSON.parse(read('app.json')) as { expo: { plugins: (string | [string, unknown])[]; extra?: { nativeParts?: { appleSignIn?: boolean } } } };
  const stripped = expo.plugins.some((p) => (Array.isArray(p) ? p[0] : p) === './plugins/withoutAppleSignIn');
  const marked = expo.extra?.nativeParts?.appleSignIn === true;
  assert.ok(!(stripped && marked), '권한을 빼면서 있다고 적었다 — 애플 버튼이 보이는데 눌러도 열리지 않는다');
  // 아이폰은 애플이 없으면 구글도 숨긴다(심사 4.8) — 그 빌드에서는 애플 · 구글로 가입한 사람이 자기 계정을 못 연다
  if (SOCIAL.google || SOCIAL.apple) {
    assert.ok(marked && !stripped, "app.json: plugins 에서 './plugins/withoutAppleSignIn' 을 빼고 extra.nativeParts.appleSignIn 을 true 로 — 아이폰 1.1.4 빌드 25(커밋 195bef0)처럼");
  }
});

test('애플로만 가입한 사람에게만 다른 기기용 비밀번호를 권한다 — 구글 버튼은 두 폰에 다 있다', () => {
  assert.equal(appleOnly(['apple.com']), true);
  assert.equal(appleOnly(['apple.com', 'google.com']), false);
  assert.equal(appleOnly(['apple.com', 'password']), false);
  assert.equal(appleOnly(['google.com']), false);
  assert.equal(appleOnly(['password']), false);
  assert.equal(appleOnly([]), false);
});

test('버튼 모양 — 애플은 애플이 주는 버튼, 구글은 색이 있는 공식 G(한 색 G 는 구글 지침 위반)', () => {
  const src = read('src/components/auth/SocialButtons.tsx');
  assert.match(src, /<A\.AppleAuthenticationButton\s/);
  assert.match(src, /const GOOGLE = \{ bg: '#FFFFFF', line: '#747775', ink: '#1F1F1F' \} as const;/);
  assert.doesNotMatch(src, /logo-google|logo-apple/);
  assert.ok(existsSync('assets/brand/google-g.png'));
});

test('다른 기기에서 탈퇴한 계정 — 없어진 것이 확실할 때만 내보낸다', async () => {
  const fails = (code: string) => async () => { throw Object.assign(new Error(code), { code }); };
  assert.equal(await askAccount('a', async () => undefined, () => 'a'), 'here');
  for (const c of ['auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled']) {
    // SDK 는 없어진 계정을 스스로 로그아웃시킨다 — 그때 지금 계정은 없다
    assert.equal(await askAccount('a', fails(c), () => undefined), 'gone', c);
    assert.equal(await askAccount('a', fails(c), () => 'a'), 'gone', c);
    // 묻는 사이 다른 계정으로 들어왔다 — 그 사람을 내보내면 안 된다
    assert.equal(await askAccount('a', fails(c), () => 'b'), 'moved', c);
  }
  // 물어보지 못한 것은 없어진 것이 아니다 — 비행기 모드에서 로그아웃되지 않게
  for (const c of ['auth/network-request-failed', 'auth/too-many-requests', 'auth/internal-error', '']) {
    assert.equal(await askAccount('a', fails(c), () => 'a'), 'here', c);
  }
});

test('탈퇴한 계정의 빈 문서를 되살리지 않고, 그 계정으로 로그인하라는 말도 지운다', () => {
  const src = read('src/services/session.ts');
  before(src.split('function scheduleEnsure')[1], 'await stillThere(l)', 'ensureUserDoc(l.fu)');
  assert.match(src, /if \(isCurrent\(g\)\) void stillThere\(l\);/);
  before(src.split('async function stillThere')[1], 'await clearLoginWays();', 'await logoutUser(false)');
});

test('서버 답이 늦어 먼저 열 때도 가입 방법을 제대로 적는다 — 구글 가입자를 이메일 가입자로 보면 없던 비밀번호가 지워졌다고 말한다', () => {
  assert.match(read('src/services/session.ts'), /authProvider: providerOf\(fu\)/);
});

test('버튼을 잘못 눌러 빈 새 계정으로 들어온 사람도 나갈 수 있다 — 온보딩 첫 질문에서', () => {
  const src = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(src, /mode === 'first' && idx === 0 && !typing \? \(\s+<PressableScale style=\{c\.other\}/);
  before(src, 'logoutUser()', "router.replace('/welcome' as never)");
  // 앞사람이 답하던 몸 숫자가 다음 사람에게 보이지 않게 로그아웃하면 비운다
  const out = read('src/services/session.ts').split('export async function signedOut')[1];
  before(out, 'forgetDraft();', 'setInitialized(true)');
  const draft = read('src/stores/onboardDraft.ts').split('export function forgetDraft')[1];
  before(draft, 'd.reset();', 'd.patch({ seeded: false });');
});

test('생체 로그인이 안 될 때 — 이메일뿐이면 비밀번호로, 구글 · 애플 버튼도 보이면 다른 방법으로', () => {
  for (const why of ['fail', 'cancel', 'changed', 'removed', 'server'] as const) {
    assert.match(bioElse(why, false), /비밀번호로 로그인/, why);
    assert.doesNotMatch(bioElse(why, true), /비밀번호/, why);
  }
  assert.match(read('app/auth/login.tsx'), /await bioLogin\(anySocial\(social\)\);/);
  assert.doesNotMatch(read('src/services/socialAuth.ts'), /이메일과 비밀번호로 로그인/);
});
