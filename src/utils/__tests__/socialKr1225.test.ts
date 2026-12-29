/**
 * 카카오 · 네이버 로그인(12/25) — 스위치가 꺼져 있을 때 안 보이는가, 부품 없는 빌드에서 안 죽는가,
 * 서버가 틀린 값(코드 · state · 표 · 비밀값)을 거절하는가, 어느 계정으로 들이는가. 설계: docs/social-kr.md
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SOCIAL } from '../../config/social';
import { KR_RETURN, krEndpoint, krOfUid, krWebOrigin, queryOf } from '../socialKrUrl';
import { deferOtaOn } from '../otaDefer';
import * as srv from '../../../functions/src/socialKrPure';

const read = (p: string): string => readFileSync(p, 'utf8');
const sha = (v: string): string => createHash('sha256').update(v).digest('hex');
const H = (c: string): string => c.repeat(64);

const CFG: srv.KrConfig = {
  kakao: { restKey: 'rk', clientSecret: 'ks', adminKey: 'ak' },
  naver: { clientId: 'nid', clientSecret: 'ns' },
};

// ─── 스위치 · 버튼 ─────────────────────────────────────────────────────────

test('스위치는 꺼져 있다 — 카카오 · 네이버 · 웹 모두 false', () => {
  assert.equal(SOCIAL.kakao, false);
  assert.equal(SOCIAL.naver, false);
  assert.equal(SOCIAL.krOnWeb, false);
});

test('버튼은 스위치가 켜져 있고 창 부품이 든 빌드일 때만 보인다 — 아이폰은 애플 버튼이 같이 보일 때만(애플 심사 4.8)', () => {
  const src = read('src/services/socialAuth.ts');
  assert.match(src, /const withApple = Platform\.OS !== 'ios' \|\| apple;/);
  assert.match(src, /const kr = \(SOCIAL\.kakao \|\| SOCIAL\.naver\) && withApple && krPartOk\(\);/);
  assert.match(src, /kakao: kr && SOCIAL\.kakao, naver: kr && SOCIAL\.naver/);
  // 웹은 웹 스위치까지 켜져야 한다
  assert.match(src, /const kr = SOCIAL\.krOnWeb && krPartOk\(\);/);
});

test('버튼 묶음은 보일 게 하나도 없으면 아무것도 그리지 않는다 — 화면 셋도 같은 값으로 "또는" 줄을 숨긴다', () => {
  assert.match(read('src/components/auth/SocialButtons.tsx'), /if \(!sup \|\| !anySocial\(sup\)\) return null;/);
  for (const p of ['app/auth/login.tsx', 'app/auth/signup.tsx']) {
    const src = read(p);
    assert.match(src, /\{anySocial\(social\) \? \(/);
    assert.doesNotMatch(src, /social\.apple \|\| social\.google/);
  }
  assert.match(read('app/welcome.tsx'), /const social = anySocial\(sup\);/);
});

test('버튼 글자와 색은 두 회사 가이드 값 그대로', () => {
  const src = read('src/components/auth/SocialButtons.tsx');
  assert.match(src, />카카오 로그인<\/Text>/);
  assert.match(src, />네이버 로그인<\/Text>/);
  assert.match(src, /KAKAO = \{ bg: '#FEE500', symbol: '#000000', ink: 'rgba\(0,0,0,0\.85\)' \}/);
  assert.match(src, /NAVER = \{ bg: '#03A94D', ink: '#FFFFFF' \}/);
});

// ─── 부품 없는 빌드 ────────────────────────────────────────────────────────

test('부품 없는 빌드에서 안 죽는다 — 창 · 해시 부품을 맨 위에서 import 하지 않고, 부품 표시와 모듈을 둘 다 본다', () => {
  const src = read('src/services/socialKr.ts');
  assert.doesNotMatch(src, /^import[^\n]*from 'expo-web-browser'/m);
  assert.doesNotMatch(src, /^import (?!type)[^\n]*from 'expo-crypto'/m);
  assert.match(src, /const browserMod = \(\): BrowserMod => require\('expo-web-browser'\);/);
  assert.match(src, /if \(!hasNativePart\('webBrowser'\)\) return false;/);
  assert.match(src, /requireOptionalNativeModule\('ExpoWebBrowser'\) && !!requireOptionalNativeModule\('ExpoCrypto'\)/);
  // 그 두 부품을 부르는 곳은 krPartOk 가 참일 때만 닿는다 — 로그인은 버튼이 보여야 하고, 연결 끊기는 스스로 본다
  assert.match(src, /if \(Platform\.OS === 'web' \|\| !krPartOk\(\)\) return 'skip';/);
});

test('빌드 설정에 창 부품과 그 표시가 같이 있다', () => {
  const cfg = JSON.parse(read('app.json')) as { expo: { scheme: string; extra: { nativeParts: Record<string, boolean> } } };
  const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
  assert.equal(cfg.expo.extra.nativeParts.webBrowser, true);
  assert.ok(pkg.dependencies['expo-web-browser']);
  assert.ok(pkg.dependencies['expo-crypto']);
  // 돌아오는 주소의 스킴이 앱 스킴과 같아야 창이 닫히고 앱으로 온다
  assert.equal(KR_RETURN, `${cfg.expo.scheme}://social`);
});

// ─── 주소 ──────────────────────────────────────────────────────────────────

test('앱과 서버가 같은 주소를 쓴다', () => {
  const server = read('functions/src/socialKr.ts');
  assert.equal(krEndpoint('military-tracker-96bdd'), 'https://asia-northeast3-military-tracker-96bdd.cloudfunctions.net/socialKr');
  assert.match(server, /const BASE = `https:\/\/\$\{REGION\}-\$\{PROJECT\}\.cloudfunctions\.net\/socialKr`;/);
  assert.match(server, /const REGION = 'asia-northeast3';/);
  assert.ok(srv.returnUrl('app', 'https://x.web.app', { t: H('a') }).startsWith(`${KR_RETURN}?`));
});

test('돌아온 주소 읽기 — 표 · 실패 까닭, 깨진 값은 버린다', () => {
  assert.deepEqual(queryOf(`militarytracker://social?sk=${H('a')}`), { sk: H('a') });
  assert.deepEqual(queryOf('militarytracker://social?ske=taken&x=1#frag'), { ske: 'taken', x: '1' });
  assert.deepEqual(queryOf('militarytracker://social'), {});
  assert.deepEqual(queryOf('https://a.b/c?a=1&a=2&b=%E0%A4%A&c=x+y'), { a: '1', c: 'x y' });
});

test('돌려보내는 주소 — 웹은 정해 둔 로그인 화면으로만', () => {
  assert.equal(srv.returnUrl('web', 'https://x.web.app', { e: 'cancel' }), 'https://x.web.app/auth/login?ske=cancel');
  assert.equal(srv.returnUrl('app', 'https://x.web.app', { u: '1' }), 'militarytracker://social?sku=1');
  // 돌아갈 주소를 요청에서 받지 않는다 — 아무 주소로나 표를 보내게 만들 수 없다
  const server = read('functions/src/socialKr.ts');
  assert.doesNotMatch(server, /req\.(query|body)\.(redirect|return|next|url)/);
});

test('계정 id 로 가입 방법을 안다', () => {
  assert.equal(krOfUid('kakao:123'), 'kakao');
  assert.equal(krOfUid('naver:AbC_-'), 'naver');
  assert.equal(krOfUid('Xy12AbC'), null);
  assert.equal(krOfUid(null), null);
  assert.equal(srv.krUid('kakao', '123'), 'kakao:123');
});

// ─── 서버: 꺼짐 · 설정 ─────────────────────────────────────────────────────

test('서버 — 설정 문서가 없거나 enabled 가 아니면 두 회사 모두 꺼진다', () => {
  assert.deepEqual(srv.readKrConfig(undefined), {});
  assert.deepEqual(srv.readKrConfig({ kakao: { restKey: 'a' } }), {});
  assert.deepEqual(srv.readKrConfig({ enabled: 'true', kakao: { restKey: 'a' } }), {});
  assert.equal(srv.authorizeUrl('kakao', {}, H('a'), 'https://cb'), null);
  assert.equal(srv.tokenRequest('naver', {}, 'code', H('a'), 'https://cb'), null);
});

test('서버 — 값이 다 있는 회사만 켜진다(네이버는 ID 와 시크릿 둘 다)', () => {
  const c = srv.readKrConfig({ enabled: true, kakao: { restKey: ' rk ' }, naver: { clientId: 'nid' } });
  assert.deepEqual(c.kakao, { restKey: 'rk', clientSecret: '', adminKey: '' });
  assert.equal(c.naver, undefined);
});

test('서버 — 로그인 주소와 토큰 요청의 모양', () => {
  const k = new URL(srv.authorizeUrl('kakao', CFG, H('a'), 'https://f/cb/kakao') as string);
  assert.equal(k.origin + k.pathname, 'https://kauth.kakao.com/oauth/authorize');
  assert.equal(k.searchParams.get('client_id'), 'rk');
  assert.equal(k.searchParams.get('redirect_uri'), 'https://f/cb/kakao');
  assert.equal(k.searchParams.get('state'), H('a'));
  assert.equal(k.searchParams.get('response_type'), 'code');
  const n = new URL(srv.authorizeUrl('naver', CFG, H('b'), 'https://f/cb/naver') as string);
  assert.equal(n.origin + n.pathname, 'https://nid.naver.com/oauth2.0/authorize');
  assert.equal(n.searchParams.get('state'), H('b'));

  const kt = srv.tokenRequest('kakao', CFG, 'c0de', H('a'), 'https://f/cb/kakao') as srv.FormPost;
  const kb = new URLSearchParams(kt.body);
  assert.equal(kt.url, 'https://kauth.kakao.com/oauth/token');
  assert.equal(kb.get('grant_type'), 'authorization_code');
  assert.equal(kb.get('client_secret'), 'ks');
  assert.equal(kb.get('code'), 'c0de');
  const nt = srv.tokenRequest('naver', CFG, 'c0de', H('b'), 'https://f/cb/naver') as srv.FormPost;
  assert.equal(new URLSearchParams(nt.body).get('state'), H('b'));
});

// ─── 서버: 틀린 값 거절 ────────────────────────────────────────────────────

test('서버 — 값의 모양이 틀리면 거절한다(회사 이름 · 64자 16진수)', () => {
  for (const v of ['google', 'KAKAO', '', null, undefined, 1]) assert.equal(srv.isKrProvider(v), false);
  for (const v of [H('g'), H('a').slice(1), `${H('a')}0`, H('A'), '', null, 12]) assert.equal(srv.isHex64(v), false);
  assert.equal(srv.isHex64(H('0')), true);
  assert.equal(srv.isKrMode('delete'), false);
  assert.equal(srv.isKrReturn('https://evil.example'), false);
});

test('서버 — state: 없는 것 · 다른 회사 것 · 기한 지난 것 · 표를 state 로 내는 것을 거절한다', () => {
  const now = 1_000_000;
  const ok: srv.StateDoc = { kind: 'state', p: 'kakao', m: 'login', r: 'app', c: H('c'), exp: now + 1 };
  assert.equal(srv.stateOk(ok, 'kakao', now), true);
  assert.equal(srv.stateOk(null, 'kakao', now), false);
  assert.equal(srv.stateOk(undefined, 'kakao', now), false);
  assert.equal(srv.stateOk(ok, 'naver', now), false);
  assert.equal(srv.stateOk({ ...ok, exp: now }, 'kakao', now), false);
  assert.equal(srv.stateOk({ ...ok, kind: 'ticket' }, 'kakao', now), false);
  assert.equal(srv.stateOk({ ...ok, c: 'short' }, 'kakao', now), false);
  assert.equal(srv.stateOk({ ...ok, r: 'https://evil.example' }, 'kakao', now), false);
});

test('서버 — 표: 없는 것 · 기한 지난 것 · state 를 표로 내는 것을 거절한다', () => {
  const now = 1_000_000;
  const ok: srv.TicketDoc = { kind: 'ticket', p: 'naver', uid: 'naver:abc', c: H('c'), exp: now + 1, fresh: true };
  assert.equal(srv.ticketOk(ok, now), true);
  assert.equal(srv.ticketOk(null, now), false);
  assert.equal(srv.ticketOk({ ...ok, exp: now - 1 }, now), false);
  assert.equal(srv.ticketOk({ ...ok, kind: 'state' }, now), false);
  assert.equal(srv.ticketOk({ ...ok, uid: '' }, now), false);
});

test('서버 — 표를 가로채도 비밀값이 없으면 못 쓴다', () => {
  const verifier = H('7');
  const challenge = sha(verifier);
  assert.equal(srv.verifierOk(verifier, challenge), true);
  assert.equal(srv.verifierOk(H('8'), challenge), false);
  // 챌린지(해시)를 비밀값 자리에 내도 안 된다
  assert.equal(srv.verifierOk(challenge, challenge), false);
  assert.equal(srv.verifierOk('', challenge), false);
  assert.equal(srv.verifierOk(verifier, ''), false);
  assert.equal(srv.verifierOk(undefined, undefined), false);
});

test('서버 — state 와 표는 읽으면서 지운다(두 번 못 쓴다). 표는 비밀값까지 맞아야 토큰을 준다', () => {
  const src = read('functions/src/socialKr.ts');
  assert.match(src, /tx\.delete\(ref\);/);
  assert.match(src, /const doc = await takeOnce\(sha256hex\(state\)\);\s+if \(!stateOk\(doc, p, Date\.now\(\)\)\)/);
  assert.match(src, /const doc = await takeOnce\(sha256hex\(b\.t\)\);\s+if \(!ticketOk\(doc, Date\.now\(\)\) \|\| !verifierOk\(b\.v, doc\.c\)\)/);
  // 토큰을 만드는 곳은 그 검사 뒤 한 곳뿐
  assert.equal(src.split('createCustomToken(').length - 1, 1);
  // 카카오 · 네이버의 접근 토큰을 저장하지 않는다
  assert.doesNotMatch(src, /\.set\(\{[^}]*access/);
});

// ─── 서버: 프로필 ──────────────────────────────────────────────────────────

test('서버 — 카카오 프로필: 유효 + 인증된 이메일만 믿는다', () => {
  const base = { id: 4321, kakao_account: { email: 'A@B.com', is_email_valid: true, is_email_verified: true } };
  assert.deepEqual(srv.parseProfile('kakao', base), { id: '4321', email: 'a@b.com' });
  assert.deepEqual(srv.parseProfile('kakao', { ...base, kakao_account: { ...base.kakao_account, is_email_verified: false } }), { id: '4321', email: null });
  assert.deepEqual(srv.parseProfile('kakao', { ...base, kakao_account: { ...base.kakao_account, is_email_valid: false } }), { id: '4321', email: null });
  assert.deepEqual(srv.parseProfile('kakao', { id: 4321 }), { id: '4321', email: null });
  assert.deepEqual(srv.parseProfile('kakao', { ...base, kakao_account: { ...base.kakao_account, email: 'not-an-email' } }), { id: '4321', email: null });
  for (const bad of [null, {}, { id: 0 }, { id: -3 }, { id: 'abc' }, { id: 1.5 }, { msg: 'no authentication key!', code: -401 }]) {
    assert.equal(srv.parseProfile('kakao', bad), null);
  }
});

test('서버 — 네이버 프로필: 이메일은 믿지 않는다(인증 표시가 없고 회원이 고쳐 적을 수 있다)', () => {
  assert.equal(srv.NAVER_EMAIL_TRUSTED, false);
  assert.deepEqual(srv.parseProfile('naver', { resultcode: '00', message: 'success', response: { id: 'AbC_-123', email: 'a@naver.com' } }), { id: 'AbC_-123', email: null });
  for (const bad of [null, {}, { resultcode: '024', message: 'Authentication failed' }, { resultcode: '00', response: {} }, { resultcode: '00', response: { id: 'a b' } }, { resultcode: '00', response: { id: 'x'.repeat(101) } }]) {
    assert.equal(srv.parseProfile('naver', bad), null);
  }
});

// ─── 서버: 어느 계정으로 ───────────────────────────────────────────────────

test('서버 — 전에 들어온 적 있으면 그 계정(이메일이 바뀌었어도)', () => {
  assert.deepEqual(
    srv.decideAccount('kakao', { id: '1', email: 'new@b.com' }, { linkUid: 'uid-old', emailUser: { uid: 'uid-other', emailVerified: true } }),
    { kind: 'known', uid: 'uid-old' },
  );
});

test('서버 — 같은 이메일의 인증된 계정에는 이어 붙이고, 인증 전 계정에는 붙이지 않는다', () => {
  const p = { id: '1', email: 'a@b.com' };
  assert.deepEqual(srv.decideAccount('kakao', p, { linkUid: null, emailUser: { uid: 'u1', emailVerified: true } }), { kind: 'join', uid: 'u1' });
  assert.deepEqual(srv.decideAccount('kakao', p, { linkUid: null, emailUser: { uid: 'u1', emailVerified: false } }), { kind: 'taken' });
});

test('서버 — 그 밖에는 새 계정. 확인된 이메일이 있으면 적고(대기자 자동 확인), 없으면 이메일 없이(번호로 확인)', () => {
  assert.deepEqual(srv.decideAccount('kakao', { id: '9', email: 'a@b.com' }, { linkUid: null, emailUser: null }), { kind: 'create', uid: 'kakao:9', email: 'a@b.com' });
  assert.deepEqual(srv.decideAccount('naver', { id: 'Zz', email: null }, { linkUid: null, emailUser: null }), { kind: 'create', uid: 'naver:Zz', email: null });
  // 이메일을 못 믿으면 같은 이메일의 계정이 있어도 건드리지 않는다
  assert.deepEqual(srv.decideAccount('naver', { id: 'Zz', email: null }, { linkUid: null, emailUser: { uid: 'u1', emailVerified: true } }), { kind: 'create', uid: 'naver:Zz', email: null });
});

// ─── 계정 삭제 ─────────────────────────────────────────────────────────────

test('계정 삭제 — 카카오는 서버가 Admin 키로, 네이버는 본인 토큰으로 끊는다. 실패해도 삭제는 계속', () => {
  const k = srv.kakaoUnlinkRequest(CFG, '4321') as srv.FormPost;
  assert.equal(k.url, 'https://kapi.kakao.com/v1/user/unlink');
  assert.equal(k.headers.Authorization, 'KakaoAK ak');
  assert.equal(k.body, 'target_id_type=user_id&target_id=4321');
  assert.equal(srv.kakaoUnlinkRequest({ kakao: { restKey: 'rk', clientSecret: '', adminKey: '' } }, '4321'), null);
  assert.equal(srv.kakaoUnlinkRequest(CFG, 'naver-id'), null);
  const n = srv.naverUnlinkRequest(CFG, 'tok') as srv.FormPost;
  assert.equal(n.url, 'https://nid.naver.com/oauth2.0/revoke');
  assert.equal(new URLSearchParams(n.body).get('token'), 'tok');

  assert.match(read('functions/src/subscription.ts'), /await forgetSocialLinks\(uid\)\.catch\(/);
  // 스위치가 둘 다 꺼져 있으면 삭제 화면이 서버에 묻지도 않는다
  assert.match(read('src/services/socialAuth.ts'), /export async function revokeKr\(\): Promise<boolean> \{\s+if \(!SOCIAL\.kakao && !SOCIAL\.naver\) return true;/);
});

test('계정 삭제 — 네이버 연결을 못 끊어도(창을 닫음 · 비밀번호를 잊음) 삭제가 막히지 않는다: 그대로 지울지 묻는다', () => {
  const settings = read('app/profile/settings.tsx');
  assert.match(settings, /if \(!\(await revokeKr\(\)\.catch\(\(\) => true\)\)\) \{\s+showAlert\('네이버 연결', '네이버 연결을 끊지 못했어요\. 그대로 계정을 삭제할까요\?', \[/);
  assert.match(settings, /\{ text: '그대로 삭제', style: 'destructive', onPress: run \}/);
  // 창을 닫은 것과 서버 실패를 모두 '못 끊음'으로 돌려준다(던지지 않는다)
  const app = read('src/services/socialKr.ts');
  assert.match(app, /return q\?\.sku === '1' \? 'done' : 'undone';\s+\} catch \{\s+return 'undone';/);
});

test('연결 끊기는 로그인한 본인만 시작하고, 그 계정에 이어진 네이버 계정일 때만 끊는다', () => {
  const now = 1_000_000;
  const base = { kind: 'state', p: 'naver', m: 'unlink', r: 'app', c: H('c'), exp: now + 1 };
  assert.equal(srv.stateOk(base, 'naver', now), false);
  assert.equal(srv.stateOk({ ...base, u: '' }, 'naver', now), false);
  assert.equal(srv.stateOk({ ...base, u: 'uid-1' }, 'naver', now), true);
  const server = read('functions/src/socialKr.ts');
  assert.match(server, /if \(m === 'unlink'\) \{[\s\S]{0,200}const uid = await callerUid\(req\);\s+if \(!uid\) \{\s+res\.status\(401\)/);
  assert.match(server, /link\.exists && link\.get\('uid'\) === doc\.u \? naverUnlinkRequest\(cfg, access\) : null/);
});

test('서버 — 로그인을 꺼 둔 뒤에도 탈퇴하는 사람의 연결은 끊는다(연결 끊기는 enabled 를 보지 않는다)', () => {
  const raw = { enabled: false, kakao: { restKey: 'rk', adminKey: 'ak' }, naver: { clientId: 'nid', clientSecret: 'ns' } };
  assert.deepEqual(srv.readKrConfig(raw), {});
  const c = srv.readKrConfig(raw, true);
  assert.equal(c.kakao?.adminKey, 'ak');
  assert.ok(srv.kakaoUnlinkRequest(c, '4321'));
  assert.ok(srv.naverUnlinkRequest(c, 'tok'));
  // 못 끊은 카카오 기록은 지우지 않고 남긴다(회원번호가 있어야 나중에라도 끊는다)
  assert.match(read('functions/src/socialKr.ts'), /await d\.ref\.set\(\{ unlinkPending: true, leftAt: Date\.now\(\) \}, \{ merge: true \}\);\s+continue;/);
});

test('서버 — "없는 계정" 오류만 없는 계정으로 본다(시간 초과를 없는 계정으로 읽어 빈 새 계정을 만들지 않는다)', () => {
  const server = read('functions/src/socialKr.ts');
  assert.match(server, /if \(\(e as \{ code\?: string \}\)\?\.code === 'auth\/user-not-found'\) return null;\s+throw e;/);
  assert.match(server, /findUser\(\(\) => auth\.getUser\(uid\)\)/);
  assert.match(server, /findUser\(\(\) => auth\.getUserByEmail\(email\)\)/);
  // 같은 이메일이 방금 생겼으면 이메일 없는 계정을 만들지 않고 다시 정한다
  assert.doesNotMatch(server, /make\(null\)/);
});

test('돌아오는 순간(/social)에는 필수 업데이트로 앱을 다시 켜지 않는다 · 웹은 web.app 에서만', () => {
  assert.equal(deferOtaOn('/social'), true);
  assert.equal(deferOtaOn('/tabs/home'), false);
  assert.equal(krWebOrigin('military-tracker-96bdd'), 'https://military-tracker-96bdd.web.app');
  assert.match(read('functions/src/socialKr.ts'), /const WEB_ORIGINS = \[WEB_ORIGIN\];/);
});

// ─── 대기자 ────────────────────────────────────────────────────────────────

test('이메일 없는 계정(카카오 · 네이버)은 "인증 메일" 안내 대신 휴대폰 번호 확인으로 간다', () => {
  const sub = read('app/subscribe.tsx');
  // 12/29: 큰 '인증' 상자를 없애고 모두 한 줄(번호로 확인)로. 인증 메일은 이메일이 있는 사람에게만, 그 창 안에서
  assert.equal(sub.split('사전 신청하셨나요? 휴대폰 번호로 확인하기').length - 1, 1);
  assert.match(sub, /auth\.currentUser && \(Platform\.OS !== 'web' \|\| \(!!auth\.currentUser\.email && !auth\.currentUser\.emailVerified\)\) \? \(/);
  assert.match(read('src/components/WaitlistPhone.tsx'), /\{mail && auth\.currentUser\?\.emailVerified === false \? \(/);
  assert.match(read('src/services/session.ts'), /u\?\.uid !== uid \|\| !fu\.email\) return;/);
});
