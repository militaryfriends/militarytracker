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
import { GoogleAuthProvider, OAuthProvider, signInWithCredential, signInWithPopup, updateProfile } from 'firebase/auth';
import { auth } from './firebase';
import { markLogin } from './biometric';
import { OWN_APP } from './health/types';
import { SOCIAL } from '../config/social';
import { socialTestOn } from './socialTest';
import { hasNativePart, nativeRev, NATIVE_REV_SOCIAL } from '../utils/nativeBuild';
import { appleOnly, appleRevokeRequest, codeOf, loginWays, socialWhy } from '../utils/socialLogin';
import { KrFail, krLinks, krPartOk, signInKr, unlinkNaver } from './socialKr';
import { t } from '../i18n';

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
/** 버튼 묶음(SocialButtons)도 애플이 주는 버튼을 여기서 꺼내 쓴다 — sup.apple 일 때만 부른다 */
export const appleMod = (): AppleMod => require('expo-apple-authentication');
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
    await signInWithPopup(auth, provider);
    return;
  }
  const m = googleMod();
  googleConfigured(m);
  if (Platform.OS === 'android') await m.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // 지난번 계정을 묻지 않고 바로 쓰지 않게 — 계정을 고르는 창이 매번 뜬다
  await m.GoogleSignin.signOut().catch(() => {});
  const res = await m.GoogleSignin.signIn();
  if (res.type !== 'success') throw new SocialCancel();
  const idToken = res.data.idToken;
  if (!idToken) throw Object.assign(new Error('google: no idToken'), { code: 'no-id-token' });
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
  const r = await A.signInAsync({
    requestedScopes: [A.AppleAuthenticationScope.FULL_NAME, A.AppleAuthenticationScope.EMAIL],
    nonce: hashed,
  });
  if (!r.identityToken) throw Object.assign(new Error('apple: no identityToken'), { code: 'no-id-token' });
  // 이름은 처음 한 번만 온다(애플) — 한국식으로 성 + 이름
  const n = r.fullName;
  const name = [n?.familyName, n?.givenName].filter(Boolean).join('').trim();
  return { idToken: r.identityToken, raw, code: r.authorizationCode, name };
}

async function apple(): Promise<void> {
  const c = await appleCredential();
  const cred = new OAuthProvider('apple.com').credential({ idToken: c.idToken, rawNonce: c.raw });
  const r = await signInWithCredential(auth, cred);
  if (c.name && !r.user.displayName) await updateProfile(r.user, { displayName: c.name.slice(0, 40) }).catch(() => {});
}

/** 소셜 로그인 — 처음이면 가입. 취소면 SocialCancel */
export async function signInWithSocial(kind: SocialKind): Promise<void> {
  // 지금 본인이 직접 로그인한다 — 앱 잠금을 켠 폰에서 들어오자마자 얼굴 · 지문을 또 묻지 않게(이메일 로그인과 같다).
  // 로그인이 끝난 뒤에 적으면 세션이 먼저 열려 늦을 수 있다
  markLogin(false);
  try {
    if (kind === 'google') await google();
    else if (kind === 'apple') await apple();
    else if (!(await signInKr(kind))) throw new SocialCancel();
  } catch (e) {
    if (socialWhy(codeOf(e)) === 'cancel') throw new SocialCancel();
    throw e;
  }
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

const providerIds = (): string[] => auth.currentUser?.providerData.map((p) => p.providerId) ?? [];

/** 계정을 지울 때 애플 창이 한 번 더 뜨는 계정 · 기기인가 */
export const appleOnDelete = (): boolean => Platform.OS === 'ios' && partOk('appleSignIn') && providerIds().includes('apple.com');

/** 지금 계정에 들어오는 방법('Google' · '이메일' …)과 이메일 — 설정이 보여 준다. apple = 애플로만 들어와 안드로이드에서는 못 여는 계정 */
export function myLogin(): { ways: string[]; email: string; apple: boolean } {
  const u = auth.currentUser;
  const ids = providerIds();
  return { ways: u ? loginWays(ids, u.uid) : [], email: u?.email ?? '', apple: appleOnly(ids) };
}

/** 애플 버튼이 없는 기기에서 구글로 들어온 계정인가 — 아이폰에서 Apple로 가입한 사람이 여기로 잘못 들어왔을 수 있다 */
export const googleWithoutApple = (): boolean => Platform.OS !== 'ios' && providerIds().includes('google.com');

/** 애플 서버가 답하지 않을 때 삭제가 멈춰 있지 않게 */
const REVOKE_WAIT_MS = 10_000;

/**
 * 계정 삭제 직전 — 애플 로그인 계정이면 애플 창으로 한 번 더 확인받아 애플 쪽 연결을 끊는다(애플 심사 5.1.1(v)).
 * Firebase 콘솔의 Apple 'OAuth 코드 흐름 구성'(팀 ID · 키 ID · 개인 키)이 있어야 끊긴다.
 * null = 끊었거나 끊을 것이 없다. 글자 = 못 끊은 까닭('' 은 본인이 애플 창을 닫음) — 화면이 그대로 삭제할지 묻는다(네이버와 같다).
 */
export async function revokeApple(): Promise<string | null> {
  if (!appleOnDelete()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const c = await appleCredential();
    const idToken = await auth.currentUser?.getIdToken();
    if (!c.code || !idToken) return 'no-code';
    const stop = new AbortController();
    timer = setTimeout(() => stop.abort(), REVOKE_WAIT_MS);
    const { url, init } = appleRevokeRequest({ apiKey: auth.app.options.apiKey ?? '', bundleId: OWN_APP, code: c.code, idToken });
    const res = await fetch(url, { ...init, signal: stop.signal });
    return res.ok ? null : String(res.status);
  } catch (e) {
    const code = codeOf(e);
    return socialWhy(code) === 'cancel' ? '' : code || 'error';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 계정을 지울 때 — 구글 계정의 '연결된 앱'에서도 이 앱을 뺀다(애플 심사 5.1.1(v): 앱 안에서 소셜 연결을 끊을 수 있어야 한다).
 * 기다리지 않는다: 이 폰에서 구글로 들어온 적이 있을 때만 되고, 안 되어도 계정 삭제는 그대로 간다.
 * 폰에 남아 있는 구글 계정이 지금 지우는 계정의 것일 때만 — 같은 폰을 쓰는 다른 사람의 연결을 끊지 않게 번호를 견준다.
 */
export async function revokeGoogle(): Promise<void> {
  const mine = auth.currentUser?.providerData.find((p) => p.providerId === 'google.com')?.uid;
  if (!mine || !partOk('googleSignIn') || !SOCIAL.googleWebClientId) return;
  try {
    googleConfigured(googleMod());
    const { GoogleSignin } = googleMod();
    const r = await GoogleSignin.signInSilently();
    if (r.type === 'success' && r.data.user.id === mine) await GoogleSignin.revokeAccess();
  } catch {
    // 이 폰에 구글 로그인이 남아 있지 않다 · 연결이 없다
  }
}

/** 로그인 오류 → 안내 문장(고른 언어로). 까닭을 모를 때는 번호를 붙인다 — 찍어 보낸 화면만 보고도 어디가 막혔는지 알게 */
export function socialMessage(e: unknown): string {
  if (e instanceof KrFail) {
    if (e.code === 'taken') return t('이 이메일로 이미 가입한 계정이 있어요. 처음 가입한 방법으로 로그인해 주세요.');
    if (e.code === 'off') return t('이 로그인 방법은 아직 준비 중이에요. 이메일로 시작해 주세요.');
    return t('로그인에 실패했습니다. 다시 시도해주세요.');
  }
  const code = codeOf(e);
  const num = code ? ` (${code})` : '';
  switch (socialWhy(code)) {
    case 'otherWay': return t('이 이메일로 이미 가입한 계정이 있어요. 처음 가입한 방법으로 로그인해 주세요.');
    case 'off': return t('이 로그인 방법은 아직 준비 중이에요. 이메일로 시작해 주세요.');
    case 'network': return t('네트워크 연결을 확인해주세요.');
    case 'crowded': return t('같은 인터넷에서 가입이 몰려 잠시 막혔어요. 와이파이를 끄거나 켜서 다른 인터넷으로 다시 해 주세요.');
    case 'blocked': return t('사용이 중지된 계정입니다.');
    case 'popup': return t('팝업이 막혀 있어요. 브라우저에서 팝업을 허용해 주세요.');
    case 'play': return t('Google Play 서비스를 켜거나 업데이트한 뒤 다시 해 주세요.');
    case 'appleId': return t('아이폰 설정에 Apple 계정이 로그인되어 있는지 확인한 뒤 다시 해 주세요.') + num;
    default: return t('로그인에 실패했습니다. 다시 시도해주세요.') + num;
  }
}
