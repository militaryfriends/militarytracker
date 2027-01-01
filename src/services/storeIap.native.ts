/**
 * 스토어 결제 (iOS · Android) — RevenueCat SDK.
 * 결제 자체와 영수증 검증은 RevenueCat 이 하고, 앱은 끝나면 서버 subApplyReceipt 를 불러
 * 서버가 RevenueCat 에 직접 물어 users/{uid}.sub 를 쓰게 한다(앱이 보낸 결과는 믿지 않는다).
 * appUserID = Firebase uid — 기기를 바꿔도 같은 구독.
 */
import { Platform } from 'react-native';
import { playChangeMode } from '../config/entitlements';
import { pickPackages, REVENUECAT } from '../config/revenuecat';
import { WAITLIST_TAGS } from '../utils/waitlistOffer';
import { MAX_WAIT_IOS, MAX_WAIT_TAGS, dealFits, isMaxWaitTag, type MaxWaitDeal, type MaxWaitMonths } from '../utils/maxWait';
import { EVENT_IOS } from '../utils/eventBonus';
import { t as tx } from '../i18n';

export interface StorePackage { id: string; productId: string; price: string; raw: unknown; /** 무료 체험 기간(예: '1개월') — 없으면 체험 없음 */ trial?: string; /** 숫자 가격 · 통화(연간 환산용) */ amount?: number; currency?: string }

type RC = typeof import('react-native-purchases').default;
let rc: RC | null = null;
let configured = false;
let current: string | null = null;

const apiKey = () => (Platform.OS === 'ios' ? REVENUECAT.ios : Platform.OS === 'android' ? REVENUECAT.android : '');

export const storeIapReady = (): boolean => !!apiKey();

async function ensure(uid: string): Promise<RC> {
  if (!rc) rc = (require('react-native-purchases') as { default: RC }).default;
  if (!configured) {
    rc.configure({ apiKey: apiKey(), appUserID: uid });
    configured = true;
    current = uid;
  } else if (current !== uid) {
    await rc.logIn(uid);
    current = uid;
  }
  return rc;
}

export async function loadPackages(uid: string): Promise<StorePackage[]> {
  if (!storeIapReady()) return [];
  const p = await ensure(uid);
  const pkgs = pickPackages(await p.getOfferings());
  // iOS: 무료 체험은 처음 구독하는 사람만 받는다 — 이미 쓴 사람에게 '7일 무료' 를 보여 주면 오해(Apple 3.1.2).
  // 자격이 '받을 수 있음' 일 때만 체험 문구를 띄운다(모름 · 못 받음이면 바로 결제 문구). Android 는 스토어가 자격 있는 사람에게만 체험 옵션을 준다.
  let eligible: Record<string, boolean> | null = null;
  if (Platform.OS === 'ios' && pkgs.length) {
    try {
      const m = await p.checkTrialOrIntroductoryPriceEligibility(pkgs.map((k) => k.product.identifier));
      eligible = Object.fromEntries(Object.entries(m).map(([id, e]) => [id, e.status === p.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE]));
    } catch {
      eligible = {};
    }
  }
  return pkgs.map((k) => ({
    id: k.identifier,
    productId: k.product.identifier,
    price: k.product.priceString,
    amount: k.product.price,
    currency: k.product.currencyCode,
    raw: k,
    trial: eligible && !eligible[k.product.identifier]
      ? undefined
      // Android 는 실제로 살 옵션(normalOption)의 무료 단계로만 — introPrice 는 RevenueCat 기본 옵션에서 오므로 대기자 혜택이 섞일 수 있다
      : trialOf({ ...k.product, defaultOption: normalOption(k.product) }, Platform.OS === 'android'),
  }));
}

/** RevenueCat 기본 가격표에 적어 둔 쪽지(Offerings › default › Metadata) */
export async function offeringNote(uid: string): Promise<Record<string, unknown>> {
  return (await (await ensure(uid)).getOfferings()).current?.metadata ?? {};
}

type Opt = NonNullable<RcPackage['product']['subscriptionOptions']>[number];
type RcPackage = Parameters<RC['purchasePackage']>[0];
const isWaitlistOpt = (o: { tags?: string[] | null }): boolean => (o.tags ?? []).some((t) => WAITLIST_TAGS.includes(t) || isMaxWaitTag(t));

/**
 * Android 일반 구매에 쓸 옵션 — 대기자 전용 혜택(개발자 지정, 3개월 · 1개월 무료)은 빼고 고른다.
 * RevenueCat 은 무료 기간이 가장 긴 옵션을 기본으로 고르므로, 콘솔에서 rc-ignore-offer 태그를 빠뜨리면
 * 일반 구독도 3개월 무료가 된다 — 그 실수가 있어도 그런 일이 없게 여기서 한 번 더 거른다. iOS 는 null(옵션 없음).
 */
function normalOption(product: RcPackage['product']): Opt | null {
  const def = product.defaultOption;
  if (!def || !isWaitlistOpt(def)) return def ?? null;
  // 대기자 혜택도, 기본으로 고르지 말라고 표시한 혜택(rc-ignore-offer)도 아닌 것 중에서
  const rest = (product.subscriptionOptions ?? []).filter((o) => !isWaitlistOpt(o) && !(o.tags ?? []).includes('rc-ignore-offer'));
  return rest.find((o) => o.freePhase) ?? rest.find((o) => o.isBasePlan) ?? rest[0] ?? null;
}

const UNIT: Record<string, string> = { MONTH: '개월', YEAR: '년' };
/** '2주' 대신 '14일' — 체험 안내 문구가 일 단위(무료 체험 14일, 12/25 대표 · 전에는 7일) */
const span = (n: number, unit: string) => (unit === 'WEEK' || unit === 'DAY' ? tx('{v}일', { v: unit === 'WEEK' ? n * 7 : n }) : unit === 'MONTH' ? tx('{n}개월', { n }) : `${n}${UNIT[unit] ?? ''}`);

/** 스토어 상품의 무료 체험 기간 — iOS 는 introPrice(가격 0), Android 는 (실제로 살) 옵션의 무료 단계 */
function trialOf(p: { introPrice?: { price: number; periodUnit: string; periodNumberOfUnits: number } | null;
  defaultOption?: { freePhase?: { billingPeriod?: { unit: string; value: number } } | null } | null }, android = false): string | undefined {
  if (!android && p.introPrice && p.introPrice.price === 0) {
    return span(p.introPrice.periodNumberOfUnits, p.introPrice.periodUnit);
  }
  const f = p.defaultOption?.freePhase?.billingPeriod;
  return f ? span(f.value, f.unit) : undefined;
}

/**
 * oldProductId — 지금 스토어 구독에서 맥스로 올리거나(12/15) 월간 ↔ 연간을 바꿀 때(12/25). iOS 는 같은 구독 그룹이면 애플이 알아서 바꿔 준다.
 * Android 는 바꿀 옛 상품을 알려 줘야 한다 — 없으면 구독이 두 개가 된다(언제 바뀌는지 · 돈 계산은 playChangeMode).
 */
export async function buyPackage(uid: string, pkg: StorePackage, oldProductId?: string | null): Promise<'done' | 'cancelled'> {
  const p = await ensure(uid);
  const k = pkg.raw as RcPackage;
  try {
    // Android 에서 기본 옵션이 대기자 전용 혜택으로 잡혔으면 일반 옵션을 직접 산다(normalOption)
    const def = k.product.defaultOption;
    const pick = Platform.OS === 'android' && def && isWaitlistOpt(def) ? normalOption(k.product) : null;
    const change = Platform.OS === 'android' && oldProductId
      ? { oldProductIdentifier: oldProductId.split(':')[0], replacementMode: p.STORE_REPLACEMENT_MODE[playChangeMode(oldProductId, pkg.productId, await freeLeft(p))] }
      : null;
    if (pick) await p.purchaseSubscriptionOption(pick, change);
    else await p.purchasePackage(k, null, change);
    return 'done';
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return 'cancelled';
    throw e;
  }
}

/**
 * Android 대기자 혜택 — 개발자 지정 혜택(태그)으로 스토어 결제창을 연다. 결제 수단 등록 · 확인은 구글이 한다.
 * 콘솔에 그 혜택이 아직 없으면 'missing'(일반 구매로 넘어가지 않는다 — 대기자가 돈을 내거나 7일만 받게 되므로).
 */
export async function buyWaitlistOffer(uid: string, productId: string, tag: string): Promise<'done' | 'cancelled' | 'missing'> {
  if (Platform.OS !== 'android') return 'missing';
  const p = await ensure(uid);
  const off = await p.getOfferings();
  const pkgs = off.current?.availablePackages ?? [];
  const pkg = pkgs.find((k) => k.product.identifier === productId || k.product.identifier.startsWith(`${productId}:`)) ?? pkgs[0];
  const opt = pkg?.product.subscriptionOptions?.find((o) => o.tags.includes(tag));
  if (!opt) return 'missing';
  try {
    await p.purchaseSubscriptionOption(opt);
    return 'done';
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return 'cancelled';
    throw e;
  }
}

/**
 * iOS 대기자 혜택 — 전용 상품(WAITLIST_IOS)의 결제창을 연다. 결제 수단 등록 · 확인은 애플이 한다.
 *  · missing: 상품이 아직 스토어에 없거나 무료 기간이 안 붙어 있다 — 대기자에게 바로 돈을 받지 않게 결제창을 열지 않는다
 *  · used: 이 App Store 계정이 무료 체험을 이미 썼다(애플은 구독 그룹마다 한 사람에 한 번) — 열면 무료 없이 바로 결제된다
 * 받을 수 있는지 끝내 모르면 연다 — 막으면 정말 대상인 사람이 시작할 길이 없고, 애플 결제창이 무료 · 가격을 그대로 보여 준다.
 */
export async function buyWaitlistProduct(uid: string, productId: string): Promise<'done' | 'cancelled' | 'missing' | 'used'> {
  if (Platform.OS !== 'ios') return 'missing';
  const p = await ensure(uid);
  const product = (await p.getProducts([productId])).find((x) => x.identifier === productId);
  if (!product || product.introPrice?.price !== 0) return 'missing';
  const S = p.INTRO_ELIGIBILITY_STATUS;
  const check = async () => (await p.checkTrialOrIntroductoryPriceEligibility([productId]).catch(() => null))?.[productId]?.status;
  let st = await check();
  if (st === undefined || st === S.INTRO_ELIGIBILITY_STATUS_UNKNOWN) st = await check(); // 모르면 한 번 더
  if (st === S.INTRO_ELIGIBILITY_STATUS_INELIGIBLE) return 'used';
  try {
    await p.purchaseStoreProduct(product);
    return 'done';
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return 'cancelled';
    throw e;
  }
}

/**
 * iOS 이벤트 1개월(utils/eventBonus.ts) — 지금 쓰는 상품의 프로모션 혜택(0원 · 1개월)으로 App Store 확인 창을 연다.
 * 같은 상품이라 지금 기간은 그대로고, 끝나는 날부터 1개월이 이어진다. 혜택이 없거나 0원 1개월이 아니면 열지 않는다(돈이 나가지 않게).
 */
export async function buyEventMonth(uid: string, productId: string): Promise<'done' | 'cancelled' | 'missing'> {
  if (Platform.OS !== 'ios') return 'missing';
  const p = await ensure(uid);
  const product = (await p.getProducts([productId])).find((x) => x.identifier === productId);
  const d = product?.discounts?.find((x) => x.identifier === EVENT_IOS[productId]);
  if (!product || !d || d.price !== 0 || d.periodUnit !== 'MONTH' || d.periodNumberOfUnits * Math.max(1, d.cycles) !== 1) return 'missing';
  const signed = await p.getPromotionalOffer(product, d).catch(() => undefined);
  if (!signed) return 'missing';
  try {
    await p.purchaseDiscountedProduct(product, signed);
    return 'done';
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return 'cancelled';
    throw e;
  }
}

/**
 * iOS — 애플의 코드 입력 창(인스타 10만 이벤트, 1/1 저녁). 창은 애플 것이라 닫혔는지 · 무엇을 쳤는지는 알 수 없고,
 * 코드가 받아들여지면 RevenueCat 이 새 구독을 지금 로그인한 계정에 올린 뒤 알려 준다. 돌려주는 함수는 그만 듣기.
 */
export async function openCodeSheet(uid: string, onOpen: () => void): Promise<() => void> {
  if (Platform.OS !== 'ios') return () => {};
  const p = await ensure(uid);
  const hear = (info: { entitlements: { active: Record<string, unknown> } }) => { if (info.entitlements.active[REVENUECAT.entitlement]) onOpen(); };
  p.addCustomerInfoUpdateListener(hear);
  const stop = () => { p.removeCustomerInfoUpdateListener(hear); };
  try {
    await p.presentCodeRedemptionSheet();
  } catch (e) {
    stop();
    throw e;
  }
  return stop;
}

/** iOS — 이 App Store 계정이 전용 상품의 무료 기간을 아직 받을 수 있나. 결제창은 열지 않는다. 모르면 null(막지 않는다) */
export async function waitlistTrialLeft(uid: string, productId: string): Promise<boolean | null> {
  if (Platform.OS !== 'ios') return null;
  const p = await ensure(uid);
  const S = p.INTRO_ELIGIBILITY_STATUS;
  const st = (await p.checkTrialOrIntroductoryPriceEligibility([productId]))?.[productId]?.status;
  return st === S.INTRO_ELIGIBILITY_STATUS_ELIGIBLE ? true : st === S.INTRO_ELIGIBILITY_STATUS_INELIGIBLE ? false : null;
}

/** 스토어의 무료 기간이 얼마나 남았나(ms). 무료가 아니면 0 */
async function freeLeft(p: RC): Promise<number> {
  const e = (await p.getCustomerInfo()).entitlements.active[REVENUECAT.entitlement];
  return e?.periodType?.toUpperCase() === 'TRIAL' ? Math.max(0, Date.parse(e.expirationDate ?? '') - Date.now()) || 0 : 0;
}

/** 이 스토어 계정의 구독이 지금 무료 기간인가. 미리 취소해 둔 무료도 무료다 */
export async function inFreePeriod(uid: string): Promise<boolean> {
  const info = await (await ensure(uid)).getCustomerInfo();
  return info.entitlements.active[REVENUECAT.entitlement]?.periodType?.toUpperCase() === 'TRIAL';
}

/** 대기자가 MAX 로 올릴 때의 혜택(utils/maxWait.ts)을 스토어에서 찾는다. 없거나 약속과 다르면 null */
async function findMaxWait(p: RC, k: RcPackage, months: MaxWaitMonths) {
  const { price: full, priceString: after } = k.product;
  if (Platform.OS === 'ios') {
    const d = (k.product.discounts ?? []).find((x) => x.identifier === MAX_WAIT_IOS[months]);
    return d && dealFits({ cycles: d.cycles, unit: d.periodUnit, every: d.periodNumberOfUnits, amount: d.price }, months, full)
      ? { discount: d, option: null, deal: { months, price: d.priceString, after } } : null;
  }
  const o = (k.product.subscriptionOptions ?? []).find((x) => (x.tags ?? []).includes(MAX_WAIT_TAGS[months]));
  const ph = o?.introPhase;
  return o && ph && !o.freePhase && dealFits({ cycles: ph.billingCycleCount, unit: ph.billingPeriod?.unit, every: ph.billingPeriod?.value, amount: ph.price.amountMicros / 1e6 }, months, full)
    ? { discount: null, option: o, deal: { months, price: ph.price.formatted, after } } : null;
}

export async function maxWaitDeal(uid: string, pkg: StorePackage, months: MaxWaitMonths): Promise<MaxWaitDeal | null> {
  return (await findMaxWait(await ensure(uid), pkg.raw as RcPackage, months))?.deal ?? null;
}

/**
 * 그 혜택으로 MAX 결제창을 연다. 혜택을 못 찾거나 애플 서명을 못 받으면 'missing': 보여 준 값과 다른 값으로 팔지 않는다.
 * Android 는 CHARGE_FULL_PRICE: 무료를 끝내고 첫 달 값(혜택 값)을 오늘 내고, 오늘부터 한 달씩 센다.
 * 차액 방식(CHARGE_PRORATED_PRICE)은 결제일을 무료가 끝나는 날로 두어 '올린 날부터 몇 달'이라는 약속과 어긋난다.
 */
export async function buyMaxWait(uid: string, pkg: StorePackage, months: MaxWaitMonths, oldProductId: string): Promise<'done' | 'cancelled' | 'missing'> {
  const p = await ensure(uid);
  const k = pkg.raw as RcPackage;
  const hit = await findMaxWait(p, k, months);
  if (!hit) return 'missing';
  try {
    if (hit.option) {
      await p.purchaseSubscriptionOption(hit.option, { oldProductIdentifier: oldProductId.split(':')[0], replacementMode: p.STORE_REPLACEMENT_MODE.CHARGE_FULL_PRICE });
    } else {
      const signed = await p.getPromotionalOffer(k.product, hit.discount!).catch(() => undefined);
      if (!signed) return 'missing';
      await p.purchaseDiscountedPackage(k, signed);
    }
    return 'done';
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return 'cancelled';
    throw e;
  }
}

/** 결제는 끝났는데 앱이 꺼져 서버에 못 적었을 때 — RevenueCat 에 다시 올린다 */
export async function syncStorePurchases(uid: string): Promise<void> {
  const p = await ensure(uid);
  await p.syncPurchasesForResult();
}

export async function restoreStore(uid: string): Promise<void> {
  const p = await ensure(uid);
  await p.restorePurchases();
}

export async function logOutStore(): Promise<void> {
  if (!rc || !configured || !current) return;
  try { await rc.logOut(); } catch { /* 이미 익명이면 실패 — 무시 */ }
  current = null;
}
