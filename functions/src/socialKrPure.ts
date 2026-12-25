/**
 * 카카오 · 네이버 로그인의 판단 부분(12/25) — 주소 만들기 · 값 검사 · 프로필 읽기 · 어느 계정으로 들일지.
 * 네트워크 · Firestore 를 쓰지 않는다(시험: src/utils/__tests__/socialKr1225.test.ts). 실제 일은 socialKr.ts.
 *
 * 흐름(설계: docs/social-kr.md)
 *   앱 begin(챌린지) → 서버가 state 를 만들어 카카오 · 네이버 로그인 주소를 돌려준다
 *   → 사용자가 로그인 → 카카오 · 네이버가 서버(cb)로 code 를 보낸다(code 는 폰을 거치지 않는다)
 *   → 서버가 프로필을 읽고 계정을 정한 뒤 일회용 표(ticket)만 앱으로 돌려보낸다
 *   → 앱이 표 + 처음에 만든 비밀값(verifier)을 내면 서버가 로그인 토큰을 준다.
 * 표가 돌아오는 주소(militarytracker://)는 다른 앱이 가로챌 수 있다 — 비밀값이 없으면 표는 쓸모없다.
 * 막지 못하는 것: 같은 폰에 깔린 나쁜 앱이 스스로 로그인을 시작하는 경우(자기 비밀값을 쓴다). 앱 주소 방식의 한계라
 * 검증된 앱 링크(https 주소로 돌아오기)로 바꿔야 막힌다 — 새 빌드가 필요하다(docs/social-kr.md 5).
 */
import { createHash, timingSafeEqual } from 'crypto';

export type KrProvider = 'kakao' | 'naver';
/** login = 로그인 · 가입, unlink = 계정 삭제 전에 네이버 연결 끊기(네이버는 본인 토큰이 있어야 끊긴다) */
export type KrMode = 'login' | 'unlink';
/** 돌아갈 곳 — 앱(militarytracker://) · 웹(로그인 화면) */
export type KrReturn = 'app' | 'web';

export const KR_PROVIDERS: readonly KrProvider[] = ['kakao', 'naver'];
export const isKrProvider = (v: unknown): v is KrProvider => v === 'kakao' || v === 'naver';
export const isKrMode = (v: unknown): v is KrMode => v === 'login' || v === 'unlink';
export const isKrReturn = (v: unknown): v is KrReturn => v === 'app' || v === 'web';

/** state 는 10분, 표는 2분만 산다 — 로그인 창에서 비밀번호를 찾느라 머무는 시간은 넉넉히, 표는 바로 쓰니 짧게 */
export const STATE_TTL_MS = 10 * 60 * 1000;
export const TICKET_TTL_MS = 2 * 60 * 1000;

const HEX64 = /^[a-f0-9]{64}$/;
/** 앱이 만든 비밀값(verifier) · 그 해시(challenge) · 서버가 만든 state · 표 — 모두 64자 16진수 */
export const isHex64 = (v: unknown): v is string => typeof v === 'string' && HEX64.test(v);
export const sha256hex = (v: string): string => createHash('sha256').update(v).digest('hex');

/** 표를 낸 쪽이 처음 시작한 그 앱인가 — 비밀값의 해시가 시작할 때 받은 챌린지와 같아야 한다 */
export function verifierOk(verifier: unknown, challenge: unknown): boolean {
  if (!isHex64(verifier) || !isHex64(challenge)) return false;
  return timingSafeEqual(Buffer.from(sha256hex(verifier), 'hex'), Buffer.from(challenge, 'hex'));
}

/** serverConfig/socialKr 문서 — 값은 대표가 콘솔에서 넣는다. 한 회사의 값이 다 있어야 그 회사가 켜진다 */
export interface KrConfig {
  kakao?: { restKey: string; clientSecret: string; adminKey: string };
  naver?: { clientId: string; clientSecret: string };
}
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
/**
 * forUnlink: 연결 끊기에 쓸 때 — enabled 를 보지 않는다. 로그인을 꺼 둔 뒤에도 탈퇴하는 사람의 카카오 · 네이버 연결은 끊어야 한다.
 */
export function readKrConfig(raw: unknown, forUnlink = false): KrConfig {
  const d = (raw ?? {}) as { enabled?: unknown; kakao?: Record<string, unknown>; naver?: Record<string, unknown> };
  if (d.enabled !== true && !forUnlink) return {};
  const out: KrConfig = {};
  const k = { restKey: str(d.kakao?.restKey), clientSecret: str(d.kakao?.clientSecret), adminKey: str(d.kakao?.adminKey) };
  // 카카오 Client Secret 은 콘솔에서 꺼 둘 수도 있다 — REST 키만 있으면 로그인은 된다. Admin 키는 탈퇴 때 연결 끊기에만 쓴다
  if (k.restKey) out.kakao = k;
  const n = { clientId: str(d.naver?.clientId), clientSecret: str(d.naver?.clientSecret) };
  if (n.clientId && n.clientSecret) out.naver = n;
  return out;
}

const q = (o: Record<string, string>): string => new URLSearchParams(o).toString();

/** 사용자를 보낼 로그인 주소 */
export function authorizeUrl(p: KrProvider, cfg: KrConfig, state: string, redirectUri: string): string | null {
  if (p === 'kakao') {
    if (!cfg.kakao) return null;
    return `https://kauth.kakao.com/oauth/authorize?${q({ response_type: 'code', client_id: cfg.kakao.restKey, redirect_uri: redirectUri, state })}`;
  }
  if (!cfg.naver) return null;
  return `https://nid.naver.com/oauth2.0/authorize?${q({ response_type: 'code', client_id: cfg.naver.clientId, redirect_uri: redirectUri, state })}`;
}

export interface FormPost { url: string; body: string; headers: Record<string, string> }
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' };

/** code → 토큰 */
export function tokenRequest(p: KrProvider, cfg: KrConfig, code: string, state: string, redirectUri: string): FormPost | null {
  if (p === 'kakao') {
    if (!cfg.kakao) return null;
    const body: Record<string, string> = { grant_type: 'authorization_code', client_id: cfg.kakao.restKey, redirect_uri: redirectUri, code };
    if (cfg.kakao.clientSecret) body.client_secret = cfg.kakao.clientSecret;
    return { url: 'https://kauth.kakao.com/oauth/token', body: q(body), headers: FORM };
  }
  if (!cfg.naver) return null;
  return {
    url: 'https://nid.naver.com/oauth2.0/token',
    body: q({ grant_type: 'authorization_code', client_id: cfg.naver.clientId, client_secret: cfg.naver.clientSecret, code, state }),
    headers: FORM,
  };
}

export const profileUrl = (p: KrProvider): string =>
  (p === 'kakao' ? 'https://kapi.kakao.com/v2/user/me' : 'https://openapi.naver.com/v1/nid/me');

/**
 * 네이버 연결 끊기 — 본인 접근 토큰으로만 된다. 네이버 문서가 예전 방식(token 주소에 grant_type=delete)을
 * 토큰 폐기(revoke) 주소로 바꿨다(developers.naver.com/docs/login/devguide, 12/25 확인). 성공하면 본문 없이 200.
 */
export function naverUnlinkRequest(cfg: KrConfig, accessToken: string): FormPost | null {
  if (!cfg.naver) return null;
  return {
    url: 'https://nid.naver.com/oauth2.0/revoke',
    body: q({ client_id: cfg.naver.clientId, client_secret: cfg.naver.clientSecret, token: accessToken, token_type_hint: 'access_token' }),
    headers: FORM,
  };
}

/** 카카오 연결 끊기 — 서버의 Admin 키와 회원번호로(사용자 토큰 없이) */
export function kakaoUnlinkRequest(cfg: KrConfig, kakaoId: string): FormPost | null {
  if (!cfg.kakao?.adminKey || !/^[0-9]{1,20}$/.test(kakaoId)) return null;
  return {
    url: 'https://kapi.kakao.com/v1/user/unlink',
    body: q({ target_id_type: 'user_id', target_id: kakaoId }),
    headers: { ...FORM, Authorization: `KakaoAK ${cfg.kakao.adminKey}` },
  };
}

export interface KrProfile {
  /** 그 회사의 회원번호 — 우리 쪽 열쇠 */
  id: string;
  /** 그 회사가 '본인 것으로 확인했다'고 한 이메일만. 아니면 null(대기자 확인은 휴대폰 번호로) */
  email: string | null;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const cleanEmail = (v: unknown): string | null => {
  const e = str(v).toLowerCase();
  return e.length <= 200 && EMAIL.test(e) ? e : null;
};

/**
 * 프로필 응답 → 회원번호 · 확인된 이메일. 모양이 다르면 null(로그인 실패로 끝낸다).
 *  · 카카오: is_email_valid 와 is_email_verified 가 둘 다 true 일 때만 이메일을 믿는다.
 *  · 네이버: NAVER_EMAIL_TRUSTED 를 따른다(아래).
 */
export function parseProfile(p: KrProvider, json: unknown): KrProfile | null {
  if (p === 'kakao') {
    const d = (json ?? {}) as { id?: unknown; kakao_account?: { email?: unknown; is_email_valid?: unknown; is_email_verified?: unknown } };
    const id = typeof d.id === 'number' && Number.isSafeInteger(d.id) && d.id > 0 ? String(d.id) : /^[0-9]{1,20}$/.test(str(d.id)) ? str(d.id) : '';
    if (!id) return null;
    const a = d.kakao_account;
    const ok = a?.is_email_valid === true && a?.is_email_verified === true;
    return { id, email: ok ? cleanEmail(a?.email) : null };
  }
  const d = (json ?? {}) as { resultcode?: unknown; response?: { id?: unknown; email?: unknown } };
  if (str(d.resultcode) !== '00') return null;
  const id = str(d.response?.id);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  return { id, email: NAVER_EMAIL_TRUSTED ? cleanEmail(d.response?.email) : null };
}

/**
 * 네이버가 주는 이메일을 '본인 것으로 확인된 이메일'로 볼지.
 * 네이버 프로필의 이메일은 회원이 고쳐 적을 수 있는 연락처 이메일이고, 카카오처럼 '인증됨' 표시가 응답에 없다.
 * 믿으면 남의 이메일을 적어 둔 네이버 계정이 그 이메일의 우리 계정으로 들어올 수 있다 → 믿지 않는다.
 * 그래서 네이버로 온 사람은 이메일 없는 계정이 되고, 대기자 확인은 휴대폰 번호로 한다.
 */
export const NAVER_EMAIL_TRUSTED = false;

/** Firebase 계정 id — 새로 만드는 계정만 이 모양이다(이미 있던 이메일 계정에 이어 붙으면 그 계정의 id 그대로) */
export const krUid = (p: KrProvider, id: string): string => `${p}:${id}`;
/** 연결 기록 문서 id (socialLinks) */
export const linkId = (p: KrProvider, id: string): string => `${p}_${id}`;

export type KrDecision =
  /** 전에 이 카카오 · 네이버 계정으로 들어온 적이 있다 */
  | { kind: 'known'; uid: string }
  /** 같은 이메일의 기존 계정(이메일 인증됨)에 이어 붙인다 */
  | { kind: 'join'; uid: string }
  /** 새 계정 */
  | { kind: 'create'; uid: string; email: string | null }
  /** 같은 이메일의 계정이 있는데 그 계정의 이메일이 인증 전이다 — 이어 붙이지 않는다 */
  | { kind: 'taken' };

/**
 * 어느 계정으로 들일지.
 *  1) 연결 기록이 있고 그 계정이 살아 있으면 그 계정.
 *  2) 확인된 이메일이 있고 같은 이메일의 계정이 있으면:
 *     그 계정의 이메일이 인증됐을 때만 이어 붙인다. 인증 전 계정은 남이 그 이메일로 먼저 만들어 둔 것일 수 있어서
 *     (비밀번호를 아는 남과 계정을 같이 쓰게 된다) 이어 붙이지 않고 이메일로 로그인하라고 안내한다.
 *  3) 그 밖에는 새 계정. 확인된 이메일이 있으면 계정에 적는다(대기자 명단이 가입 이메일로 저절로 확인된다).
 */
export function decideAccount(p: KrProvider, profile: KrProfile, known: { linkUid: string | null; emailUser: { uid: string; emailVerified: boolean } | null }): KrDecision {
  if (known.linkUid) return { kind: 'known', uid: known.linkUid };
  if (profile.email && known.emailUser) {
    return known.emailUser.emailVerified ? { kind: 'join', uid: known.emailUser.uid } : { kind: 'taken' };
  }
  return { kind: 'create', uid: krUid(p, profile.id), email: profile.email };
}

/** 앱 · 웹에 알려 주는 실패 까닭 — 화면이 문장으로 바꾼다(src/services/socialKr.ts krMessage) */
export type KrError = 'cancel' | 'taken' | 'off' | 'failed';

/** 로그인 뒤 돌려보낼 주소. 웹은 정해 둔 주소로만 보낸다(아무 주소로나 보내면 표를 빼돌리는 데 쓰인다) */
export function returnUrl(r: KrReturn, webOrigin: string, params: { t?: string; e?: KrError; u?: '1' }): string {
  const base = r === 'web' ? `${webOrigin}/auth/login` : 'militarytracker://social';
  const p = new URLSearchParams();
  if (params.t) p.set('sk', params.t);
  if (params.e) p.set('ske', params.e);
  if (params.u) p.set('sku', params.u);
  return `${base}?${p.toString()}`;
}

/** u = 연결 끊기(unlink)를 시작한 우리 계정 — 남이 만든 연결 끊기 주소로 다른 사람의 연결을 끊지 못하게 */
export interface StateDoc { kind: 'state'; p: KrProvider; m: KrMode; r: KrReturn; c: string; exp: number; u?: string }
export interface TicketDoc { kind: 'ticket'; p: KrProvider; uid: string; c: string; exp: number; fresh: boolean }

/** 돌아온 state 가 우리가 만든 것이고, 그 회사 것이고, 아직 살아 있는가 */
export function stateOk(doc: unknown, p: KrProvider, now: number): doc is StateDoc {
  const d = doc as Partial<StateDoc> | null | undefined;
  return !!d && d.kind === 'state' && d.p === p && isKrMode(d.m) && isKrReturn(d.r) && isHex64(d.c) && typeof d.exp === 'number' && d.exp > now
    && (d.m !== 'unlink' || (typeof d.u === 'string' && d.u.length > 0));
}
export function ticketOk(doc: unknown, now: number): doc is TicketDoc {
  const d = doc as Partial<TicketDoc> | null | undefined;
  return !!d && d.kind === 'ticket' && isKrProvider(d.p) && typeof d.uid === 'string' && d.uid.length > 0 && isHex64(d.c)
    && typeof d.exp === 'number' && d.exp > now;
}
