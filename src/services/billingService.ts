/**
 * 구독 결제 어댑터.
 *
 * ── 지금 동작하는 것 ────────────────────────────────────────────────────
 *   startTrial()    무료 체험 시작 (서버가 계정당 1회만 허용)
 *   redeemPromo()   프로모션 코드 등록
 *   refreshSub()    서버가 보는 구독 상태를 다시 받아온다
 *
 * ── 스토어 결제를 붙일 자리 ─────────────────────────────────────────────
 *   purchase() / restore() 한 곳만 갈아 끼우면 된다.
 *   iOS·Android 의 디지털 구독은 반드시 인앱결제를 써야 하므로
 *   (Apple 3.1.1 / Google Play 결제 정책) 외부 결제 링크를 넣으면 심사에서 막힌다.
 *   RevenueCat 또는 expo-iap 을 붙인 뒤,
 *   구매 영수증을 subApplyReceipt 콜러블로 넘겨 서버가 검증·기록하게 한다.
 *   클라이언트가 users/{uid}.sub 를 직접 쓰는 길은 보안 규칙이 막아 두었다.
 */
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable, FunctionsError } from 'firebase/functions';
import { functions } from './firebase';
import { refreshIdToken } from './authService';
import type { Subscription } from '../types';
import { fromOtherStore, isProSub, isStoreSub, normalizeSub } from '../utils/subscription';
import { DEFAULT_PRODUCTS, listed, PRODUCTS, SubProduct, isMaxProduct } from '../config/entitlements';
import { auth } from './firebase';
import {
  storeIapReady, loadPackages, offeringNote, buyPackage, restoreStore, buyWaitlistOffer, buyWaitlistProduct, waitlistTrialLeft, syncStorePurchases, inFreePeriod, maxWaitDeal, buyMaxWait, buyEventMonth, openCodeSheet, StorePackage,
} from './storeIap';
import { OFFER_V, OFFER_TAG, WAITLIST_IOS, offerOf } from '../utils/waitlistOffer';
import { maxWaitMonths, type MaxWaitDeal } from '../utils/maxWait';
import { bonusStep } from '../utils/eventBonus';
import { setOfferUsed } from './offerUsed';
import { blockInError, setWaitBlock } from '../stores/waitBlock';
import { storeErrorCode } from '../utils/storeError';
import { askAgain, callText } from '../utils/callError';
import { opened, storeAsk, waitMark, type Want } from '../utils/storeWait';
import { nudgePrice, switchedOff, type NudgePrice } from '../utils/subNudge';
import { t } from '../i18n';

export class BillingUnavailable extends Error {}
export class PromoError extends Error {}
/** 서버가 이메일 인증을 요구했다 — 화면은 "인증 메일 다시 보내기" 를 띄운다 */
export class EmailUnverified extends Error {}

/**
 * 결제 SDK(RevenueCat) 키가 들어 있으면 true (src/config/revenuecat.ts).
 * false 인 동안 구독 화면은 가격표·구매·복원을 숨긴다 — 동작하지 않는 결제 UI 는 심사 거절 사유다(Apple 2.1).
 * 앱 안에 자체 코드 입력 칸은 두지 않는다(Apple 3.1.1) — 코드 · 대기자 휴대폰 번호는 웹에서만.
 */
export const STORE_BILLING_READY = storeIapReady();

const uidOrThrow = (): string => {
  const u = auth.currentUser?.uid;
  if (!u) throw new BillingUnavailable('로그인이 필요합니다.');
  return u;
};

let packages: StorePackage[] = [];

/** 서버가 쓴 안내만 보인다 — 붐비거나 인터넷이 끊기면 SDK 가 넣는 영어 낱말('internal')이 그대로 보이던 것(1/1) */
const msg = callText;

/**
 * 스토어(RevenueCat) 오류 → 한국어 안내 + 오류 코드(12/7 Apple 2.1(b) 심사 — 어떤 오류였는지 화면에서 알 수 있게).
 * 오류 이름은 아이폰 · 안드로이드가 달라 storeErrorCode 가 하나로 맞춘다(utils/storeError.ts). 모르는 오류는 fallback + 코드.
 */
const STORE_NAME = Platform.OS === 'android' ? 'Google Play' : 'App Store';
const STORE_MSG: Record<string, string> = {
  STORE_PROBLEM: '{store} 연결이 잠시 불안정합니다. 잠시 후 다시 시도해 주세요.',
  NETWORK_ERROR: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  OFFLINE_CONNECTION_ERROR: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  PRODUCT_NOT_AVAILABLE_FOR_PURCHASE: '{store}에서 이 상품을 아직 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
  CONFIGURATION_ERROR: '{store}에서 상품 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
  PURCHASE_NOT_ALLOWED: Platform.OS === 'android'
    ? '이 기기에서는 결제할 수 없습니다. Google Play 계정과 결제 설정을 확인해 주세요.'
    : '이 기기에서는 구매가 허용되어 있지 않습니다. 설정 › 스크린 타임의 구입 제한을 확인해 주세요.',
  PURCHASE_INVALID: '결제 정보를 확인하지 못했습니다. {store} 계정을 확인한 뒤 다시 시도해 주세요.',
  INELIGIBLE_ERROR: '이 계정은 이 혜택을 받을 수 없습니다.',
  PAYMENT_PENDING_ERROR: '결제 승인을 기다리고 있습니다. 승인되면 자동으로 적용됩니다.',
};
export function storeMsg(e: unknown, fallback: string): string {
  const code = storeErrorCode(e);
  const base = t((code && STORE_MSG[code]) || fallback, { store: STORE_NAME });
  return code ? `${base} (${code})` : base;
}
/** 이미 산 구독 · 다른 계정에 묶인 영수증 — 오류가 아니라 '구매 복원' 으로 이어 간다 */
const ALREADY = new Set(['PRODUCT_ALREADY_PURCHASED', 'RECEIPT_ALREADY_IN_USE']);
const OTHER_ACCOUNT_MSG = '이 스토어 계정의 구독이 다른 앱 계정에 연결돼 있어요. 그 계정으로 로그인해 주세요.';
const LATE_MSG = '결제는 끝났는데 확인이 늦어지고 있어요. 잠시 뒤 앱을 다시 열면 자동으로 적용돼요. 계속 안 보이면 구매 복원을 눌러 주세요.';

/** 스토어에서 받아온 상품 목록(가격은 스토어 값). 결제 SDK 가 없거나 못 받으면 기본값 */
export async function getOfferings(): Promise<SubProduct[]> {
  // 월간 + 연간(12/16). 연간은 스토어가 '있다'고 답한 것만 — 못 받았으면 화면이 연간을 숨긴다
  const all = [...DEFAULT_PRODUCTS];
  if (!canPurchase()) return all;
  try {
    packages = await loadPackages(uidOrThrow());
  } catch (e) {
    console.warn('[billing] offerings', e);
    return all;
  }
  if (!packages.length) return all;
  return listed(all.map((p) => {
    const hit = packages.find((k) => k.productId === p.id || k.productId.startsWith(`${p.id}:`));
    // 스토어에 아직 없는 상품(맥스를 콘솔에 올리기 전) — 화면에서 '준비 중'으로, 사지 못하게
    return hit
      ? { ...p, unavailable: undefined, price: hit.price, trial: hit.trial, amount: hit.amount ?? p.amount, currency: hit.currency ?? p.currency }
      : { ...p, unavailable: true };
  }));
}

/**
 * 구독 안내 창(components/SubNudge.tsx, 12/26)에 쓰는 값 — 스토어가 지금 준 것만. 못 받았거나 꺼 두었으면 null.
 * 끄는 스위치: RevenueCat › Offerings › default › Metadata 에 { "sub_nudge": false }. 앱이 가격표를 다시 받을 때부터 안 뜬다.
 * (appConfig/main 에 칸을 더하면 안 된다 — 규칙이 정해진 칸만 받아 관리자 화면의 저장이 거절된다)
 */
export async function getNudgePrice(): Promise<NudgePrice | null> {
  const p = nudgePrice(await getOfferings());
  return p && !switchedOff((await offeringNote(uidOrThrow())).sub_nudge) ? p : null;
}

/** 서버가 RevenueCat 에 직접 확인해 sub 를 기록한다 */
async function applyStore(bonus?: { from: string }): Promise<Subscription | null> {
  try {
    const call = httpsCallable(functions, 'subApplyReceipt', { timeout: 30_000 });
    const res = await askAgain(() => call({ platform: Platform.OS, ...(bonus ? { bonus: true, from: bonus.from } : {}) }));
    return normalizeSub((res.data as { sub?: unknown })?.sub);
  } catch (e) {
    throw new BillingUnavailable(msg(e, '구독 정보를 확인하지 못했습니다. 잠시 후 구매 복원을 눌러주세요.'));
  }
}

// ─── 결제창은 넘겼는데 아직 안 열린 계정 ─────────────────────────────────────
/**
 * 확인이 늦거나(앱이 꺼짐 · 인터넷 끊김) 보호자 승인 · 은행 확인을 기다리던 결제가 나중에 끝나면, 돈은 냈는데 잠긴 채로 남았다(12/25).
 * 결제창을 여는 계정은 기기에 적어 두고, 앱을 켜거나 돌아올 때 구독이 보일 때까지 다시 묻는다(syncIfWaiting, 7일).
 */
const waitKey = (uid: string) => `mt-iap-check:${uid}`;
const clearWaiting = (uid: string) => AsyncStorage.removeItem(waitKey(uid)).catch(() => {});
/** 결제창을 넘겼는데 아직 안 열린 계정인가. 읽지 못하면 그렇다고 본다(돈을 낸 사람에게 또 사라고 하지 않게) */
export const purchasePending = (uid: string): Promise<boolean> => AsyncStorage.getItem(waitKey(uid)).then((v) => !!v, () => true);
/** 결제창을 열기 전에 적는다(떠 있는 사이 앱이 꺼져도 이어서 확인하게). 돌려주는 함수는 되돌리기 — 사지 않았을 때, 전에 적은 것은 남긴다 */
async function markWaiting(uid: string, want: Want): Promise<() => Promise<void>> {
  const before = await AsyncStorage.getItem(waitKey(uid)).catch(() => null);
  await AsyncStorage.setItem(waitKey(uid), waitMark(want)).catch(() => {});
  return () => (before ? AsyncStorage.setItem(waitKey(uid), before).catch(() => {}) : clearWaiting(uid));
}

/** 결제를 마친 뒤 — 서버가 구독을 볼 때까지 몇 번 묻는다. 그래도 안 보이면 다음에 앱을 열 때 이어서 확인한다 */
async function settle(uid: string, want: Want): Promise<Subscription> {
  const from = Date.now();
  for (let i = 0; i < 3 && Date.now() - from < 12_000; i++) {
    if (i) await new Promise((res) => setTimeout(res, 2000 * i));
    const next = await applyStore().catch(() => null);
    if (next && opened(next, want)) {
      await clearWaiting(uid);
      return next;
    }
  }
  throw new BillingUnavailable(LATE_MSG);
}

/** 이미 구독 중인 스토어 계정 — 복원으로 이 계정에 붙인다. 붙지 않으면(다른 앱 계정에 묶임) 까닭을 알려 준다 */
async function attachExisting(uid: string, want: Want, undo: () => Promise<void>): Promise<Subscription> {
  try { await restoreStore(uid); } catch { /* 아래 서버 확인이 답한다 */ }
  const next = await applyStore();
  // 맥스로 올리던 중인데 아직 프리미엄 — 바뀌었다고 말하지 않는다. 적어 둔 것을 남겨 앱을 열 때 이어서 확인한다
  if (isProSub(next) && !opened(next, want)) throw new BillingUnavailable(LATE_MSG);
  await undo();
  if (next && isProSub(next)) return next;
  throw new BillingUnavailable(OTHER_ACCOUNT_MSG);
}

/** 서버가 보는 현재 구독 상태. claim: 대기자 명단(가입 이메일)도 확인한다 */
export async function refreshSub(opts?: { claim?: boolean }): Promise<Subscription | null> {
  const uid = auth.currentUser?.uid;
  try {
    const call = httpsCallable(functions, 'subStatus', { timeout: 15_000 });
    const res = await askAgain(() => call(opts?.claim ? { claim: true, v: OFFER_V } : {}));
    const d = res.data as { sub?: unknown; waitlistBlock?: unknown } | undefined;
    if (opts?.claim) setWaitBlock(uid, d?.waitlistBlock);
    return normalizeSub(d?.sub);
  } catch (e) {
    const why = opts?.claim ? blockInError(e) : null;
    if (why) setWaitBlock(uid, why);
    // 함수 미배포·오프라인 — 기존 상태를 유지한다
    return null;
  }
}

/** 무료 체험 시작. 계정당 1회 + 이메일 인증, 서버에서 판정한다. */
export async function startTrial(): Promise<Subscription> {
  // 방금 인증을 마쳤어도 email_verified 클레임은 새 토큰에만 실린다
  await refreshIdToken();
  try {
    const call = httpsCallable(functions, 'subStartTrial', { timeout: 20_000 });
    const res = await call({});
    return normalizeSub((res.data as { sub?: unknown })?.sub);
  } catch (e) {
    const d = (e as FunctionsError)?.details as { reason?: string } | undefined;
    if (d?.reason === 'email_unverified') {
      throw new EmailUnverified(msg(e, '이메일 인증 후 무료 체험을 시작할 수 있습니다.'));
    }
    throw new PromoError(msg(e, '체험을 시작하지 못했습니다. 잠시 후 다시 시도해주세요.'));
  }
}

/** 프로모션 코드 등록 */
export async function redeemPromo(code: string): Promise<Subscription> {
  const clean = code.trim().toUpperCase();
  if (!clean) throw new PromoError('코드를 입력해주세요.');
  try {
    const call = httpsCallable(functions, 'subRedeemPromo', { timeout: 20_000 });
    const res = await askAgain(() => call({ code: clean, v: OFFER_V }));
    return normalizeSub((res.data as { sub?: unknown })?.sub);
  } catch (e) {
    throw new PromoError(msg(e, '코드를 확인하지 못했습니다.'));
  }
}

// ─── 이벤트로 더 받는 1개월(아이폰) ─────────────────────────────────────────
/** App Store 에서는 받았는데 서버에 아직 못 적은 계정 — 누르기 전의 끝나는 날을 담아 둔다. 적힐 때까지 같은 버튼을 다시 보이지 않고, 앱을 열 때 이어서 적는다 */
const bonusKey = (uid: string) => `mt-bonus-got:${uid}`;
export const bonusTaken = (uid: string): Promise<boolean> => AsyncStorage.getItem(bonusKey(uid)).then((v) => !!v, () => false);

/** 받은 것을 서버에 적는다. 아직 못 적었으면 null */
export async function saveBonus(uid: string): Promise<Subscription | null> {
  const from = await AsyncStorage.getItem(bonusKey(uid)).catch(() => null);
  const next = await applyStore({ from: from ?? '' }).catch(() => null);
  if (!next || auth.currentUser?.uid !== uid) return null;
  if (!next.bonusDays || next.bonusFrom) await AsyncStorage.removeItem(bonusKey(uid)).catch(() => {});
  return next;
}

/** App Store 확인 창을 열어 1개월을 더 받는다. 닫았으면 null */
export async function takeEventMonth(sub: Subscription): Promise<{ saved: Subscription | null } | null> {
  const uid = uidOrThrow();
  if (!canPurchase() || bonusStep(sub, Platform.OS) !== 'tap' || !sub.productId) throw new BillingUnavailable('지금은 받을 수 없어요. 잠시 뒤 다시 눌러 주세요.');
  let r: 'done' | 'cancelled' | 'missing';
  try {
    r = await buyEventMonth(uid, sub.productId);
  } catch (e) {
    throw new BillingUnavailable(storeMsg(e, '지금은 받을 수 없어요. 잠시 뒤 다시 눌러 주세요.'));
  }
  if (r === 'missing') throw new BillingUnavailable('지금은 1개월을 더 받을 수 없어요. 받으실 혜택은 그대로 남아 있으니 나중에 다시 눌러 주세요.');
  if (r === 'cancelled') return null;
  await AsyncStorage.setItem(bonusKey(uid), sub.expiresAt ?? 'none').catch(() => {});
  return { saved: await saveBonus(uid) };
}

// ─── 아이폰에서 코드 직접 치기(애플 공식 코드, utils/eventBonus.ts) ───────────────
export interface AppleCode {
  /** 지금 시작됐는지 본다. sync: 기기의 구매까지 올린다(구매 복원과 같다 — 회원이 누른 때만) */
  check: (sync?: boolean) => Promise<Subscription | null>;
  /** 화면을 떠날 때 — 그만 듣고, 시작된 것이 없으면 '결제 확인 중' 표시를 되돌린다 */
  close: () => Promise<Subscription | null>;
}
/**
 * 애플의 코드 입력 창을 연다. 코드가 받아들여지면 onStarted 로 새 구독을 준다(한 번만).
 * 창이 떠 있는 사이 앱이 꺼져도 이어서 확인하게 결제창과 똑같이 표시해 둔다(markWaiting).
 */
export async function openAppleCode(onStarted: (next: Subscription) => void): Promise<AppleCode> {
  if (!canPurchase() || Platform.OS !== 'ios') throw new BillingUnavailable('지금은 코드 입력 창을 열 수 없어요. 잠시 뒤 다시 눌러 주세요.');
  const uid = uidOrThrow();
  const undo = await markWaiting(uid, 'pro');
  let done = false;
  const give = (next: Subscription | null): Subscription | null => {
    if (!next || !isProSub(next) || auth.currentUser?.uid !== uid) return null;
    void clearWaiting(uid);
    if (!done) { done = true; onStarted(next); }
    return next;
  };
  let stop: () => void;
  try {
    stop = await openCodeSheet(uid, () => { if (!done) void settle(uid, 'pro').then(give, () => {}); });
  } catch (e) {
    await undo();
    throw new BillingUnavailable(storeMsg(e, '지금은 코드 입력 창을 열 수 없어요. 잠시 뒤 다시 눌러 주세요.'));
  }
  const check = async (sync?: boolean) => {
    if (sync) await syncStorePurchases(uid).catch(() => {});
    return give(await applyStore());
  };
  return {
    check,
    close: async () => {
      stop();
      if (done) return null;
      // 서버가 답하지 못하면 표시를 남긴다 — 다음에 앱을 켤 때 이어서 확인한다
      const next = await applyStore().catch(() => undefined);
      if (next === undefined) return null;
      if (isProSub(next)) { await clearWaiting(uid); return next; }
      await undo();
      return null;
    },
  };
}

/** 스토어 결제가 이 기기에서 가능한가 */
export function canPurchase(): boolean {
  // 웹에서는 인앱결제가 없다. 구독은 앱에서만.
  if (Platform.OS === 'web') return false;
  return STORE_BILLING_READY;
}

const MAX_MONTHLY = 'mt_max_monthly';
const packageOf = (id: string) => packages.find((k) => k.productId === id || k.productId.startsWith(`${id}:`));

/**
 * 무료 기간 중인 대기자가 지금 MAX 로 올리면 받는 값(utils/maxWait.ts). 대상이 아니거나 스토어에 그 혜택이 없으면 null.
 * 상품 목록(getOfferings)을 받은 뒤에 부른다.
 */
export async function maxWaitFor(sub: Subscription): Promise<MaxWaitDeal | null> {
  const pkg = packageOf(MAX_MONTHLY);
  if (!canPurchase() || !pkg || !isStoreSub(sub) || fromOtherStore(sub, Platform.OS) || !maxWaitMonths(sub, true)) return null;
  const uid = uidOrThrow();
  const months = maxWaitMonths(sub, await inFreePeriod(uid));
  return months ? maxWaitDeal(uid, pkg, months) : null;
}

export async function purchase(productId: string, opts?: { upgradeFrom?: string | null; /** 화면에 보여 준 대기자 값. 그 값으로만 판다 */ deal?: MaxWaitDeal | null; /** 지금 구독. 대기자 값을 아직 못 보여 준 채로 원래 값에 팔지 않으려고 본다 */ sub?: Subscription; /** 이미 구독 중이던 스토어 계정이라 그 구독을 붙였다 */ onAttached?: () => void }): Promise<Subscription | null> {
  if (!canPurchase()) {
    throw new BillingUnavailable(
      Platform.OS === 'web'
        ? '구독은 앱에서만 결제할 수 있습니다. iOS·Android 앱에서 진행해주세요.'
        : '스토어 결제가 아직 연결되지 않았습니다.'
    );
  }
  const uid = uidOrThrow();
  // 상품 목록은 한 번 더 받아 본다(첫 시도가 App Store 응답 지연으로 비었을 수 있다)
  for (let i = 0; i < 2 && !packages.length; i++) {
    try {
      packages = await loadPackages(uid);
    } catch (e) {
      if (i === 1) throw new BillingUnavailable(storeMsg(e, '구독 상품을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'));
      await new Promise((res) => setTimeout(res, 1200));
    }
  }
  // 고른 상품만 산다 — 예전엔 못 찾으면 첫 상품을 샀다(요금제가 둘이 된 뒤로는 맥스를 눌렀는데 프리미엄이 결제될 수 있다)
  const pkg = packageOf(productId);
  if (!pkg) throw new BillingUnavailable('이 요금제를 스토어에서 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
  // 화면이 대기자 값(첫 달 9,900원)을 받기 전에 누른 사람 : 원래 값으로 결제창을 열지 않는다. 화면이 값을 다시 받아 버튼을 고친다(12/31)
  if (opts?.sub && opts.upgradeFrom && !opts.deal && productId === MAX_MONTHLY) {
    const hidden = await maxWaitFor(opts.sub).then((d) => !!d, () => true);
    if (hidden) throw new BillingUnavailable(t('{store}에서 이 가격을 확인하지 못해 결제하지 않았어요. 잠시 후 다시 눌러 주세요.', { store: STORE_NAME }));
  }
  const want: Want = isMaxProduct(productId) ? 'max' : 'pro';
  let r: 'done' | 'cancelled' | 'missing';
  const undo = await markWaiting(uid, want);
  try {
    r = opts?.deal && opts.upgradeFrom && productId === MAX_MONTHLY
      ? await buyMaxWait(uid, pkg, opts.deal.months, opts.upgradeFrom)
      : await buyPackage(uid, pkg, opts?.upgradeFrom);
  } catch (e) {
    if (ALREADY.has(storeErrorCode(e))) { const got = await attachExisting(uid, want, undo); opts?.onAttached?.(); return got; }
    // 승인을 기다리는 결제 · 결제 뒤 끊긴 인터넷 — 적어 둔 것을 남겨, 끝나면 앱을 열 때 적용되게 한다
    throw new BillingUnavailable(storeMsg(e, '결제를 마치지 못했어요. 잠시 뒤 다시 눌러 주세요. 결제가 이미 됐다면 앱을 다시 열 때 자동으로 적용돼요.'));
  }
  if (r !== 'done') {
    await undo();
    if (r === 'missing') throw new BillingUnavailable(t('{store}에서 이 가격을 확인하지 못해 결제하지 않았어요. 잠시 후 다시 눌러 주세요.', { store: STORE_NAME }));
    return null;
  }
  return settle(uid, want);
}

/** 구매 복원 — 열린 구독이 없으면 null(예전엔 아무것도 못 찾아도 '불러왔습니다'라고 했다, 12/25) */
export async function restore(): Promise<Subscription | null> {
  if (!canPurchase()) {
    // 결제 SDK 가 없어도 서버 기록(코드·관리자 지급)은 되살릴 수 있다
    return refreshSub();
  }
  const uid = uidOrThrow();
  try {
    await restoreStore(uid);
  } catch (e) {
    throw new BillingUnavailable(storeMsg(e, '스토어에서 구매 내역을 불러오지 못했습니다.'));
  }
  const next = await applyStore();
  return next && isProSub(next) ? next : null;
}

// ─── 무료 자격(대기자 · 초대 코드) 시작 ─────────────────────────────────────
/**
 * 2026-11-28 대표 결정: 대기자도 결제 수단을 등록해야 무료 기간(3개월 · 1개월)이 시작된다. 2027-01-01 부터는 초대 코드도 같다.
 * 등록 · 확인은 스토어 결제창이 하고, 무료 기간이 끝나면 월 구독으로 자동 결제, 그 전에 언제든 해지할 수 있다.
 * 대기자인지는 명단(가입 이메일 · 휴대폰 번호)으로만 정한다 — 애플 일회용 코드는 쓰지 않는다(12/25 대표).
 *  · Android: 개발자 지정 혜택(태그 waitlist-3m · waitlist-1m)
 *  · iOS: 처음 3개월(1개월)이 무료인 전용 상품(WAITLIST_IOS)
 */
export type WaitlistStart =
  | { kind: 'done'; sub: Subscription }
  /** 스토어 계정이 이미 구독 중이라 그 구독을 이 계정에 붙였다 — 무료가 새로 시작된 것은 아니다 */
  | { kind: 'restored'; sub: Subscription }
  /** 이 App Store 계정은 무료 체험을 이미 썼다 — 무료로는 못 시작하니 화면이 일반 구독을 열어 준다 */
  | { kind: 'used' }
  | { kind: 'cancelled' };

const WAITLIST_NOT_READY = '지금은 무료를 시작할 수 없어요. 받으실 혜택은 그대로 남아 있으니 나중에 다시 눌러 주세요.';

export async function startWaitlistOffer(sub: Subscription): Promise<WaitlistStart> {
  if (!canPurchase()) {
    throw new BillingUnavailable(
      Platform.OS === 'web'
        ? '대기자 혜택은 앱에서 시작할 수 있습니다. iOS·Android 앱의 구독 화면에서 진행해주세요.'
        : '스토어 결제가 아직 연결되지 않았습니다.'
    );
  }
  if (sub.waitlist !== 'eligible') throw new BillingUnavailable('무료 혜택 대상이 아닙니다.');
  const uid = uidOrThrow();
  const offer = offerOf(sub.waitlistDays);
  let r: 'done' | 'cancelled' | 'missing' | 'used';
  const undo = await markWaiting(uid, 'pro');
  try {
    r = Platform.OS === 'ios'
      ? await buyWaitlistProduct(uid, WAITLIST_IOS[offer])
      : await buyWaitlistOffer(uid, PRODUCTS[0].id, OFFER_TAG[offer]);
  } catch (e) {
    // 이미 구독 중인 스토어 계정 — 복원으로 이 계정에 붙인다(일반 구매와 같게)
    if (ALREADY.has(storeErrorCode(e))) return { kind: 'restored', sub: await attachExisting(uid, 'pro', undo) };
    throw new BillingUnavailable(storeMsg(e, '결제를 마치지 못했어요. 잠시 뒤 다시 눌러 주세요. 결제가 이미 됐다면 앱을 다시 열 때 자동으로 적용돼요.'));
  }
  if (r === 'done') return { kind: 'done', sub: await settle(uid, 'pro') };
  await undo();
  if (r === 'missing') throw new BillingUnavailable(WAITLIST_NOT_READY);
  if (r === 'used') setOfferUsed(uid, true);
  return { kind: r };
}

/**
 * 아이폰 — 이 App Store 계정이 무료를 아직 받을 수 있는지 스토어에 묻고 적어 둔다(offerUsed.ts). 결제창은 열지 않는다.
 * 눌러 본 뒤에야 "무료로 시작할 수 없어요"를 듣지 않게, 구독 화면이 "오늘은 0원"이라고 말하는 동안 확인한다. 모르면 그대로 둔다.
 */
export async function checkOfferUsed(sub: Subscription): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || Platform.OS !== 'ios' || !canPurchase() || sub.waitlist !== 'eligible') return;
  const left = await waitlistTrialLeft(uid, WAITLIST_IOS[offerOf(sub.waitlistDays)]).catch(() => null);
  // 방금 무료를 시작했는데 서버 확인이 늦은 사람 — 애플은 그 무료 때문에 '못 받음'이라고 답한다. 이미 쓴 사람으로 적지 않는다
  if (left === false && (await AsyncStorage.getItem(waitKey(uid)).catch(() => null))) return;
  if (left !== null && auth.currentUser?.uid === uid) setOfferUsed(uid, !left);
}

let lastWaitSync = 0;
/**
 * 앱을 켜거나 다시 열 때 — 스토어 구독이 생겼는지 확인해 서버에 적는다(20초에 한 번까지). 생겼으면 새 sub, 아니면 null.
 * 결제창을 연 계정은 기기의 구매까지, 아직 누르지 않은 무료 자격자는 서버에만 묻는다(까닭은 utils/storeWait.ts).
 */
export async function syncIfWaiting(sub: Subscription | null | undefined): Promise<Subscription | null> {
  const uid = auth.currentUser?.uid;
  if (!uid || !canPurchase()) return null;
  const { ask, want, stale } = storeAsk(sub, await AsyncStorage.getItem(waitKey(uid)).catch(() => null));
  if (stale) await clearWaiting(uid);
  if (!ask || Math.abs(Date.now() - lastWaitSync) < 20_000) return null;
  lastWaitSync = Date.now();
  try {
    if (ask === 'device') await syncStorePurchases(uid).catch(() => {}); // 못 올려도 서버 확인은 한다
    const next = ask === 'device' ? await applyStore() : await refreshSub();
    if (want && opened(next, want)) await clearWaiting(uid);
    return isProSub(next) ? next : null;
  } catch {
    return null;
  }
}

/** 기기의 구독 관리(해지) 화면 — 앱 안에서 해지할 수는 없고 스토어로 보낸다 */
export function manageSubscriptionUrl(source: Subscription['source'], productId?: string | null): string | null {
  if (source === 'ios') return 'https://apps.apple.com/account/subscriptions';
  if (source === 'android') {
    const sku = (productId ?? 'mt_pro_monthly').split(':')[0];
    return `https://play.google.com/store/account/subscriptions?package=com.militaryfriends.militarytracker&sku=${encodeURIComponent(sku)}`;
  }
  return null;
}

let manageOpened = false;
/** 스토어의 구독 관리 화면을 연다 — 해지하고 돌아오면 바로 다시 확인한다(session.ts resumeSession) */
export function openManageSubscription(url: string): void {
  manageOpened = true;
  Linking.openURL(url).catch(() => {});
}
/** 구독 관리 화면에 다녀왔으면 스토어의 지금 상태를 서버에 적고 돌려준다. 아니면 null */
export async function checkAfterManage(): Promise<Subscription | null> {
  if (!manageOpened) return null;
  manageOpened = false;
  return applyStore().catch(() => null);
}
