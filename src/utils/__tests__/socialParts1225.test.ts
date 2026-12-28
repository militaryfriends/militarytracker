/**
 * 소셜 로그인 부품만 미리 넣기(12/25 대표 '미리 넣는 게 좋을 듯') — 빌드에만 들어가는 것(아이폰의 구글 주소 · 애플 로그인 권한)을
 * 먼저 싣고, 버튼은 콘솔 설정과 실제 폰 확인이 끝난 뒤 코드 푸시로 연다.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SOCIAL } from '../../config/social';

const read = (p: string): string => readFileSync(p, 'utf8');

test('안드로이드 새 빌드(12/28): 구글 값은 채우고(대표 폰에서 먼저 확인), 애플은 아직 꺼 둔다', () => {
  assert.match(SOCIAL.googleWebClientId, /^958822539189-5r52/);
  assert.match(SOCIAL.googleIosClientId, /^958822539189-hjur/);
  assert.equal(SOCIAL.apple, false);
});

test('부품 표시가 든 빌드면 nativeRev 5 가 아니어도 열 수 있다 — 구글과 애플을 따로 본다', () => {
  const src = read('src/services/socialAuth.ts');
  assert.match(src, /nativeRev\(\) >= NATIVE_REV_SOCIAL \|\| hasNativePart\(part\)/);
  assert.match(src, /const appleOk = partOk\('appleSignIn'\);/);
  assert.match(src, /const googleOk = partOk\('googleSignIn'\);/);
  assert.match(src, /const google = googleOk && !!SOCIAL\.googleWebClientId/);
  assert.doesNotMatch(src, /nativeOk\(/);
});

test('아이폰은 애플 버튼이 같이 보일 때만 구글 버튼이 뜬다(애플 심사 4.8)', () => {
  const src = read('src/services/socialAuth.ts');
  assert.match(src, /Platform\.OS !== 'ios' \|\| \(!!SOCIAL\.googleIosClientId && apple\)/);
});

test('구글 로그인이 돌아올 주소가 빌드 설정에 들어 있고, 그 표시도 같이 있다', () => {
  const cfg = JSON.parse(read('app.json')) as { expo: { plugins: unknown[]; extra: { nativeParts: Record<string, boolean> } } };
  const plug = cfg.expo.plugins.find((p) => Array.isArray(p) && p[0] === '@react-native-google-signin/google-signin') as [string, { iosUrlScheme: string }] | undefined;
  assert.ok(plug);
  assert.match(plug[1].iosUrlScheme, /^com\.googleusercontent\.apps\.\d+-[a-z0-9]+$/);
  assert.equal(cfg.expo.extra.nativeParts.googleSignIn, true);
  assert.equal(cfg.expo.extra.nativeParts.webBrowser, true);
  // 애플 로그인 권한은 애플 계정으로 서명을 새로 만든 빌드에만 — 권한을 빼는 플러그인과 그 표시는 늘 반대로 짝이 맞아야 한다
  // (main 은 플러그인을 두고 표시가 없다. 애플 계정으로 서명하는 가지는 플러그인을 빼고 표시를 넣는다)
  assert.equal(cfg.expo.plugins.includes('./plugins/withoutAppleSignIn'), cfg.expo.extra.nativeParts.appleSignIn !== true);
});

test('nativeRev 는 4 그대로 — 5 로 올리면 건강 앱 새 권한(키 · 체지방 · 잠)까지 같이 켜진다', () => {
  const cfg = JSON.parse(read('app.json')) as { expo: { extra: { nativeRev: number } } };
  assert.equal(cfg.expo.extra.nativeRev, 4);
});
