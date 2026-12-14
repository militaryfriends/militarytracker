/**
 * 생체 인증(Face ID · 지문) — 생체 로그인 · 앱 잠금 · 민감 작업 확인 (2026-12-04, 1.1.1 빌드부터).
 *
 * 얼굴 · 지문 정보는 앱이 받지 않는다. 기기가 맞다/아니다만 알려 준다.
 *  · 생체 로그인: 서버가 준 비밀값을 '생체 확인이 있어야 읽히는' 보관함에 넣어 두고, 로그아웃 뒤에 그 값으로
 *    서버에서 로그인 토큰을 받는다(functions/src/biometric.ts). 얼굴 · 지문을 새로 등록하면 OS 가 그 값을 못 읽게 해
 *    저절로 무효가 된다 — 그때는 비밀번호로 한 번 로그인해 다시 켠다. 로그아웃해도 등록은 남는다.
 *  · 앱 잠금: 기기 안에서만(서버 없음). 켜면 앱을 열 때와 5분 넘게 나갔다 올 때 묻는다. 기본은 꺼짐.
 *
 * 네이티브 모듈(expo-local-authentication · expo-secure-store)은 1.1.1 빌드부터 들어 있다.
 * 옛 빌드 · 웹 · Expo Go 에서는 모듈이 없거나 못 써서 전부 '지원 안 함'으로 답한다(버튼 · 카드가 숨는다) — 코드 푸시가 먼저 가도 안 깨진다.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable } from 'firebase/functions';
import { signInWithCustomToken } from 'firebase/auth';
import { auth, functions } from './firebase';
import { nativeRev, NATIVE_REV_BIO } from '../utils/nativeBuild';
import { t, tr } from '../i18n';
import { awayTooLong } from '../utils/bioAway';
import { euRoOf } from '../utils/josa';

type LA = typeof import('expo-local-authentication');
type SS = typeof import('expo-secure-store');
let la: LA | null = null;
let ss: SS | null = null;
// 1.1.1 빌드(nativeRev 3)부터 — 옛 빌드는 모듈이 없다
if (Platform.OS !== 'web' && nativeRev() >= NATIVE_REV_BIO) {
  try { la = require('expo-local-authentication') as LA; } catch { la = null; }
  try { ss = require('expo-secure-store') as SS; } catch { ss = null; }
}

export type BioKind = 'face' | 'finger' | 'bio';
/** 화면에 쓰는 이름 */
export const bioName = (k: BioKind): string =>
  k === 'face' ? (Platform.OS === 'ios' ? 'Face ID' : '얼굴 인식') : k === 'finger' ? (Platform.OS === 'ios' ? 'Touch ID' : '지문') : '생체 인증';

const K_SECRET = 'mt_bio_secret';
const K_DEVICE = 'mt-bio-device';
/** 이 기기에 생체 로그인을 켠 계정 — { uid, email }. 로그인 화면이 누구 것인지 보여 준다 */
const K_OWNER = 'mt-bio-owner';
/** 안내를 본 기록 — 'done'(켰음 · 다시 보지 않기) 또는 'later:<ms>' */
const K_OFFER = 'mt-bio-offer';
const K_LOCK = 'mt-app-lock';
const LATER_MS = 90 * 24 * 60 * 60 * 1000;

export interface BioSupport { ok: boolean; kind: BioKind; /** 생체 로그인까지 되는지(강한 생체 인증 + 보관함) */ login: boolean }
const NONE: BioSupport = { ok: false, kind: 'bio', login: false };

let supportCache: Promise<BioSupport> | null = null;
/** 이 기기에서 쓸 수 있는가 — 등록된 얼굴 · 지문이 있어야 한다 */
export function bioSupport(): Promise<BioSupport> {
  if (!supportCache) {
    supportCache = (async (): Promise<BioSupport> => {
      if (!la) return NONE;
      try {
        const [hw, enrolled, types] = await Promise.all([la.hasHardwareAsync(), la.isEnrolledAsync(), la.supportedAuthenticationTypesAsync()]);
        if (!hw || !enrolled) return NONE;
        const T = la.AuthenticationType;
        const kind: BioKind = types.includes(T.FACIAL_RECOGNITION) && !types.includes(T.FINGERPRINT) ? 'face'
          : types.includes(T.FINGERPRINT) && !types.includes(T.FACIAL_RECOGNITION) ? 'finger'
          : Platform.OS === 'ios' && types.includes(T.FACIAL_RECOGNITION) ? 'face' : 'bio';
        // 보관함은 강한 생체 인증(안드로이드 Class 3 — 지문 · 3D 얼굴)만 받는다. 카메라 얼굴 인식만 있는 기기는 잠금만 된다
        const login = !!ss && (await Promise.resolve(ss.canUseBiometricAuthentication()).catch(() => false));
        return { ok: true, kind, login };
      } catch {
        return NONE;
      }
    })();
  }
  return supportCache;
}
/** 설정에서 얼굴 · 지문을 등록하고 돌아왔을 때 다시 보게 */
export const resetBioSupport = (): void => { supportCache = null; };

/** 생체 확인 한 번(앱 잠금 · 민감 작업). 실패 · 취소면 false. 여러 번 틀리면 기기 암호로 넘어간다 */
export async function bioConfirm(reason: string): Promise<boolean> {
  if (!la) return false;
  try {
    const r = await la.authenticateAsync({ promptMessage: tr(reason), cancelLabel: tr('취소'), fallbackLabel: tr('기기 암호 사용') });
    return r.success;
  } catch {
    return false;
  }
}

async function deviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(K_DEVICE);
  if (!id) {
    // 식별만 하면 된다(비밀이 아니다) — 비밀값은 서버가 만든다
    const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    id = Array.from({ length: 32 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
    await AsyncStorage.setItem(K_DEVICE, id);
  }
  return id;
}

const call = async (bio: Record<string, unknown>): Promise<Record<string, unknown>> => {
  const fn = httpsCallable(functions, 'subStatus', { timeout: 20_000 });
  return ((await fn({ bio })).data ?? {}) as Record<string, unknown>;
};

export interface BioOwner { uid: string; email: string }
/** 이 기기에 생체 로그인을 켜 둔 계정(없으면 null) */
export async function bioOwner(): Promise<BioOwner | null> {
  try {
    const raw = await AsyncStorage.getItem(K_OWNER);
    const o = raw ? (JSON.parse(raw) as Partial<BioOwner>) : null;
    return o && typeof o.uid === 'string' && typeof o.email === 'string' ? { uid: o.uid, email: o.email } : null;
  } catch {
    return null;
  }
}

/** 이메일 가리기 — 'na***@gmail.com' */
export const maskEmail = (email: string): string => {
  const [id, host] = email.split('@');
  if (!host) return email;
  return `${id.slice(0, 2)}${'*'.repeat(Math.max(1, Math.min(4, id.length - 2)))}@${host}`;
};

export class BioError extends Error {
  constructor(public code: 'unsupported' | 'cancel' | 'changed' | 'server' | 'network', message: string) { super(message); }
}

/** 생체 로그인 켜기 — 로그인한 상태에서. 안드로이드는 보관함에 넣을 때 지문을 한 번 묻는다 */
export async function enableBioLogin(): Promise<void> {
  const sup = await bioSupport();
  const user = auth.currentUser;
  if (!sup.login || !ss || !user) throw new BioError('unsupported', '이 기기에서는 생체 로그인을 쓸 수 없어요.');
  // iOS 는 새 값을 넣을 때 묻지 않는다 — 본인 확인을 한 번 거친다
  if (Platform.OS === 'ios' && !(await bioConfirm(t('{bioName}{v} 로그인을 켭니다', { bioName: bioName(sup.kind), v: euRoOf(bioName(sup.kind)) })))) throw new BioError('cancel', '취소했어요.');
  const id = await deviceId();
  let secret: unknown;
  try {
    secret = (await call({ action: 'register', deviceId: id, platform: Platform.OS, label: Platform.OS === 'ios' ? 'iPhone' : 'Android' })).secret;
  } catch (e) {
    const m = String((e as Error)?.message ?? '');
    throw m.includes('BIO_SERVER')
      ? new BioError('server', '서버 준비가 덜 됐어요. 잠시 후 다시 해 주세요.')
      : new BioError('network', '연결을 확인하고 다시 해 주세요.');
  }
  if (typeof secret !== 'string') throw new BioError('server', '서버 준비가 덜 됐어요. 잠시 후 다시 해 주세요.');
  try {
    await ss.setItemAsync(K_SECRET, secret, {
      requireAuthentication: true, authenticationPrompt: '생체 로그인을 켭니다',
      keychainAccessible: ss.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
    });
  } catch {
    // 보관하지 못했으면 서버 등록도 되돌린다
    call({ action: 'revoke', deviceId: id }).catch(() => {});
    throw new BioError('cancel', '생체 확인을 마치지 못했어요.');
  }
  await AsyncStorage.setItem(K_OWNER, JSON.stringify({ uid: user.uid, email: user.email ?? '' }));
  await AsyncStorage.setItem(K_OFFER, 'done');
}

/** 생체 로그인 끄기 — 서버 등록도 지운다(로그인 상태일 때) */
export async function disableBioLogin(): Promise<void> {
  const id = await deviceId();
  await ss?.deleteItemAsync(K_SECRET).catch(() => {});
  await AsyncStorage.removeItem(K_OWNER);
  if (auth.currentUser) await call({ action: 'revoke', deviceId: id }).catch(() => {});
}

/** 기기 쪽 흔적만 지운다 — 계정 삭제 뒤(서버는 accountDelete 가 지운다) */
export async function forgetBioLocal(): Promise<void> {
  await ss?.deleteItemAsync(K_SECRET).catch(() => {});
  await AsyncStorage.multiRemove([K_OWNER, K_OFFER, K_LOCK]);
}

/** 생체 로그인 — 성공하면 Firebase 로그인까지 끝난다(화면 이동은 라우팅 가드가) */
export async function bioLogin(): Promise<void> {
  const sup = await bioSupport();
  if (!sup.login || !ss) throw new BioError('unsupported', '이 기기에서는 생체 로그인을 쓸 수 없어요.');
  let secret: string | null = null;
  try {
    secret = await ss.getItemAsync(K_SECRET, { requireAuthentication: true, authenticationPrompt: '밀리터리트래커 로그인' });
  } catch (e) {
    const m = String((e as Error)?.message ?? e).toLowerCase();
    // 취소 · 실패는 그대로 두고 다시 시도하게. 열쇠가 무효가 된 경우만 등록을 지운다
    if (m.includes('invalidated') || m.includes('not found') || m.includes('could not decrypt') || m.includes('key permanently')) secret = null;
    else throw new BioError('cancel', '생체 확인을 마치지 못했어요. 계속 안 되면 비밀번호로 로그인해 주세요.');
  }
  if (!secret) {
    await ss.deleteItemAsync(K_SECRET).catch(() => {});
    await AsyncStorage.removeItem(K_OWNER);
    throw new BioError('changed', '기기의 얼굴 · 지문 정보가 바뀌어 생체 로그인이 꺼졌어요. 비밀번호로 로그인한 뒤 설정에서 다시 켜 주세요.');
  }
  let token: unknown;
  try {
    token = (await call({ action: 'login', deviceId: await deviceId(), secret })).token;
  } catch (e) {
    const m = String((e as Error)?.message ?? '');
    if (m.includes('BIO_INVALID')) {
      await ss.deleteItemAsync(K_SECRET).catch(() => {});
      await AsyncStorage.removeItem(K_OWNER);
      throw new BioError('changed', '이 기기의 생체 로그인 등록이 지워졌어요. 비밀번호로 로그인한 뒤 설정에서 다시 켜 주세요.');
    }
    throw m.includes('BIO_SERVER') ? new BioError('server', '서버 준비가 덜 됐어요. 비밀번호로 로그인해 주세요.') : new BioError('network', '연결을 확인하고 다시 해 주세요.');
  }
  if (typeof token !== 'string') throw new BioError('server', '서버 준비가 덜 됐어요. 비밀번호로 로그인해 주세요.');
  await signInWithCustomToken(auth, token);
}

/** 비밀번호 로그인 직후 "생체 로그인을 켤까요?"를 물을지 */
export async function shouldOfferBio(uid: string): Promise<boolean> {
  const sup = await bioSupport();
  if (!sup.login) return false;
  const owner = await bioOwner();
  if (owner?.uid === uid) return false;
  const seen = await AsyncStorage.getItem(K_OFFER);
  if (seen === 'done') return false;
  if (seen?.startsWith('later:')) return Date.now() - Number(seen.slice(6)) > LATER_MS;
  return true;
}
export const offerLater = (): Promise<void> => AsyncStorage.setItem(K_OFFER, `later:${Date.now()}`);
export const offerNever = (): Promise<void> => AsyncStorage.setItem(K_OFFER, 'done');

// ─── 앱 잠금 ───────────────────────────────────────────────────────────────
export const appLockOn = async (): Promise<boolean> => (await AsyncStorage.getItem(K_LOCK)) === '1';
export async function setAppLock(on: boolean): Promise<void> {
  if (on) await AsyncStorage.setItem(K_LOCK, '1'); else await AsyncStorage.removeItem(K_LOCK);
}
/** 나갔다 돌아왔을 때 다시 묻는 기준 */
export const LOCK_AFTER_MS = 5 * 60 * 1000;

// ─── 일주일 넘게 안 들어온 계정(12/14) ─────────────────────────────────────
/** 마지막으로 앱을 쓴 시각 */
const K_SEEN = 'mt-bio-seen';
export const markSeen = (): Promise<void> => AsyncStorage.setItem(K_SEEN, String(Date.now())).catch(() => {});
/** 이 기기에 지문 · Face ID 로그인을 켠 계정이 일주일 넘게 안 들어왔는가 */
export async function bioAway(uid: string): Promise<boolean> {
  if ((await bioOwner())?.uid !== uid) return false;
  return awayTooLong(await AsyncStorage.getItem(K_SEEN).catch(() => null), Date.now());
}

// ─── 방금 직접 로그인했는지(이번 실행) — 안내 · 잠금이 쓴다 ─────────────────
let passwordLogin = false;
let manualLogin = false;
/** 로그인 화면에서 로그인에 성공했을 때 부른다. password: 비밀번호로 했는지(생체 로그인 안내 대상) */
export function markLogin(password: boolean): void {
  manualLogin = true;
  if (password) passwordLogin = true;
}
/** 비밀번호 로그인 직후인가 — 한 번 읽으면 지워진다 */
export function takePasswordLogin(): boolean { const v = passwordLogin; passwordLogin = false; return v; }
/** 방금 직접 로그인했으면 앱 잠금을 한 번 건너뛴다 */
export function takeManualLogin(): boolean { const v = manualLogin; manualLogin = false; return v; }
