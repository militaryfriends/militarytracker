import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  User as FirebaseUser,
} from 'firebase/auth';
import { deleteField, doc, setDoc, getDoc, updateDoc, writeBatch, runTransaction } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from './firebase';
import { User, UserProfile, Plan, UserStats } from '../types';
import { normalizePlan } from '../utils/planner';
import { isServerConfirmed } from '../utils/serverTruth';
import { normalizeSub } from '../utils/subscription';
import { krOfUid } from '../utils/socialKrUrl';
import { fullProfile, hasDetail, noteSaving, serverProfile } from '../data/equipment';
import { withTimeout, SaveTimeout } from './workoutService';

const nowIso = () => new Date().toISOString();

/** 이 Firebase 사용자가 어떤 방법으로 들어왔는지 — 구글 · 애플 로그인(1.1.3)이면 그 이름 */
export function providerOf(fu: FirebaseUser): User['authProvider'] {
  const ids = fu.providerData.map((p) => p.providerId);
  if (ids.includes('apple.com')) return 'apple';
  if (ids.includes('google.com')) return 'google';
  // 카카오 · 네이버로 새로 가입한 계정은 id 가 '회사:회원번호'다(서버가 만든다)
  return krOfUid(fu.uid) ?? 'email';
}

function baseUserDoc(partial: Partial<User>): Omit<User, 'uid'> {
  return {
    email: partial.email ?? null,
    // 규칙(validUserWrite)이 40자까지 — 구글 이름이 길어도 가입이 막히지 않게
    displayName: partial.displayName ? partial.displayName.slice(0, 40) : null,
    photoURL: partial.photoURL ?? null,
    authProvider: partial.authProvider ?? 'email',
    role: 'user',
    onboardingDone: false,
    profile: null,
    createdAt: nowIso(),
    lastLoginAt: nowIso(),
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  // 문서를 먼저 만든다 — 세션(session.ts)이 이 문서를 구독하기 시작하므로
  // updateProfile(네트워크) 뒤로 미루면 "문서 없음" 창이 넓어진다.
  const userData = baseUserDoc({ email, displayName, authProvider: 'email' });
  // 12/21 연결이 끊기면 setDoc 이 재접속까지 기다려 가입 버튼이 안 멈췄다 — 8초만 기다리고,
  // 넘기면 문서는 SDK 큐 · 세션(ensureUserDoc)이 마저 만들게 두고 가입을 진행한다.
  try {
    await withTimeout(setDoc(doc(db, 'users', credential.user.uid), userData));
  } catch (e) {
    if (!(e instanceof SaveTimeout)) throw e;
  }
  await updateProfile(credential.user, { displayName }).catch(() => {});
  // 무료 체험은 이메일 인증을 요구한다(서버). 발송 실패는 가입을 막지 않는다.
  sendEmailVerification(credential.user).catch(() => {});
  return { uid: credential.user.uid, ...userData };
}

/**
 * users/{uid} 문서가 없으면 만든다(멱등). 회원가입 직후 구독이 setDoc 보다 먼저 "없음"을 보거나,
 * 삭제 도중 실패한 계정이 남았을 때 세션(session.ts)이 부른다.
 * 트랜잭션 — 가입 화면의 setDoc 과 겹쳐도 있는 문서를 덮어쓰지 않는다. 문서는 구독으로 들어온다.
 */
export async function ensureUserDoc(fu: FirebaseUser): Promise<void> {
  const ref = doc(db, 'users', fu.uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) return;
    tx.set(
      ref,
      baseUserDoc({
        email: fu.email,
        displayName: fu.displayName,
        photoURL: fu.photoURL,
        authProvider: providerOf(fu),
      })
    );
  });
}

/**
 * 마지막 접속 시각. 세션이 12시간에 한 번만 부른다 — users 문서를 쓰면 구독에 읽기 1건이 다시 붙는다.
 * updateDoc: 문서가 없을 때 lastLoginAt 만 있는 조각 문서를 만들지 않는다(규칙도 거절한다).
 */
export async function touchLastLogin(uid: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { lastLoginAt: nowIso() });
}

/** 인증 메일 재발송 */
export async function resendVerification(): Promise<void> {
  const u = auth.currentUser;
  if (!u) throw new Error('not signed in');
  await sendEmailVerification(u);
}

/** 인증 완료 여부를 토큰에 반영한다(email_verified 클레임은 새 토큰에만 실린다) */
export async function refreshIdToken(): Promise<boolean> {
  const u = auth.currentUser;
  if (!u) return false;
  await u.reload().catch(() => {});
  await u.getIdToken(true).catch(() => {});
  return u.emailVerified;
}

/**
 * 로그인만 한다. 사용자 문서는 세션(session.ts)이 구독으로 받고, 없으면 만들고, lastLoginAt 도 거기서 쓴다.
 * (예전엔 여기서 getDoc + setDoc 을 하고 _layout 이 또 getDoc 을 해서 로그인마다 같은 문서를 두 번 읽었다)
 */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password);
}

/** 비밀번호 재설정 메일 발송. 존재하지 않는 계정도 동일하게 처리(계정 존재 여부 노출 방지) */
export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

/** 로그아웃 — 화면에서는 session.ts 의 logoutUser 를 쓴다(구독을 먼저 끊는다) */
export async function logout(): Promise<void> {
  await signOut(auth);
}

/** 개인 기록 요약(users.stats) — 최근 N건 로그 밖의 PR 도 잃지 않도록 클라이언트가 저장 시 갱신한다 */
function normalizeStats(raw: unknown): UserStats {
  const d = (raw ?? {}) as Partial<UserStats>;
  const pr: UserStats['pr'] = {};
  if (d.pr && typeof d.pr === 'object') {
    for (const [id, v] of Object.entries(d.pr as Record<string, unknown>)) {
      const x = v as { w?: unknown; r?: unknown; date?: unknown };
      const w = Number(x?.w), r = Number(x?.r);
      if (Number.isFinite(w) && Number.isFinite(r) && w >= 0 && r > 0) {
        pr[id] = { w, r, date: typeof x.date === 'string' ? x.date : '' };
      }
    }
  }
  return {
    pr,
    totalLogs: Math.max(0, Number(d.totalLogs) || 0),
    totalVolume: Math.max(0, Number(d.totalVolume) || 0),
  };
}

/** 서버 문서 → User. 빠진 칸·깨진 값이 있어도 앱이 죽지 않게 채운다 */
export function normalizeUser(uid: string, data: Record<string, unknown> | undefined): User {
  const d = (data ?? {}) as Partial<User>;
  return {
    uid,
    email: d.email ?? null,
    displayName: d.displayName ?? null,
    photoURL: d.photoURL ?? null,
    authProvider: d.authProvider === 'google' || d.authProvider === 'apple' || d.authProvider === 'kakao' || d.authProvider === 'naver' ? d.authProvider : 'email',
    role: d.role === 'admin' ? 'admin' : 'user',
    onboardingDone: d.onboardingDone ?? false,
    profile: d.profile ?? null,
    // 구독은 서버(Cloud Functions)만 쓴다 — 여기서는 읽기만 한다
    sub: normalizeSub(d.sub),
    stats: normalizeStats(d.stats),
    createdAt: d.createdAt ?? nowIso(),
    lastLoginAt: d.lastLoginAt ?? nowIso(),
  };
}

/**
 * 계정 + 하위 데이터 전체 삭제 — 서버(accountDelete 콜러블, Admin SDK)가 지운다.
 * 클라이언트가 users 문서를 지울 수 있으면 구독·사용량을 초기화하는 우회로가 되므로
 * 보안 규칙에서 막았고, Admin SDK 는 "최근 로그인" 제약도 없다.
 * 서버가 auth 사용자를 지우면 onAuthStateChanged(null) 이 온다. 여기서는 signOut 만 보장한다.
 * 화면에서는 session.ts 의 deleteUserAccount 를 쓴다 — 구독을 먼저 끊지 않으면 지워진 문서를 "없음"으로 보고
 * 다시 만든다.
 */
export async function deleteAccount(): Promise<void> {
  if (!auth.currentUser) return;
  const call = httpsCallable(functions, 'accountDelete', { timeout: 120_000 });
  await call({});
  await signOut(auth).catch(() => {});
}

/** 합쳐 저장(merge)이라 지운 값은 지운다고 적어야 한다 — 습관 만들기로 바꾼 사람의 감량 방식 · 앱 계산으로 되돌린 하루 칼로리 */
const dropped = (p: UserProfile): Record<string, unknown> => ({
  ...(p.goal === 'habit' && !p.strategy ? { strategy: deleteField() } : {}),
  ...(p.ownKcal ? {} : { ownKcal: deleteField() }),
});

/**
 * 프로필을 올린다. 저장 규칙이 아직 예전 것이라 기구 낱개 이름 · 스쿼트랙 없음을 거절하면 예전 이름만으로 한 번 더 올린다(1/2) —
 * 규칙보다 앱이 먼저 나가도 작은 헬스장 회원의 가입 · 저장이 막히지 않는다.
 * 쓰자마자 서버 구독이 낱개 빠진 값을 돌려줄 수 있어, 올리는 값을 먼저 알려 둔다(equipment.keepPieces).
 */
async function putProfileDoc(profile: UserProfile, write: (p: UserProfile) => Promise<unknown>): Promise<void> {
  noteSaving(profile);
  try {
    await withTimeout(write(fullProfile(profile)));
  } catch (e) {
    // '부대 급식'(1/2)도 예전 규칙은 모르는 값이다 — 가장 가까운 '집밥'으로 올린다
    const mess = profile.food === 'mess';
    if ((!hasDetail(profile) && !mess) || (e as { code?: string })?.code !== 'permission-denied') throw e;
    await withTimeout(write(serverProfile(mess ? { ...profile, food: 'family' } : profile)));
  }
}

/** 프로필·플랜을 한 번에 기록 — 중간에 끊겨 '온보딩 완료인데 플랜 없음' 상태가 되지 않도록 */
export async function saveOnboarding(
  uid: string,
  profile: UserProfile,
  plan: Plan
): Promise<void> {
  // 12/21 오프라인이면 커밋이 재접속까지 안 끝나 화면 스피너가 영원히 돌았다 — 8초 상한(SaveTimeout, putProfileDoc)
  await putProfileDoc(profile, (p) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), { profile: { ...p, ...dropped(profile) }, onboardingDone: true }, { merge: true });
    batch.set(doc(db, 'plans', uid), { ...plan, updatedAt: nowIso() });
    return batch.commit();
  });
}

export async function savePlan(uid: string, plan: Plan): Promise<void> {
  await withTimeout(setDoc(doc(db, 'plans', uid), { ...plan, updatedAt: nowIso() }, { merge: false }));
}

/** 개인 기록 요약 저장 — 운동 로그 저장 직후 호출. 실패해도 로그 자체는 이미 저장돼 있다. */
export async function saveStats(uid: string, stats: UserStats): Promise<void> {
  // 12/21 상한 — 운동 '완료'가 stats 쓰기를 기다리다 멈추지 않게(sync.ts bumpStats)
  await withTimeout(setDoc(doc(db, 'users', uid), { stats }, { merge: true }));
}

export async function saveProfile(uid: string, profile: UserProfile): Promise<void> {
  await putProfileDoc(profile, (p) => setDoc(doc(db, 'users', uid), { profile: { ...p, ...dropped(profile) } }, { merge: true }));
}

/** 서버에서 읽은 플랜 — confirmed 가 false 면 기기 캐시(오프라인) 답이거나 내 대기 쓰기가 얹힌 답이다 */
export interface FetchedPlan {
  plan: Plan | null;
  confirmed: boolean;
}

/**
 * 플랜 읽기. getDoc 은 오프라인이면 캐시로 바로 답한다(앱이 느려지지 않는다) — 대신 그 답에는 아직 안 올라간 내 쓰기가
 * 얹혀 있을 수 있어, '서버에 올라갔다'는 판단(planDirtyAt 지우기)엔 confirmed 를 같이 본다(12/21 통합 검수 2 S1-1, sync.ts).
 */
export async function fetchPlan(uid: string): Promise<FetchedPlan> {
  const snap = await getDoc(doc(db, 'plans', uid));
  const confirmed = isServerConfirmed(snap.metadata);
  if (!snap.exists()) return { plan: null, confirmed };
  return { plan: normalizePlan(snap.data() as Plan), confirmed };
}

export function onAuthChange(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}
