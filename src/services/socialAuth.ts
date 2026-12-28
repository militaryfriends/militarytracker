/**
 * 구글 · 애플 로그인(12/16) — 소셜 계정으로 Firebase 에 로그인한다. 처음이면 가입, 이미 있으면 로그인.
 *
 *  · 앱: 1.1.3 빌드(nativeRev 5)부터, 또는 부품 표시(nativeParts googleSignIn · appleSignIn)가 든 12/25 빌드부터. 모듈은 `nativeRev() >= NATIVE_REV_SOCIAL` 일 때만 불러온다 — 옛 빌드가 코드 푸시를 받아도 안 깨지게.
 *    애플 = expo-apple-authentication(아이폰만) → OAuthProvider('apple.com') 자격 증명(nonce 는 expo-crypto 로 sha256).
 *    구글 = @react-native-google-signin/google-signin → GoogleAuthProvider 자격 증명.
 *  · 웹: 구글만 Firebase 팝업(SOCIAL.googleOnWeb). 애플 웹 로그인은 서비스 ID 설정이 따로 필요해 넣지 않았다.
 *  · 설정 값(클라이언트 ID)과 모두에게 보일지(google · apple)는 src/config/social.ts — 꺼져 있으면 시험을 켠 폰에만 보인다(socialTest.ts).
 * 사용자 문서는 세션(session.ts)이 만든다(ensureUserDoc 이 authProvider 를 providerData 에서 읽는다).
 * 약관 동의는 화면(SocialConsent)이 로그인 전에 받는다.
 * 계정 삭제 때 애플 토큰 끊기(애플 심사 5.1.1(v))는 revokeApple().
 * 카카오 · 네이버(12/25)는 웹 창으로 다녀온다 — socialKr.ts. 스위치는 SOCIAL.kakao · SOCIAL.naver(기본 꺼짐).
 */
import { Platform } from 'react-native';
import {
  GoogleAuthProvider, OAuthProvider, signInWithCredential, signInWithPopup, updateProfile, revokeAccessToken,
} from 'firebase/auth';
import { auth } from './firebase';
import { SOCIAL } from '../config/social';
import { socialTestOn } from './socialTest';
import { hasNativePart, nativeRev, NATIVE_REV_SOCIAL } from '../utils/nativeBuild';
import { KrFail, krLinks, krPartOk, signInKr, unlinkNaver } from './socialKr';

export type SocialKind = 'apple' | 'google' | 'kakao' | 'naver';
/** 버튼이 하나도 없는 상태 */
export const NO_SOCIAL: Record<SocialKind, boolean> = { apple: false, google: false, kakao: false, naver: false };
/** 보일 버튼이 하나라도 있는가 — 화면이 '또는' 줄을 같이 숨길 때 */
export const anySocial = (s: Record<SocialKind, boolean> | null | undefined): boolean => !!s && (s.apple || s.google || s.kakao || s.naver);

/** 사용자가 창을 닫았다 — 오류 안내 없이 조용히 */
export class SocialCancel extends Error {
  constructor() {
    super('cancelled');
  }
}

/**
 * 이 빌드에 그 로그인의 부품이 들었는가 — nativeRev 5 이거나, 12/25 빌드의 부품 표시(app.json extra.nativeParts).
 * 부품만 미리 넣은 빌드는 src/config/social.ts 를 켜고 코드 푸시하면 버튼이 열린다(새 빌드 없이).
 */
const partOk = (part: 'googleSignIn' | 'appleSignIn') =>
  Platform.OS !== 'web' && (nativeRev() >= NATIVE_REV_SOCIAL || hasNativePart(part));

/* eslint-disable @typescript-eslint/no-require-imports */
type AppleMod = typeof import('expo-apple-authentication');
type CryptoMod = typeof import('expo-crypto');
type GoogleMod = typeof import('@react-native-google-signin/google-signin');
const appleMod = (): AppleMod => require('expo-apple-authentication');
const cryptoMod = (): CryptoMod => require('expo-crypto');
const googleMod = (): GoogleMod => require('@react-native-google-signin/google-signin');
/* eslint-enable @typescript-eslint/no-require-imports */

/** 이 빌드에서 시험해 볼 수 있는 로그인 — 관리자 탭의 시험 스위치가 쓴다 */
export const socialParts = (): { google: boolean; apple: boolean } => {
  const apple = Platform.OS === 'ios' && partOk('appleSignIn');
  return { apple, google: partOk('googleSignIn') && (Platform.OS !== 'ios' || apple) };
};

/** 이 기기 · 이 빌드에서 보일 버튼 */
export async function socialSupport(): Promise<Record<SocialKind, boolean>> {
  if (Platform.OS === 'web') {
    const kr = SOCIAL.krOnWeb && krPartOk();
    return { apple: false, google: SOCIAL.googleOnWeb, kakao: kr && SOCIAL.kakao, naver: kr && SOCIAL.naver };
  }
  const appleOk = partOk('appleSignIn');
  const googleOk = partOk('googleSignIn');
  const test = await socialTestOn();
  let apple = false;
  if (appleOk && Platform.OS === 'ios' && (SOCIAL.apple || test)) {
    try {
      apple = await appleMod().isAvailableAsync();
    } catch {
      apple = false;
    }
  }
  // 아이폰은 애플 로그인이 같이 보일 때만 다른 회사 로그인을 연다 — 다른 회사 로그인만 있으면 애플 심사(4.8)에서 걸린다
  const withApple = Platform.OS !== 'ios' || apple;
  const google = googleOk && (SOCIAL.google || test) && !!SOCIAL.googleWebClientId && (Platform.OS !== 'ios' || (!!SOCIAL.googleIosClientId && apple));
  // 카카오 · 네이버는 웹 창으로 다녀온다 — 창을 여는 부품이 든 빌드(1.1.4, nativeParts.webBrowser)에서만
  const kr = (SOCIAL.kakao || SOCIAL.naver) && withApple && krPartOk();
  return { apple, google, kakao: kr && SOCIAL.kakao, naver: kr && SOCIAL.naver };
}

let googleReady = false;
function googleConfigured(m: GoogleMod) {
  if (googleReady) return;
  m.GoogleSignin.configure({
    webClientId: SOCIAL.googleWebClientId,
    iosClientId: SOCIAL.googleIosClientId || undefined,
  });
  googleReady = true;
}

async function google(): Promise<void> {
  if (Platform.OS === 'web') {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new SocialCancel();
      throw e;
    }
    return;
  }
  const m = googleMod();
  googleConfigured(m);
  if (Platform.OS === 'android') await m.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // 지난번 계정을 묻지 않고 바로 쓰지 않게 — 계정을 고르는 창이 매번 뜬다
  await m.GoogleSignin.signOut().catch(() => {});
  let res: Awaited<ReturnType<typeof m.GoogleSignin.signIn>>;
  try {
    res = await m.GoogleSignin.signIn();
  } catch (e) {
    if ((e as { code?: string })?.code === m.statusCodes.SIGN_IN_CANCELLED) throw new SocialCancel();
    throw e;
  }
  if (res.type !== 'success') throw new SocialCancel();
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('google: no idToken');
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
}

function randomNonce(): string {
  const bytes = cryptoMod().getRandomBytes(32);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function appleCredential(): Promise<{ idToken: string; raw: string; code: string | null; name: string }> {
  const A = appleMod();
  const C = cryptoMod();
  const raw = randomNonce();
  const hashed = await C.digestStringAsync(C.CryptoDigestAlgorithm.SHA256, raw);
  try {
    const r = await A.signInAsync({
      requestedScopes: [A.AppleAuthenticationScope.FULL_NAME, A.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    if (!r.identityToken) throw new Error('apple: no identityToken');
    // 이름은 처음 한 번만 온다(애플) — 한국식으로 성 + 이름
    const n = r.fullName;
    const name = [n?.familyName, n?.givenName].filter(Boolean).join('').trim();
    return { idToken: r.identityToken, raw, code: r.authorizationCode, name };
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') throw new SocialCancel();
    throw e;
  }
}

async function apple(): Promise<void> {
  const c = await appleCredential();
  const cred = new OAuthProvider('apple.com').credential({ idToken: c.idToken, rawNonce: c.raw });
  const r = await signInWithCredential(auth, cred);
  if (c.name && !r.user.displayName) await updateProfile(r.user, { displayName: c.name.slice(0, 40) }).catch(() => {});
}

/** 소셜 로그인 — 처음이면 가입. 취소면 SocialCancel */
export async function signInWithSocial(kind: SocialKind): Promise<void> {
  if (kind === 'google') await google();
  else if (kind === 'apple') await apple();
  else if (!(await signInKr(kind))) throw new SocialCancel();
}

/**
 * 계정 삭제 직전 — 네이버로 이어진 계정이면 네이버 창으로 한 번 더 확인받아 네이버 쪽 연결을 끊는다(카카오는 서버가 끊는다).
 * false = 네이버 연결을 못 끊었다(창을 닫음 등) — 화면이 그대로 삭제할지 묻는다. 이어진 게 없으면 아무것도 하지 않고 true.
 */
export async function revokeKr(): Promise<boolean> {
  if (!SOCIAL.kakao && !SOCIAL.naver) return true;
  const links = await krLinks();
  if (!links.includes('naver')) return true;
  return (await unlinkNaver()) !== 'undone';
}

/** 이 계정이 애플로 들어온 계정인지 */
export function isAppleAccount(): boolean {
  return !!auth.currentUser?.providerData.some((p) => p.providerId === 'apple.com');
}

/**
 * 계정 삭제 직전 — 애플 로그인 계정이면 애플 창으로 한 번 더 확인받아 토큰을 끊는다(애플 심사 5.1.1(v)).
 * Firebase 콘솔의 Apple 'OAuth 코드 흐름 구성'(팀 ID · 키 ID · 개인 키)이 있어야 끊긴다. 실패해도 삭제는 막지 않는다.
 * 사용자가 애플 창을 닫으면 SocialCancel — 삭제를 멈춘다.
 */
export async function revokeApple(): Promise<void> {
  if (!isAppleAccount() || Platform.OS !== 'ios' || !partOk('appleSignIn')) return;
  const c = await appleCredential();
  if (!c.code) return;
  await revokeAccessToken(auth, c.code).catch(() => {});
}

/** 로그인 오류 → 안내 문장(한국어 원문 — 화면이 사전으로 바꾼다) */
export function socialMessage(e: unknown): string {
  if (e instanceof KrFail) {
    if (e.code === 'taken') return '이 이메일로 가입한 계정이 있어요. 이메일과 비밀번호로 로그인해 주세요.';
    if (e.code === 'off') return '이 로그인 방법은 아직 준비 중이에요. 이메일로 시작해 주세요.';
    return '로그인에 실패했습니다. 다시 시도해주세요.';
  }
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'auth/account-exists-with-different-credential' || code === 'auth/email-already-in-use') {
    return '이 이메일로 가입한 계정이 있어요. 이메일과 비밀번호로 로그인해 주세요.';
  }
  if (code === 'auth/operation-not-allowed') return '이 로그인 방법은 아직 준비 중이에요. 이메일로 시작해 주세요.';
  if (code === 'auth/network-request-failed') return '네트워크 연결을 확인해주세요.';
  if (code === 'auth/user-disabled') return '사용이 중지된 계정입니다.';
  if (code === 'auth/popup-blocked') return '팝업이 막혀 있어요. 브라우저에서 팝업을 허용해 주세요.';
  return '로그인에 실패했습니다. 다시 시도해주세요.';
}
