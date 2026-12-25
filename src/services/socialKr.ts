/**
 * 카카오 · 네이버 로그인(12/25) — 웹 창으로 다녀오는 방식이라 새 빌드 없이 코드 푸시로 붙는다. 설계: docs/social-kr.md
 *
 *   1) 앱이 비밀값을 만들고 그 해시만 서버에 보낸다 → 서버가 카카오 · 네이버 로그인 주소를 준다
 *   2) 그 주소를 앱 안 브라우저 창으로 연다(expo-web-browser — 1.1.4 빌드부터, nativeParts.webBrowser)
 *   3) 로그인이 끝나면 서버가 일회용 표를 militarytracker://social 로 돌려보낸다
 *   4) 표 + 비밀값을 서버에 내고 Firebase 로그인 토큰을 받아 로그인한다
 * 서버: functions/src/socialKr.ts. 스위치: src/config/social.ts 의 kakao · naver(기본 꺼짐).
 * 버튼이 보일지는 socialAuth.ts socialSupport 가 정한다 — 여기는 다녀오는 일만 한다.
 *
 * 부품이 없는 빌드(1.1.3 이하가 같은 코드를 받은 경우)에서 죽지 않게 expo-web-browser · expo-crypto 는 맨 위에서 import 하지 않는다.
 */
import { Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from './firebase';
import { FIREBASE_PUBLIC_CONFIG } from '../config/firebasePublic';
import { hasNativePart } from '../utils/nativeBuild';
import { krBackUrl, krEndpoint, krWebOrigin, queryOf, KR_RETURN, type KrKind } from '../utils/socialKrUrl';

export type { KrKind } from '../utils/socialKrUrl';

/** 서버가 알려 준 실패 까닭 — taken: 같은 이메일의 인증 전 계정이 있다, off: 아직 안 켜졌다 */
export class KrFail extends Error {
  code: 'taken' | 'off' | 'failed';
  constructor(code: 'taken' | 'off' | 'failed') {
    super(`socialKr:${code}`);
    this.code = code;
  }
}

const BASE = krEndpoint(FIREBASE_PUBLIC_CONFIG.projectId);
const VERIFIER_KEY = 'mt-sk-v';

/** 이 빌드로 웹 창 로그인을 할 수 있는가 — 창을 여는 부품과 난수 · 해시 부품이 둘 다 있어야 한다 */
export function krPartOk(): boolean {
  // 웹은 서버가 돌려보내는 그 주소에서만 — 다른 주소에서 시작하면 돌아와서 비밀값을 못 찾는다
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' && !!window.crypto?.subtle && window.location.origin === krWebOrigin(FIREBASE_PUBLIC_CONFIG.projectId);
  }
  if (!hasNativePart('webBrowser')) return false;
  try {
    return !!requireOptionalNativeModule('ExpoWebBrowser') && !!requireOptionalNativeModule('ExpoCrypto');
  } catch {
    return false;
  }
}

/* eslint-disable @typescript-eslint/no-require-imports */
interface BrowserMod {
  openAuthSessionAsync: (url: string, redirectUrl?: string | null) => Promise<{ type: string; url?: string }>;
}
type CryptoMod = typeof import('expo-crypto');
const browserMod = (): BrowserMod => require('expo-web-browser');
const cryptoMod = (): CryptoMod => require('expo-crypto');
/* eslint-enable @typescript-eslint/no-require-imports */

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** 비밀값(verifier)과 그 해시(challenge) — 둘 다 64자 16진수 */
async function makeSecret(): Promise<{ verifier: string; challenge: string }> {
  if (Platform.OS === 'web') {
    const verifier = hex(window.crypto.getRandomValues(new Uint8Array(32)));
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return { verifier, challenge: hex(new Uint8Array(digest)) };
  }
  const C = cryptoMod();
  const verifier = hex(C.getRandomBytes(32));
  const challenge = await C.digestStringAsync(C.CryptoDigestAlgorithm.SHA256, verifier);
  return { verifier, challenge };
}

async function call<T>(path: string, body: unknown, bearer?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' });
  }
  const json = (await res.json().catch(() => null)) as (T & { e?: string }) | null;
  if (!res.ok || !json) throw new KrFail(json?.e === 'off' ? 'off' : 'failed');
  return json;
}

/** bearer: 연결 끊기는 로그인한 본인만 시작할 수 있다(서버가 ID 토큰을 본다) */
const begin = (p: KrKind, c: string, m: 'login' | 'unlink', bearer?: string) =>
  call<{ url: string }>('/begin', { p, c, m, r: Platform.OS === 'web' ? 'web' : 'app' }, bearer).then((r) => r.url);

/**
 * 창을 열고 돌아온 주소의 값을 받는다. 창을 닫았으면 null.
 * 안드로이드는 '창이 닫혔다'와 '앱으로 돌아왔다'가 거의 동시에 와서 닫힘이 먼저 잡힐 때가 있다 → 돌아온 주소를 따로 듣고 잠깐 기다린다.
 */
async function openWindow(url: string): Promise<Record<string, string> | null> {
  let late: string | null = null;
  const sub = Linking.addEventListener('url', (e) => { if (e.url.startsWith(KR_RETURN)) late = e.url; });
  try {
    const res = await browserMod().openAuthSessionAsync(url, KR_RETURN);
    if (res.type === 'success' && res.url) return queryOf(res.url);
    if (Platform.OS === 'android') {
      for (let i = 0; i < 8 && !late; i += 1) await new Promise((r) => setTimeout(r, 100));
    }
    return late ? queryOf(late) : null;
  } finally {
    sub.remove();
  }
}

async function finish(ticket: string, verifier: string): Promise<void> {
  const r = await call<{ token: string }>('/token', { t: ticket, v: verifier });
  await signInWithCustomToken(auth, r.token);
}

function failOf(q: Record<string, string>): KrFail | 'cancel' | null {
  const e = q.ske;
  if (!e) return null;
  if (e === 'cancel') return 'cancel';
  return new KrFail(e === 'taken' || e === 'off' ? e : 'failed');
}

/**
 * 카카오 · 네이버 로그인. true = 로그인됨, false = 사용자가 창을 닫았다(조용히).
 * 웹은 페이지가 카카오 · 네이버로 넘어갔다 돌아오므로 여기서 끝나지 않는다 — 돌아온 뒤 finishKrWebReturn 이 마무리한다.
 */
export async function signInKr(kind: KrKind): Promise<boolean> {
  const { verifier, challenge } = await makeSecret();
  const url = await begin(kind, challenge, 'login');
  if (Platform.OS === 'web') {
    window.sessionStorage.setItem(VERIFIER_KEY, verifier);
    window.location.assign(url);
    return new Promise<boolean>(() => {});
  }
  const q = await openWindow(url);
  if (!q) return false;
  const fail = failOf(q);
  if (fail === 'cancel') return false;
  if (fail) throw fail;
  if (!q.sk) throw new KrFail('failed');
  await finish(q.sk, verifier);
  return true;
}

/**
 * 웹 — 카카오 · 네이버에서 로그인 화면으로 돌아왔으면(주소에 표가 붙어 있다) 로그인을 마무리한다.
 * 'none' = 돌아온 게 아니다, 'done' = 로그인됨, 'cancel' = 취소. 실패는 던진다(KrFail).
 */
export async function finishKrWebReturn(): Promise<'none' | 'done' | 'cancel'> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'none';
  const q = queryOf(window.location.href);
  if (!q.sk && !q.ske) return 'none';
  // 표를 주소창 · 방문 기록에 남기지 않는다
  window.history.replaceState(null, '', krBackUrl(window.location.pathname));
  const verifier = window.sessionStorage.getItem(VERIFIER_KEY);
  window.sessionStorage.removeItem(VERIFIER_KEY);
  const fail = failOf(q);
  if (fail === 'cancel') return 'cancel';
  if (fail) throw fail;
  if (!verifier) throw new KrFail('failed');
  await finish(q.sk, verifier);
  return 'done';
}

/** 이 계정에 이어진 회사 — 계정 삭제 화면이 네이버 창을 띄울지 정할 때. 못 읽으면 빈 목록 */
export async function krLinks(): Promise<KrKind[]> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return [];
    const r = await call<{ providers: KrKind[] }>('/links', {}, idToken);
    return Array.isArray(r.providers) ? r.providers.filter((p) => p === 'kakao' || p === 'naver') : [];
  } catch {
    return [];
  }
}

/**
 * 계정 삭제 전 — 네이버 쪽 연결 끊기(네이버는 본인이 방금 로그인한 토큰으로만 끊긴다. 카카오는 서버가 알아서 끊는다).
 * 'done' = 끊었다, 'skip' = 창을 열 수 없는 빌드 · 웹이라 넘어간다, 'undone' = 못 끊었다(창을 닫음 · 다른 네이버 계정 · 서버 실패).
 * 'undone' 이면 화면이 그대로 삭제할지 묻는다 — 네이버 비밀번호를 잊은 사람도 계정은 지울 수 있어야 한다.
 */
export async function unlinkNaver(): Promise<'done' | 'skip' | 'undone'> {
  if (Platform.OS === 'web' || !krPartOk()) return 'skip';
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return 'undone';
    const { challenge } = await makeSecret();
    const url = await begin('naver', challenge, 'unlink', idToken);
    const q = await openWindow(url);
    return q?.sku === '1' ? 'done' : 'undone';
  } catch {
    return 'undone';
  }
}
