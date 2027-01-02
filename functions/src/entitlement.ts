/**
 * 구독 권한 — 서버 판정.
 *
 * 앱의 잠금 UI 는 우회할 수 있으므로 유료 기능의 실제 차단은 여기서 한다.
 * users/{uid}.sub 는 Cloud Functions(Admin SDK)만 쓴다 — 이 파일의 writeSub 와
 * subscription.ts 의 프로모 트랜잭션. 보안 규칙이 클라이언트의 수정·삭제를 모두 막는다.
 *
 * 판정 규칙(isProSub · isMaxSub · normalizeSub)과 구독 형은 subPure.ts 에 있고 여기서 그대로 다시 내보낸다.
 * Feature 키 사본: src/config/entitlements.ts
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { isMaxSub, isProSub, normalizeSub, storeCheckDue, type Subscription } from './subPure';

export * from './subPure';

if (!getApps().length) initializeApp();
export const db = getFirestore();

export type Feature = 'ai_plan' | 'ai_coach' | 'ai_diet' | 'routine_reco' | 'body_project' | 'photo_meal' | 'nutrition' | 'health_sync';

export const FEATURE_LABEL: Record<Feature, string> = {
  ai_plan: 'AI 개인화 플랜',
  ai_coach: 'AI 코치',
  ai_diet: 'AI 식단',
  routine_reco: '루틴 추천',
  body_project: '내 변화 프로젝트',
  photo_meal: '사진으로 기록',
  nutrition: '비타민 · 무기질', // 앱 안 계산이라 서버가 막을 것은 없다 — 열쇠만 앱과 맞춘다(12/25)
  health_sync: '워치 · 건강 앱 연동', // 기기 안에서만 도는 기능이라 서버가 막을 것은 없다 — 열쇠만 앱과 맞춘다(12/25)
};

/**
 * 요금제(12/15 클라 결정): 무료 · 프리미엄 ₩9,900(`mt_pro_monthly` — 예전 '프로' 그대로) · 맥스 ₩19,900(`mt_max_monthly`).
 * tier 는 예전처럼 'pro'(= 유료) 하나로 두고, 맥스는 sub.plan === 'max' 로 얹는다 — 옛 앱은 plan 을 몰라도 유료 기능이 그대로 돈다.
 * 2027-01-03 대표: 맥스를 없애고 PREMIUM 하나로 — 맥스에만 있던 것(사진 기록 · 코치 하루 30회)을 모두 PREMIUM 에 넣었다. 쓰던 맥스 구독은 그대로 읽는다.
 * 맥스 전용 기능 사본: src/config/entitlements.ts MAX_FEATURES.
 */
export const MAX_FEATURES: readonly Feature[] = [];
export interface Account {
  sub: Subscription;
  isAdmin: boolean;
  pro: boolean;
  /** 맥스(관리자 포함) — 코치 하루 30회 · 사진으로 기록 */
  max: boolean;
}

/** 커스텀 클레임 admin — 보안 규칙(isAdmin)과 같은 기준으로 본다 */
export const hasAdminClaim = (req: CallableRequest): boolean => req.auth?.token?.admin === true;

export function requireAuth(req: CallableRequest): string {
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  return req.auth.uid;
}

/**
 * 계정 상태. 관리자 판정은 보안 규칙과 동일하게
 * "커스텀 클레임 admin==true 또는 users/{uid}.role=='admin'" 이다.
 */
export async function loadAccount(uid: string, adminClaim = false): Promise<Account> {
  const snap = await db.collection('users').doc(uid).get();
  const data = snap.exists ? snap.data() : undefined;
  const sub = normalizeSub(data?.sub);
  const isAdmin = adminClaim || data?.role === 'admin';
  return { sub, isAdmin, pro: isAdmin || isProSub(sub), max: isAdmin || isMaxSub(sub) };
}

/** '코치' → '코치는', '플랜' → '플랜은' — 받침 유무로 조사를 고른다 (앱 subscribe.tsx 의 eun 과 같은 규칙) */
function eun(word: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return `${word}은(는)`;
  return (ch - 0xac00) % 28 === 0 ? `${word}는` : `${word}은`;
}

/**
 * 스토어 구독은 적어 둔 만료일만 보지 않고, 막기 전에 · 하루 두 번쯤 RevenueCat 에 다시 묻는다(12/25) —
 * 자동 갱신된 사람이 앱이 아직 안 물어봤다고 잠기지 않게. 묻지 못하면 적어 둔 값대로.
 */
async function freshAccount(uid: string, acc: Account): Promise<Account> {
  if (acc.isAdmin || !storeCheckDue(acc.sub)) return acc;
  try {
    // revenuecat.ts 가 이 파일을 가져다 쓰므로 필요할 때 불러온다
    const { syncStore } = await import('./revenuecat');
    // 지금 열려 있는 사람은 확인이 늦어도 오래 세워 두지 않는다
    const { sub } = await syncStore(uid, acc.pro ? 3_000 : undefined);
    return { ...acc, sub, pro: isProSub(sub), max: isMaxSub(sub) };
  } catch (e) {
    logger.warn('store recheck failed', { uid, e: String(e) });
    return acc;
  }
}

/**
 * 유료 기능 진입 관문. 권한이 없으면 permission-denied 로 끊는다.
 * 앱은 이 코드를 보고 구독 화면을 연다.
 */
export async function requirePro(req: CallableRequest, feature: Feature): Promise<Account & { uid: string }> {
  const uid = requireAuth(req);
  const acc = await freshAccount(uid, await loadAccount(uid, hasAdminClaim(req)));
  const needMax = MAX_FEATURES.includes(feature);
  if (needMax ? acc.max : acc.pro) return { ...acc, uid };
  throw new HttpsError(
    'permission-denied',
    needMax ? `${eun(FEATURE_LABEL[feature])} MAX 요금제 기능입니다.` : `${eun(FEATURE_LABEL[feature])} 구독 기능입니다.`,
    { reason: 'subscription_required', feature, plan: needMax ? 'max' : 'premium' }
  );
}

/**
 * sub 를 통째로 바꿔 쓰는 옵션 — 새 값에 없는 칸은 지워진다({ merge: true } 는 sub 안의 칸까지 합친다).
 * 그래서 쓰는 쪽은 지킬 칸(waitlist* · maxUntil)을 next 에 모두 담아야 한다.
 */
export const REPLACE_SUB = { mergeFields: ['sub'] };

/** users/{uid}.sub 를 통째로 교체하고 저장된 값을 돌려준다 */
export async function writeSub(uid: string, next: Omit<Subscription, 'updatedAt'>): Promise<Subscription> {
  const sub: Subscription = { ...next, updatedAt: new Date().toISOString() };
  await db.collection('users').doc(uid).set({ sub }, REPLACE_SUB);
  return sub;
}

/** 감사 로그 — 누가 언제 무슨 근거로 PRO 가 됐는지 남긴다 */
export async function logGrant(uid: string, kind: string, detail: Record<string, unknown>): Promise<void> {
  await db.collection('subEvents').add({
    uid, kind, detail, at: FieldValue.serverTimestamp(),
  });
}

export const addDays = (days: number, from = Date.now()): string =>
  new Date(from + days * 86_400_000).toISOString();
