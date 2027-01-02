/**
 * 로그인 세션 — 사용자 문서 실시간 구독 + 기록 증분 동기화 (smiscamp AuthContext 와 같은 방식).
 *
 * 앱을 켜면
 *   1) 기기에 남은 사용자 문서(appStore.cachedUser)로 바로 화면을 연다 — 서버를 기다리지 않는다.
 *   2) users/{uid} 를 onSnapshot 으로 구독한다. 처음 1건, 그 뒤로는 바뀔 때만 읽는다.
 *      구독(sub)·프로필이 서버(Cloud Functions)나 다른 기기에서 바뀌어도 바로 반영된다.
 *   3) 플랜 1건 + 기록·체중은 기기에 있는 것보다 새 것만 받는다(새 것이 없으면 쿼리당 1건).
 *      사흘에 한 번은 통째로 받아, 다른 기기에서 늦게 올라온 옛 날짜 기록을 맞춘다.
 *   4) 구독 판정은 문서 값으로 한다(isProSub 가 만료 시각을 본다). 기간이 지났거나 몇 시간 동안 안 물은 스토어 구독일 때만
 *      subStatus 콜러블을 불러 서버가 스토어에 확인하고 정리하게 한다(recheckSub — 앱으로 돌아올 때도).
 *
 * 예전: 켤 때마다 사용자 문서 + 플랜 + 기록 60 + 체중 30 ≈ 92건 읽기 + subStatus 호출을 다 받을 때까지 스플래시.
 * 지금: 평소 4건 안팎, 스플래시는 기기 캐시로 바로 걷힌다.
 *
 * 로그아웃 · 계정 삭제는 logoutUser · deleteUserAccount 로 — 구독을 먼저 끊어야 권한 오류가 안 나고,
 * 서버가 지운 문서를 "없음"으로 보고 다시 만들지 않는다.
 */
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { router } from 'expo-router';
import { auth, db } from './firebase';
import {
  normalizeUser, ensureUserDoc, providerOf, touchLastLogin, fetchPlan, logout, deleteAccount,
} from './authService';
import { getWorkoutLogs, getWorkoutLogsSince, getWeights, getWeightsSince } from './workoutService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkAfterManage, refreshSub, syncIfWaiting } from './billingService';
import { logOutStore } from './storeIap';
import { flushPendingLogs, mergePendingIntoLogs, reconcileServerPlan, retunePlan } from './sync';
import { syncMealsToday } from './mealService';
import { flushPendingMeals, localMeals } from './mealSync';
import { cancelAccountNotices } from './reminders';
import { clearSocialConsent } from './socialConsent';
import { clearLoginWays, saveLoginWays } from './socialWays';
import { syncHealthWeights } from './health';
import { fetchActiveProject, fetchCheckins, fetchLatestAnalysis, saveAnalysis, uploadLocalWeights } from './bodyService';
import { useAuthStore } from '../stores/authStore';
import { forgetDraft } from '../stores/onboardDraft';
import { useAppStore, waitForHydration } from '../stores/appStore';
import { isProSub, recheckEvery } from '../utils/subscription';
import { OFFER_LABEL, SIGNUP_ASK_UNTIL, byInviteCode, waitlistOffer } from '../utils/waitlistOffer';
import { isOfferUsed } from './offerUsed';
import { waitBlockOf } from '../stores/waitBlock';
import { showAlert } from '../utils/alert';
import { LOGS_KEEP, latestServerCreatedAt, mergeByCreatedAt, replaceWithFresh, userSignature } from '../utils/merge';
import { pullBody } from '../utils/bodySync';
import { isRecentAccount, onboardFirst, onboardedKey } from '../utils/newAccount';
import { askAccount, companiesOf, loginWays, passwordGone } from '../utils/socialLogin';
import { forgetFeedbackPush, syncFeedbackPush } from './feedbackPush';
import { armMessFeed } from './messFeed';
import { clearHomeWidget } from './homeWidget';
import { forgetMyFoods } from './myFoods';
import { saveMessUnit } from './mess';
import { forgetYear } from './year';
import type { User } from '../types';
import { keepPieces } from '../data/equipment';
import { t } from '../i18n';

/** 기기에 들고 있는 개수 — appStore partialize 와 같다 */
export { LOGS_KEEP };
const WEIGHTS_KEEP = 30;
/** 이 간격마다 기록·체중을 통째로 다시 받는다 */
const FULL_SYNC_EVERY_MS = 3 * 24 * 60 * 60 * 1000;
/** 포그라운드로 돌아왔을 때 이보다 오래됐으면 새 기록을 확인한다 */
const RESUME_REFRESH_MS = 30 * 60 * 1000;
/** lastLoginAt 쓰기 간격 — 쓸 때마다 구독에 읽기 1건이 붙는다 */
const LAST_LOGIN_EVERY_MS = 12 * 60 * 60 * 1000;
/** 기기 캐시도 없고 서버도 답이 없을 때(오프라인 첫 실행) 이만큼 기다린 뒤 최소 정보로 연다 */
const FIRST_SNAPSHOT_TIMEOUT_MS = 8_000;
/** 서버가 "문서 없음"이라 해도 가입 화면의 setDoc 이 곧 도착할 수 있다 — 그만큼 기다렸다가 만든다 */
const ENSURE_DELAY_MS = 1_500;
/** 다른 기기에서 탈퇴하면 서버가 문서를 먼저, 계정을 마지막에 지운다 — 그만큼 기다렸다가 계정이 있는지 본다 */
const GONE_CHECK_MS = 5_000;
/** 기기에 플랜이 없는데 서버 플랜 읽기가 실패하면 이 간격으로 다시 읽는다(12/21) */
const PLAN_RETRY_MS = [5_000, 15_000, 30_000, 60_000];

interface Live {
  gen: number;
  uid: string;
  fu: FirebaseUser;
  unsub: Unsubscribe | null;
  /** 구독이 오류로 끝났다 — 포그라운드 복귀 때 다시 붙인다 */
  dead: boolean;
  /** 이번 세션에서 문서를 한 번이라도 봤다 — 그 뒤에 사라지면(다른 기기에서 탈퇴) 다시 만들지 않는다 */
  seenDoc: boolean;
  /** 첫 확정 문서를 받고 할 일(lastLoginAt · 구독 정리)을 했다 */
  greeted: boolean;
  /** 서버가 '사용자 문서 없음'을 확인했다 = 온보딩 전 계정(12/21) */
  serverMissing: boolean;
  /** 이 기기에서 이 계정이 온보딩을 끝낸 것을 본 적이 있다(12/21 5차 · 통14, utils/newAccount.ts) — 방금 가입한 계정을 서버 답 없이 열 때만 쓴다 */
  onboardedHere: boolean;
  fallback: ReturnType<typeof setTimeout> | null;
  ensureTimer: ReturnType<typeof setTimeout> | null;
}

/** 계정이 바뀌거나 로그아웃하면 올라간다 — 늦게 도착한 옛 세션의 응답을 버리는 데 쓴다 */
let gen = 0;
let live: Live | null = null;
let lastRefreshAt = 0;
let refreshing: { gen: number; done: Promise<void> } | null = null;

const isCurrent = (g: number) => g === gen && live?.gen === g;

/** 이번에 서버가 준 내 문서를 받았나. 받기 전의 구독 상태는 기기에 남아 있던 옛것일 수 있다(구독 안내 창이 본다, 12/26) */
export const sawMyDoc = (uid: string): boolean => live?.uid === uid && live.seenDoc;

// ─── 시작 · 끝 ───────────────────────────────────────────────────────────

/** onAuthStateChanged(user) 에서 부른다 */
export async function startSession(fu: FirebaseUser): Promise<void> {
  const g = ++gen;
  stopListener();
  lastRefreshAt = 0;
  // 기기에 저장된 세션·대기열·캐시가 복원되기 전에 읽으면 빈 값을 보게 된다
  await waitForHydration();
  if (g !== gen) return;

  const app = useAppStore.getState();
  // 다른 계정의 기기 데이터는 버린다 (같은 계정이면 캐시가 그대로 남는다)
  app.setOwner(fu.uid);
  const cached = useAppStore.getState().cachedUser;
  const { setUser, setInitialized } = useAuthStore.getState();
  if (cached && cached.uid === fu.uid) {
    // 지난번 문서로 바로 연다 — 바뀐 게 있으면 구독이 곧 고친다
    setUser(cached);
    setInitialized(true);
  }
  // 아직 못 올린 운동 기록을 목록에 먼저 보인다
  mergePendingIntoLogs(fu.uid);

  // 방금 가입한 계정인데 기기에 사용자 문서가 없다(로그아웃했다 다시 들어옴) — 서버 답이 늦으면 온보딩부터 열린다.
  // 이 기기에서 온보딩을 끝낸 것을 본 적이 있는지 먼저 읽어 둔다(12/21 5차 · 통14). 그 밖의 계정은 읽지 않는다
  let onboardedHere = false;
  if (!(cached && cached.uid === fu.uid) && isRecentAccount(fu.metadata?.creationTime, Date.now())) {
    onboardedHere = (await AsyncStorage.getItem(onboardedKey(fu.uid)).catch(() => null)) === '1';
    if (g !== gen) return;
  }

  live = {
    gen: g, uid: fu.uid, fu, unsub: null, dead: false, seenDoc: false, greeted: false, serverMissing: false,
    onboardedHere, fallback: null, ensureTimer: null,
  };
  if (!useAuthStore.getState().isInitialized || useAuthStore.getState().user?.uid !== fu.uid) {
    live.fallback = setTimeout(() => openWithoutServer(g), FIRST_SNAPSHOT_TIMEOUT_MS);
  }
  listen(live);
  void refreshData(fu.uid, { force: true });
}

/** 구독을 끊고 진행 중인 응답을 버린다 (signedOut · 로그아웃 · 계정 삭제가 부른다) */
export function endSession(): void {
  gen++;
  useAuthStore.getState().setPlanChecked(false);
  useAuthStore.getState().setPlanError(false);
  clearPlanRetry();
  stopListener();
  live = null;
  lastRefreshAt = 0;
}

/** onAuthStateChanged(null) 에서 부른다 — 화면을 로그인으로 돌리고 기기 데이터를 지운다 */
export async function signedOut(): Promise<void> {
  endSession();
  const g = gen;
  // 기기에 저장된 상태가 복원되기 전에 지우면 복원이 다시 덮어쓴다
  await waitForHydration();
  if (g !== gen) return; // 그 사이 다시 로그인했다
  useAuthStore.getState().setUser(null);
  useAppStore.getState().resetAll();
  forgetDraft();
  void forgetMyFoods();
  void saveMessUnit(null); // 고른 부대도 다음 계정에 남기지 않는다
  clearHomeWidget(); // 홈 화면 위젯의 운동 · 식단도(12/31)
  // 로그아웃 · 계정 삭제 · 만료 모두 이 길로 온다 — 나간 계정의 예약 알림을 지운다(7차 새4)
  void cancelAccountNotices();
  void clearSocialConsent();
  useAuthStore.getState().setInitialized(true);
}

/** 포그라운드 복귀 — 대기 기록 재시도, 끊긴 구독 다시 붙이기, 오래됐으면 새 기록 확인 */
export function resumeSession(): void {
  const l = live;
  if (!l || auth.currentUser?.uid !== l.uid) return;
  if (l.dead) listen(l);
  // 12/21 문서 만들기가 실패했던 새 계정 — 돌아오면 다시 만든다(만든 문서는 구독으로 들어와 온보딩이 이어진다)
  if (l.serverMissing && !l.seenDoc) scheduleEnsure(l);
  // [끝내기]를 잊고 간 운동 — 켤 때만 걸렀더니, 앱이 며칠씩 안 꺼지는 폰에서는 어제 운동이 다음 날에도 화면을 덮고 있었다(12/25)
  useAppStore.getState().pruneSession();
  flushPendingLogs(l.uid).catch(() => {});
  flushPendingMeals(l.uid).catch(() => {});
  // 플랜을 아직 못 받았으면 기다리지 않고 바로 다시 읽는다
  void refreshData(l.uid, { force: !useAuthStore.getState().planChecked });
  void recheckSub(l.uid);
  recheckVerified(l.uid);
}

/**
 * 앱으로 돌아온 사람 — 다시 켜지 않아도 대기자 혜택이 확인되게, 20초에 한 번.
 *  · 켤 때 못 물은 사람(인터넷 끊김 · 서버가 붐빔)
 *  · '명단에 없음'이던 사람(12/29). 그 사이 명단이 들어왔거나 문의를 받고 관리자가 넣어 준 경우다. checkWaitlist 가 더 뜸하게 거른다
 */
const VERIFY_RECHECK_MS = 20_000;
let verifyCheckedAt = 0;
function recheckVerified(uid: string) {
  const fu = auth.currentUser;
  const u = useAuthStore.getState().user;
  // 이메일이 없는 계정(카카오 · 네이버로 가입, 이메일을 안 받음)은 기다릴 인증 메일이 없다 — 번호로 확인한다
  if (!fu || fu.uid !== uid || u?.uid !== uid || !fu.email) return;
  if (u.sub?.waitlist === 'eligible' || u.sub?.waitlist === 'claimed') return;
  if (Date.now() - verifyCheckedAt < VERIFY_RECHECK_MS) return;
  verifyCheckedAt = Date.now();
  void checkWaitlist(u, u.sub);
}

let subAsked = { uid: '', at: 0 };
/**
 * 구독을 다시 확인한다 — 첫 문서를 받은 뒤 · 앱으로 돌아올 때. 예전엔 켤 때 한 번만 봐서, 앱을 켜 둔 채
 * 결제일을 넘긴 사람은 껐다 켤 때까지 잠겼다(12/25).
 *  1) 스토어의 구독 관리 화면에 다녀왔으면 바로
 *  2) 스토어 구독이 생기기를 기다리는 계정 — 무료 자격자 · 결제 확인을 기다리는 사람(billingService syncIfWaiting)
 *  3) 기간이 지난 구독, 한동안 묻지 않은 스토어 구독(간격은 utils/subscription.ts recheckEvery)
 */
async function recheckSub(uid: string): Promise<void> {
  const subNow = () => {
    const u = useAuthStore.getState().user;
    return u?.uid === uid ? u.sub : undefined;
  };
  const put = (next: User['sub'] | null): boolean => {
    if (next && useAuthStore.getState().user?.uid === uid) useAuthStore.getState().patchUser({ sub: next });
    return !!next;
  };
  try {
    if (put(await checkAfterManage()) || put(await syncIfWaiting(subNow()))) return;
    const every = recheckEvery(subNow());
    if (every === null) return;
    const since = subAsked.uid === uid ? Math.abs(Date.now() - subAsked.at) : Infinity;
    if (since < every) return;
    subAsked = { uid, at: Date.now() };
    if (!put(await refreshSub())) subAsked.at = 0; // 묻지 못했다(인터넷 없음) — 다음에 돌아올 때 바로 다시
  } catch {
    // 확인 실패 — 다음에 돌아올 때 다시
  }
}

/** 로그아웃 — 구독을 먼저 끊는다(로그아웃 뒤 권한 오류가 구독으로 날아오지 않게). keepWays = 이 기기에서 어떻게 로그인했는지를 남긴다 */
export async function logoutUser(keepWays = true): Promise<void> {
  if (keepWays) rememberWays(useAuthStore.getState().user);
  // 관리자 폰의 '새 의견 알림' 주소 — 로그아웃한 뒤에는 지울 권한이 없어 먼저(12/31). 관리자가 아니면 아무 일도 없다
  await forgetFeedbackPush().catch(() => {});
  endSession();
  // 스토어 결제 계정도 떼어 둔다 — 다음 로그인 계정에 이 사람의 구매가 붙지 않게
  void logOutStore();
  try {
    await logout();
  } catch (e) {
    // 로그아웃 실패 — 세션을 다시 붙인다
    if (auth.currentUser) void startSession(auth.currentUser);
    throw e;
  }
  // 나간 계정의 예약 알림을 지운다(7차 새4) — signedOut 도 지우지만, 그쪽은 저장본 복원을 기다린 뒤라 여기서 먼저
  await cancelAccountNotices();
  await clearSocialConsent();
}

/** 계정 삭제 — 구독을 먼저 끊는다. 안 끊으면 서버가 지운 문서를 "없음"으로 보고 다시 만들 수 있다 */
export async function deleteUserAccount(): Promise<void> {
  // 지우는 계정 — 삭제가 끝나면 auth.currentUser 가 없어 미리 적어 둔다
  const uid = auth.currentUser?.uid ?? null;
  endSession();
  try {
    await deleteAccount();
  } catch (e) {
    if (auth.currentUser) void startSession(auth.currentUser);
    throw e;
  }
  // 삭제가 끝났을 때만 — 이 계정이 기억해 둔 휴식(기기에만 있다)도 지운다(12/21 검수 S3-3).
  // 로그아웃 · 계정 전환(resetAll · setOwner)에서는 남긴다 — 다시 들어오면 그대로여야 한다.
  if (uid) useAppStore.getState().forgetRestOf(uid);
  // 지운 계정의 예약 알림(결석 · 구독 마감 등)도 지운다(7차 새4)
  await cancelAccountNotices();
  await clearSocialConsent();
  await clearLoginWays();
  // '온보딩을 끝냈다'는 기기 표시도 같이 지운다(12/21 5차 · 통14)
  if (uid) forgetOnboarded(uid);
  if (uid) forgetYear(uid);
}

// ─── 사용자 문서 구독 ─────────────────────────────────────────────────────

function stopListener() {
  const l = live;
  if (!l) return;
  l.unsub?.();
  l.unsub = null;
  if (l.fallback) clearTimeout(l.fallback);
  if (l.ensureTimer) clearTimeout(l.ensureTimer);
  l.fallback = null;
  l.ensureTimer = null;
}

function listen(l: Live) {
  l.unsub?.();
  l.dead = false;
  const g = l.gen;
  l.unsub = onSnapshot(
    doc(db, 'users', l.uid),
    (snap) => {
      if (!isCurrent(g)) return;
      if (!snap.exists()) {
        // 기기 캐시의 "없음"은 믿지 않는다(오프라인). 서버가 확인한 것만.
        if (snap.metadata.fromCache) return;
        // 이번 세션에 있던 문서가 사라졌다 = 다른 기기에서 탈퇴 등. 다시 만들지 않는다.
        if (l.seenDoc) {
          console.warn('[session] 사용자 문서가 사라졌습니다');
          // 계정까지 없어졌으면 로그아웃시킨다 — 그대로 두면 로그인 표시가 끝날 때까지(최대 1시간) 적은 기록이 모두 버려졌다(12/28)
          l.ensureTimer ??= setTimeout(() => {
            l.ensureTimer = null;
            if (isCurrent(g)) void stillThere(l);
          }, GONE_CHECK_MS);
          return;
        }
        l.serverMissing = true;
        scheduleEnsure(l);
        return;
      }
      const data = snap.data();
      // 로컬 merge 쓰기만 얹힌 조각 문서(서버 문서를 받기 전) — 화면에 쓰지 않는다
      if (snap.metadata.hasPendingWrites && (data.role == null || data.createdAt == null)) return;
      l.seenDoc = true;
      if (l.ensureTimer) { clearTimeout(l.ensureTimer); l.ensureTimer = null; }
      if (l.fallback) { clearTimeout(l.fallback); l.fallback = null; }
      const u = normalizeUser(l.uid, data);
      applyUser(u);
      // '온보딩을 끝냈다'를 기기에 적어 둔다(12/21 5차 · 통14). 이 표시는 방금 가입한 계정을 열 때만 읽으므로,
      // 적는 것도 방금 가입한 계정일 때만(그 밖의 계정은 저장소를 건드리지 않는다).
      // 아직 서버에 안 올라간 내 쓰기(온보딩 완료 직후)도 적는다 — 기기 캐시(cachedUser)가 같은 문서를 믿는 것과 같고,
      // 서버가 확인해 줄 때는 내용이 같아 알림이 다시 오지 않는다. 쓰기가 거절되면 되돌아간 문서가 와서 지운다
      if (isRecentAccount(l.fu.metadata?.creationTime, Date.now())) rememberOnboarded(l.uid, u.onboardingDone === true);
      if (!l.greeted && !snap.metadata.hasPendingWrites) {
        l.greeted = true;
        // 관리자 폰이면 '새 의견 알림' 주소를 새로 적는다(12/31). 권한 창은 띄우지 않는다
        if (data.role === 'admin') {
          void syncFeedbackPush(l.uid).catch(() => {});
          armMessFeed(); // 부대 식단 새로 받기(1/2)
        }
        greet(u);
      }
    },
    (err) => {
      if (!isCurrent(g)) return;
      console.warn('[session] 사용자 문서 구독이 끊겼습니다', err.code);
      l.dead = true;
      l.unsub = null;
      // 처음 열기 전이었다면 기다리지 않는다
      openWithoutServer(g);
    }
  );
}

/** 마지막으로 기기에 적은 값 — 같은 값이면 다시 쓰지 않는다(문서 알림마다 저장소를 건드리지 않게) */
let onboardedMemo: { uid: string; done: boolean } | null = null;

/**
 * 이 기기에서 이 계정이 온보딩을 끝냈는지를 기기에 적어 둔다(12/21 5차 · 통14, utils/newAccount.ts).
 * appStore 가 아니라 계정별 열쇠로 따로 둔다 — 로그아웃(resetAll)해도 남아야 다시 로그인할 때 쓸 수 있다.
 * 온보딩 전인 문서가 오면 지운다(완료 쓰기가 서버에서 거절돼 되돌아간 경우 등). 저장 실패는 무시한다(표시가 없으면 예전 동작).
 */
function rememberOnboarded(uid: string, done: boolean) {
  if (onboardedMemo?.uid === uid && onboardedMemo.done === done) return;
  onboardedMemo = { uid, done };
  (done ? AsyncStorage.setItem(onboardedKey(uid), '1') : AsyncStorage.removeItem(onboardedKey(uid))).catch(() => {});
}

function forgetOnboarded(uid: string) {
  if (onboardedMemo?.uid === uid) onboardedMemo = null;
  AsyncStorage.removeItem(onboardedKey(uid)).catch(() => {});
}

/** 화면에 보이는 값과 다를 때만 바꾼다 (lastLoginAt 만 바뀐 알림은 다시 그리지 않는다) */
function applyUser(u: User) {
  const authState = useAuthStore.getState();
  const app = useAppStore.getState();
  const sig = userSignature(u);
  const shown = authState.user;
  if (!shown || shown.uid !== u.uid || userSignature(shown) !== sig) {
    authState.setUser(u);
  }
  const cached = app.cachedUser;
  if (!cached || cached.uid !== u.uid || userSignature(cached) !== sig) {
    app.setCachedUser(u);
  }
  // 온보딩에서 저장한 신체 정보 — 식단·코치·플랜 재생성이 모두 여기에 의존
  // 서버 프로필에는 기구 낱개 이름이 없다 — 같은 헬스장 설정이면 이 기기에서 고른 낱개를 그대로 둔다(keepPieces)
  const prof = u.profile ? keepPieces(u.profile, app.profile) : null;
  if (prof && JSON.stringify(prof) !== JSON.stringify(app.profile)) app.setProfile(prof);
  if (!authState.isInitialized) authState.setInitialized(true);
}

const providerIds = (uid: string): string[] =>
  auth.currentUser?.uid === uid ? auth.currentUser.providerData.map((p) => p.providerId) : [];

/** 이 계정이 어떤 방법으로 로그인하는지 기기에 적어 둔다(socialWays.ts). 온보딩 전 계정은 버튼을 잘못 눌러 생긴 빈 계정일 수 있어 적지 않는다 */
function rememberWays(u: User | null) {
  if (u?.onboardingDone && auth.currentUser?.uid === u.uid) saveLoginWays(loginWays(providerIds(u.uid), u.uid));
}

/** '비밀번호가 없어졌다'는 안내를 이 기기에서 이미 보였다 */
const pwGoneKey = (uid: string) => `mt-pw-gone:${uid}`;

/**
 * 이메일로 가입한 사람이 같은 이메일의 구글 · 애플로 들어오면 Firebase 가 비밀번호를 지울 수 있다(까닭은 utils/socialLogin.ts passwordGone).
 * 기록은 그대로지만 다음에 예전 비밀번호를 넣으면 막힌다 — 그 전에 한 번 알려 준다.
 */
async function tellPasswordGone(u: User): Promise<void> {
  const ids = providerIds(u.uid);
  if (!passwordGone(u.authProvider, ids)) return;
  if (await AsyncStorage.getItem(pwGoneKey(u.uid)).catch(() => '1')) return;
  if (auth.currentUser?.uid !== u.uid) return;
  AsyncStorage.setItem(pwGoneKey(u.uid), '1').catch(() => {});
  showAlert(
    t('이제 {names}로 로그인해 주세요', { names: companiesOf(ids) }),
    "쓰시던 계정이고 기록도 그대로예요. 예전 비밀번호는 이제 쓸 수 없어요. 다시 만들려면 로그인 화면의 '비밀번호를 잊으셨나요?'를 눌러 주세요.",
  );
}

/** 첫 확정 문서를 받은 뒤 한 번 — 마지막 접속 기록, 구독 다시 확인, 대기자 확인 */
function greet(u: User) {
  rememberWays(u);
  void tellPasswordGone(u);
  const last = Date.parse(u.lastLoginAt);
  if (!Number.isFinite(last) || Date.now() - last > LAST_LOGIN_EVERY_MS) {
    touchLastLogin(u.uid).catch(() => {});
  }
  const sub = u.sub;
  // 구독을 먼저 맞춘 뒤 대기자를 본다 — 두 답이 엇갈려 옛 값이 나중에 덮지 않게
  void recheckSub(u.uid).then(() => {
    // 대기자 명단 — 로그인한 이메일이 명단에 있으면 서버가 무료 자격을 건다(인증 메일을 눌렀는지는 보지 않는다, 1/1).
    // 무료 기간은 결제 수단을 등록하면 시작된다(2026-11-28 대표 결정 · 문구) — 알림에서 바로 구독 화면으로
    // 초대 코드로 자격을 받은 사람도 시작 전이면 본다 — 명단에 적힌 기간이 더 길 수 있다
    if (auth.currentUser?.uid !== u.uid) return;
    if ((!waitlistOffer(sub) || byInviteCode(sub)) && sub?.waitlist !== 'claimed') void checkWaitlist(u, sub);
    // 앱을 안 켠 사이 서버가 대신 확인한 사람(관리자 회원 현황, waitlist.ts confirmWaiting)도 한 번은 창으로 알린다
    else if (sub) void tellOffer(u.uid, sub);
  });
}

/**
 * 이미 확인한 계정('명단에 없음' · 초대 코드)은 하루 한 번만 다시 묻는다(그 사이 새 명단이 들어왔는지는 서버가 안다).
 * 사전 신청을 묻는 동안(SIGNUP_ASK_UNTIL 까지)은 한 시간에 한 번. 출시 날 명단이 들어온 뒤에도 하루를 못 찾던 것(12/29)
 * 열쇠에 2 를 붙였다(12/26) — 빌드 속 옛 코드가 적은 때에 막혀, 껐다 켠 새 코드가 하루를 못 묻지 않게(waitlistOffer.ts OFFER_V)
 */
const waitlistRecheckMs = (now: number) => (now < SIGNUP_ASK_UNTIL ? 1 : 24) * 60 * 60 * 1000;
const wlKey = (uid: string) => `mt-wl-check2:${uid}`;
/** '대기자 명단에 있으시네요!' 창을 이 기기에서 이미 보였다(12/21 — 로그인마다 뜨던 결제 유도 창은 한 번만, 그 뒤엔 홈 안내만) */
const wlOfferKey = (uid: string) => `mt-wl-offer-shown:${uid}`;
let onOfferPage = 0;
/** 구독 화면이 떠 있나. 그 화면의 상자가 같은 말을 하므로 위에 창을 또 띄우지 않는다(12/29) */
export const setOfferPage = (on: boolean): void => { onOfferPage += on ? 1 : -1; };

const WL_AGAIN_MS = 15_000;
const WL_AGAIN_MAX = 3;
let wlAgain = 0;
/**
 * 대기자 확인(12/13 보강)
 *  · 이메일 인증 전이어도 묻는다(1/1) — 서버가 로그인한 이메일로만 본다. 인증 메일을 안 누른 대기자 62명이 멈춰 있었다.
 *  · 명단을 넣기 전에 가입한 사람은 '명단에 없음'으로 끝났다 → 하루 한 번 다시 묻는다(서버가 새 명단이 없으면 바로 끝낸다).
 */
async function checkWaitlist(u: User, sub: User['sub']) {
  // 14일 무료 · 구독을 쓰는 동안은 묻지 않는다(12/29). 지금 자격을 걸면 다음 확인 때 '사용함'이 되어 써 보지도 못하고 없어진다. 끝난 뒤에 묻는다
  if (isProSub(useAuthStore.getState().user?.sub ?? sub)) return;
  try {
    if (sub?.waitlist) {
      const last = Number(await AsyncStorage.getItem(wlKey(u.uid)).catch(() => null)) || 0;
      if (Date.now() - last < waitlistRecheckMs(Date.now())) return;
    }
    if (auth.currentUser?.uid !== u.uid) return;
    AsyncStorage.setItem(wlKey(u.uid), String(Date.now())).catch(() => {});
    refreshSub({ claim: true })
      .then(async (next) => {
        // 못 물었으면(인터넷 끊김 · 서버가 붐빔) 물은 것으로 치지 않는다 — 한 시간을 못 묻던 것(1/1)
        if (!next) {
          AsyncStorage.removeItem(wlKey(u.uid)).catch(() => {});
          if (waitBlockOf(u.uid)) return; // 답은 들었다(다른 계정이 받은 신청). 더 물어도 같다
          // 앱을 켜 둔 채라면 잠시 뒤 스스로 다시 — 껐다 켜거나 다른 앱에 다녀오지 않아도 확인되게(1/1). 한 번 켜는 동안 세 번까지
          if (wlAgain < WL_AGAIN_MAX && useAuthStore.getState().user?.uid === u.uid) {
            wlAgain++;
            setTimeout(() => {
              const now = useAuthStore.getState().user;
              if (now?.uid === u.uid && now.sub?.waitlist !== 'eligible' && now.sub?.waitlist !== 'claimed') void checkWaitlist(now, now.sub);
            }, WL_AGAIN_MS * wlAgain);
          }
          return;
        }
        if (useAuthStore.getState().user?.uid !== u.uid) return;
        // 묻는 사이에 결제가 끝났으면 늦게 온 옛 답으로 방금 열린 구독을 덮지 않는다(12/29 검수)
        if (isProSub(useAuthStore.getState().user?.sub) && !isProSub(next)) return;
        useAuthStore.getState().patchUser({ sub: next });
        // 아래 두 창은 대기자에게 하는 말 — 초대 코드로 온 사람은 코드를 넣은 화면이 이미 알렸다
        if (byInviteCode(next)) return;
        if (waitlistOffer(next)) await tellOffer(u.uid, next);
        else if (next.waitlist === 'claimed') {
          showAlert('대기자 명단 혜택', '사전 신청해 주셔서 감사합니다. PREMIUM이 적용되었습니다.');
        }
      })
      .catch(() => {});
  } catch {
    // 확인 실패 — 다음 접속 때 다시
  }
}

/** '대기자 명단에 있으시네요!' 창 — 이 기기에서 계정마다 한 번만 */
async function tellOffer(uid: string, sub: NonNullable<User['sub']>): Promise<void> {
  const w = isProSub(sub) || byInviteCode(sub) ? null : waitlistOffer(sub);
  if (!w || (await AsyncStorage.getItem(wlOfferKey(uid)).catch(() => null))) return;
  if (await isOfferUsed(uid)) return; // 이 App Store 계정으로는 못 쓰는 사람에게 다시 무료라고 하지 않는다
  if (useAuthStore.getState().user?.uid !== uid) return;
  AsyncStorage.setItem(wlOfferKey(uid), String(Date.now())).catch(() => {});
  if (onOfferPage) return;
  showAlert(
    '대기자 명단에 있으시네요!',
    t('결제 수단만 등록하시면 PREMIUM {wlLabel}이 무료예요. 오늘은 0원이고, 쓰다가 불편하시면 구독 화면의 [취소하기] 버튼을 바로 누르시면 돼요.', { wlLabel: OFFER_LABEL[w] }),
    [
      { text: '나중에', style: 'cancel' },
      { text: t('{OFFER_LABEL} 무료 받기', { OFFER_LABEL: OFFER_LABEL[w] }), onPress: () => router.push('/subscribe') },
    ],
  );
}

/** 문서가 없는 계정이 서버에 아직 있나 — 없으면 로그아웃시키고 까닭을 알린다 */
async function stillThere(l: Live): Promise<boolean> {
  const r = await askAccount(l.uid, () => l.fu.reload(), () => auth.currentUser?.uid);
  if (r !== 'gone') return r === 'here';
  // 지워진 계정이다 — '이 기기에서는 Google로 로그인했어요'를 보고 누르면 빈 새 계정이 생기니 그 말도 지운다
  await clearLoginWays();
  await logoutUser(false).catch(() => {});
  showAlert('로그아웃됐어요', '이 계정은 다른 기기에서 삭제됐거나 로그인이 만료됐어요.');
  return false;
}

/** 문서가 정말 없을 때(가입 직후 레이스 · 삭제 도중 실패한 계정) — 조금 기다렸다가 없으면 만든다 */
function scheduleEnsure(l: Live) {
  if (l.ensureTimer) return;
  const g = l.gen;
  l.ensureTimer = setTimeout(async () => {
    l.ensureTimer = null;
    if (!isCurrent(g) || l.seenDoc) return;
    // 다른 기기에서 탈퇴한 계정에 빈 문서를 되살리지 않는다(12/28)
    if (!(await stillThere(l)) || !isCurrent(g) || l.seenDoc) return;
    // 만든 문서는 이 구독으로 들어온다
    ensureUserDoc(l.fu).catch((e) => {
      console.warn('[session] 사용자 문서를 만들지 못했습니다', e);
      openWithoutServer(g);
    });
  }, ENSURE_DELAY_MS);
}

/**
 * 서버 답 없이 연다 — 기기 캐시가 있으면 그것, 없으면 최소 정보.
 * 캐시가 없으면 온보딩 여부를 알 수 없으므로 완료로 보고 홈으로 보낸다.
 * 단 서버가 '문서 없음'을 확인했거나 방금 가입한 계정이면 온보딩부터(12/21 — 새 소셜 가입자가 문서 만들기에 실패하면
 * 온보딩을 건너뛰고 빈 홈으로 갔다). 문서가 나중에 오면 구독이 고친다.
 * 방금 가입한 계정이어도 이 기기에서 온보딩을 끝낸 것을 본 적이 있으면 홈으로(12/21 5차 · 통14 — 가입 10분 안에
 * 로그아웃했다 다시 들어오면 문서가 올 때까지 온보딩이 다시 열렸다). 판단은 utils/newAccount.ts.
 */
function openWithoutServer(g: number) {
  if (!isCurrent(g) || !live) return;
  const fu = live.fu;
  const { user, isInitialized, setUser, setInitialized } = useAuthStore.getState();
  if (user?.uid === fu.uid) {
    if (!isInitialized) setInitialized(true);
    return;
  }
  const cached = useAppStore.getState().cachedUser;
  const now = new Date().toISOString();
  const fresh = onboardFirst(
    { serverMissing: live.serverMissing, creationTime: fu.metadata?.creationTime, onboardedHere: live.onboardedHere },
    Date.now(),
  );
  setUser(
    cached && cached.uid === fu.uid
      ? cached
      : {
          uid: fu.uid,
          email: fu.email,
          displayName: fu.displayName,
          photoURL: fu.photoURL,
          authProvider: providerOf(fu),
          role: 'user',
          onboardingDone: !fresh,
          profile: null,
          createdAt: now,
          lastLoginAt: now,
        }
  );
  setInitialized(true);
}

// ─── 플랜 · 기록 · 체중 ───────────────────────────────────────────────────

/**
 * 플랜 1건 + 기록·체중 증분. 동시에 한 번만 돈다. force 가 아니면 RESUME_REFRESH_MS 안에서는 건너뛴다.
 * 기기에 플랜이 없을 때만 hydrating 을 켠다(홈이 "플랜 없음" 대신 로딩을 보이게 — 빈 화면에서 루틴을 고르면
 * 서버 플랜을 덮어쓴다).
 */
export function refreshData(uid: string, opts: { force?: boolean } = {}): Promise<void> {
  const g = gen;
  if (refreshing && refreshing.gen === g) return refreshing.done;
  if (!opts.force && Date.now() - lastRefreshAt < RESUME_REFRESH_MS) return Promise.resolve();

  const entry: { gen: number; done: Promise<void> } = { gen: g, done: Promise.resolve() };
  refreshing = entry;
  entry.done = (async () => {
    const spinner = !useAppStore.getState().plan;
    if (spinner) useAuthStore.getState().setHydrating(true);
    let planOk = false;
    try {
      // 하나가 실패해도 나머지는 살린다
      const [planR, logsR, weightsR] = await Promise.allSettled([
        fetchPlan(uid),
        syncLogs(uid, g),
        syncWeights(uid, g),
        syncBody(uid, g),
        syncTodayMeals(uid, g),
      ]);
      if (g !== gen) return;
      const auth0 = useAuthStore.getState();
      if (planR.status === 'fulfilled') {
        // 12/21 기기에서 고친 플랜이 아직 서버에 없으면 서버 옛 플랜으로 덮지 않는다(sync.ts)
        reconcileServerPlan(uid, planR.value.plan, planR.value.confirmed);
        planOk = planR.value.confirmed && logsR.status === 'fulfilled';
        clearPlanRetry();
        auth0.setPlanError(false);
        auth0.setPlanChecked(true);
      } else if (useAppStore.getState().plan) {
        // 기기에 플랜이 있으면 그걸 보인다 — '플랜 없음'으로 보일 일이 없다
        auth0.setPlanChecked(true);
      } else {
        // 12/21 실패를 '플랜 없음'으로 보이면 루틴을 골라 서버 플랜을 덮어쓴다 — 확인 전 상태로 두고 다시 읽는다
        console.warn('[session] 플랜을 읽지 못했습니다', planR.reason);
        auth0.setPlanError(true);
        schedulePlanRetry(uid, g);
      }
      if (planR.status === 'fulfilled' || logsR.status === 'fulfilled' || weightsR.status === 'fulfilled') {
        lastRefreshAt = Date.now();
      }
    } finally {
      if (spinner) useAuthStore.getState().setHydrating(false);
      if (refreshing === entry) refreshing = null;
    }
    if (g !== gen) return;
    // 지난번에 서버 저장이 실패한 운동 기록 — 목록에 보이게 하고 다시 올린다
    mergePendingIntoLogs(uid);
    // 이번 주 세트 수를 이 회원에게 맞춘다(1/3, services/volumeNow.ts) — 루틴과 기록을 서버에서 확인한 뒤에만
    if (planOk) retunePlan(uid).catch(() => {});
    flushPendingLogs(uid).catch(() => {});
    // 오프라인에서 적은 식사 기록 · 지우기도 같이 올린다(12/21)
    flushPendingMeals(uid).catch(() => {});
    // 오프라인에서 적어 기기에만 남은 체중(local-)도 — 홈 화면이 켜질 때만 올려, 켤 때 오프라인이면 그 실행 내내 다시 안 올렸다(12/21 통합 검수 2 S3-7)
    uploadPendingWeights(uid, g);
    // 건강 앱 체중(켜 둔 사람만) — 서버 체중을 받은 뒤에 해야 이미 있는 것을 다시 쓰지 않는다
    syncHealthWeights(uid).catch(() => {});
  })();
  return entry.done;
}

/** 기기에만 있는 체중(local-)을 올리고 진짜 id 로 바꾼다 — 홈의 같은 일과 겹쳐도 같은 문서(stableDocId)를 덮을 뿐이다 */
function uploadPendingWeights(uid: string, g: number): void {
  const ws = useAppStore.getState().weights;
  if (!ws.some((w) => w.userId === uid && w.id?.startsWith('local-'))) return;
  uploadLocalWeights(uid, ws).then((up) => {
    if (!up.length || g !== gen) return;
    const st = useAppStore.getState();
    st.setWeights(mergeByCreatedAt(up, st.weights, Math.max(WEIGHTS_KEEP, st.weights.length)));
  }).catch(() => {});
}

let planRetryTimer: ReturnType<typeof setTimeout> | null = null;
let planRetryN = 0;
function clearPlanRetry() {
  if (planRetryTimer) clearTimeout(planRetryTimer);
  planRetryTimer = null;
  planRetryN = 0;
}
/** 플랜 읽기 재시도 — 5 · 15 · 30초, 그 뒤 1분마다. 포그라운드 복귀(resumeSession)도 바로 다시 읽는다 */
function schedulePlanRetry(uid: string, g: number) {
  if (planRetryTimer) clearTimeout(planRetryTimer);
  const wait = PLAN_RETRY_MS[Math.min(planRetryN, PLAN_RETRY_MS.length - 1)];
  planRetryN++;
  planRetryTimer = setTimeout(() => {
    planRetryTimer = null;
    if (g !== gen || useAuthStore.getState().planChecked) return;
    void refreshData(uid, { force: true });
  }, wait);
}

/**
 * 내 변화 프로젝트 — 기기 캐시가 원본처럼 쓰인다(분석은 이 기기에서 만들고, 프로젝트 · 판정은 콜러블 응답으로 받는다).
 * 서버에서 다시 받는 건 새 기기 · 재설치이거나 사흘이 지났을 때뿐 — 열 때마다 읽기를 쓰지 않는다.
 * 저장에 실패해 pending 으로 남은 분석은 여기서 다시 올린다.
 */
async function syncBody(uid: string, g: number): Promise<void> {
  const st0 = useAppStore.getState();
  if (st0.analysis?.pending && st0.analysis.userId === uid) {
    const a = st0.analysis;
    if (await saveAnalysis(a).catch(() => false)) {
      const cur = useAppStore.getState().analysis;
      if (g === gen && cur?.id === a.id) {
        const { pending: _p, ...rest } = cur;
        useAppStore.getState().setAnalysis(rest);
      }
    }
  }
  // 앱을 켤 때(웹은 새로고침)와 30분 넘게 뒤 돌아올 때 진행 중인 프로젝트만 서버와 맞춰 본다(읽기 최대 3건) — 기록 · 체중과 같은 때다.
  // 기기 캐시가 한 번 어긋나면(같은 주소를 연 다른 창이 옛 상태로 덮어씀 등) 사흘 동안 옛 프로젝트가 남았다(12/1 클라이언트 검수).
  // 켤 때 한 번만 보면, 켜 둔 앱에는 다른 기기에서 한 체크인이 며칠이고 '체크인할 때예요'로 남았다(12/28).
  // 받은 답을 얹을지는 utils/bodySync.ts — 읽는 사이 이 기기에서 한 체크인 · 새 프로젝트를 옛 답으로 덮지 않는다
  const full = Date.now() - (useAppStore.getState().syncMarks.bodyAt ?? 0) > FULL_SYNC_EVERY_MS;
  const done = await pullBody({
    live: () => g === gen,
    now: () => useAppStore.getState(),
    project: () => fetchActiveProject(uid),
    analysis: () => fetchLatestAnalysis(uid),
    checkins: (id) => fetchCheckins(uid, id),
    put: ({ project, analysis, checkins }) => {
      if (analysis) useAppStore.getState().setAnalysis(analysis);
      useAppStore.getState().setProject(project);
      if (checkins) useAppStore.getState().setCheckins(checkins);
    },
  }, full);
  if (full && done) useAppStore.getState().setSyncMark('bodyAt', Date.now());
}

/** 오늘 먹은 것 — 다른 기기에서 적은 끼니가 식단 탭을 열기 전에도 오늘 · 코치 탭에 보이게(12/28). 지난 날들은 식단 탭이 맞춘다 */
async function syncTodayMeals(uid: string, g: number): Promise<void> {
  const ms = await syncMealsToday(uid, () => localMeals(uid));
  if (ms && g === gen) useAppStore.getState().setMeals(ms);
}

async function syncLogs(uid: string, g: number): Promise<void> {
  const { logs, syncMarks } = useAppStore.getState();
  const since = latestServerCreatedAt(logs);
  const full = !since || Date.now() - syncMarks.logsFullAt > FULL_SYNC_EVERY_MS;
  const fresh = full ? await getWorkoutLogs(uid, LOGS_KEEP) : await getWorkoutLogsSince(uid, since, LOGS_KEEP);
  if (g !== gen) return;
  const st = useAppStore.getState();
  if (full) {
    st.setLogs(replaceWithFresh(fresh, st.logs, LOGS_KEEP));
    st.setSyncMark('logsFullAt', Date.now());
  } else if (fresh.length) {
    st.setLogs(mergeByCreatedAt(fresh, st.logs, LOGS_KEEP));
  }
}

async function syncWeights(uid: string, g: number): Promise<void> {
  const { weights, syncMarks } = useAppStore.getState();
  const since = latestServerCreatedAt(weights);
  const full = !since || Date.now() - syncMarks.weightsFullAt > FULL_SYNC_EVERY_MS;
  const fresh = full ? await getWeights(uid, WEIGHTS_KEEP) : await getWeightsSince(uid, since, WEIGHTS_KEEP);
  if (g !== gen) return;
  const st = useAppStore.getState();
  if (full) {
    st.setWeights(replaceWithFresh(fresh, st.weights, WEIGHTS_KEEP));
    st.setSyncMark('weightsFullAt', Date.now());
  } else if (fresh.length) {
    st.setWeights(mergeByCreatedAt(fresh, st.weights, WEIGHTS_KEEP));
  }
}
