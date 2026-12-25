/**
 * 소셜 로그인 부품만 미리 넣기(12/25 대표 '미리 넣는 게 좋을 듯') — 빌드에만 들어가는 것(아이폰의 구글 주소 · 애플 로그인 권한)을
 * 먼저 싣고, 버튼은 콘솔 설정과 실제 폰 확인이 끝난 뒤 코드 푸시로 연다.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SOCIAL } from '../../config/social';

const read = (p: string): string => readFileSync(p, 'utf8');

test('버튼은 꺼져 있다 — 값이 비어 있고 애플도 false(안 돌려 본 버튼이 심사 · 유저에게 보이지 않게)', () => {
  assert.equal(SOCIAL.googleWebClientId, '');
  assert.equal(SOCIAL.googleIosClientId, '');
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

test('nativeRev 는 4 그대로 — 5 로 올리면 건강 앱 새 권한(키 · 체지방 · 잠)까지 같이 켜진다', () => {
  const cfg = JSON.parse(read('app.json')) as { expo: { extra: { nativeRev: number } } };
  assert.equal(cfg.expo.extra.nativeRev, 4);
});
