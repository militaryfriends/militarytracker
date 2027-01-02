/**
 * 구독 판정 — 순수 계산(아무것도 불러오지 않는다). entitlement.ts 가 그대로 다시 내보내므로 쓰는 쪽은 예전처럼 './entitlement' 에서 가져온다.
 * 앱 시험(src/utils/__tests__/subFlow1225.test.ts)이 이 파일을 직접 읽어 앱 사본(src/utils/subscription.ts)과 같은 답인지 본다.
 * 고칠 때 둘 다 고칠 것.
 */

/** 맥스 스토어 상품 · RevenueCat 권한 */
export const MAX_PRODUCT = 'mt_max_monthly';
/** 맥스 상품(월간 · 연간 12/16) — 앱 src/config/entitlements.ts MAX_PRODUCTS 와 같게 */
export const MAX_PRODUCTS: readonly string[] = ['mt_max_monthly', 'mt_max_yearly'];
/** 'mt_max_yearly' · 'mt_max_monthly:p1m'(Play 기본 요금제) 모두 맥스 */
export const isMaxProduct = (id?: string | null): boolean => !!id && MAX_PRODUCTS.includes(id.split(':')[0]);

export type PlanTier = 'free' | 'pro';
export type SubStatus = 'none' | 'trial' | 'active' | 'grace' | 'expired' | 'canceled';
export type SubSource = 'none' | 'ios' | 'android' | 'promo' | 'admin';

export interface Subscription {
  tier: PlanTier;
  status: SubStatus;
  expiresAt: string | null;
  source: SubSource;
  productId: string | null;
  trialUsed: boolean;
  updatedAt: string;
  /**
   * 대기자 명단 확인 결과. 없으면 아직 확인 전.
   *  eligible = 무료 자격(결제 수단을 등록하면 스토어가 무료 기간을 준다 — 2026-11-28부터)
   *  claimed  = 그 무료 기간을 시작함(또는 11/28 전 방식으로 바로 받음) · none = 명단에 없음
   */
  waitlist?: 'eligible' | 'claimed' | 'none';
  /** 대기자 무료 일수(명단 값 — 90 = 3개월, 30 = 1개월) */
  waitlistDays?: number;
  /** 무료 자격이 초대 코드에서 왔다(2027-01-01부터, offerPure.ts codeNeedsCard). 없으면 대기자 명단 */
  waitlistFrom?: 'code';
  /** 요금제 — 'max' 면 맥스, 없으면 프리미엄(유료일 때). 12/15 */
  plan?: 'max';
  /** 이 시각까지는 상품과 상관없이 맥스(테스터 — 12월 코드 · 관리자 지급. 대표 12/15 "테스터는 맥스") */
  maxUntil?: string;
  /** 이벤트로 더 받을 일수(eventPure.ts). bonusFrom 이 없으면 아직 안 더했다 */
  bonusDays?: number;
  /** 더했을 때의 끝나는 날 — 이날부터 더 받은 기간이다. expiresAt 은 더한 뒤의 날 */
  bonusFrom?: string;
  /** RevenueCat 에 마지막으로 물어본 때 — 스토어 구독만. 앱은 쓰지 않는다 */
  checkedAt?: string;
}

/** 형식이 깨진 expiresAt 에 쓰는 "이미 만료" 값 */
const EXPIRED_AT = '1970-01-01T00:00:00.000Z';

export const FREE_SUB: Subscription = {
  tier: 'free',
  status: 'none',
  expiresAt: null,
  source: 'none',
  productId: null,
  trialUsed: false,
  updatedAt: '',
};

export function normalizeSub(raw: unknown): Subscription {
  const d = (raw ?? {}) as Partial<Subscription>;
  const status: SubStatus =
    d.status === 'trial' || d.status === 'active' || d.status === 'grace' ||
    d.status === 'expired' || d.status === 'canceled'
      ? d.status
      : 'none';
  const source: SubSource =
    d.source === 'ios' || d.source === 'android' || d.source === 'promo' || d.source === 'admin'
      ? d.source
      : 'none';
  // expiresAt 이 문자열이 아닌 값(Timestamp, number)으로 들어오면 "만료 없음" 이 아니라
  // "만료됨" 으로 본다 — 콘솔에서 잘못 넣은 값이 영구 PRO 가 되면 안 된다.
  const expiresAt =
    d.expiresAt === null || d.expiresAt === undefined ? null
    : typeof d.expiresAt === 'string' ? d.expiresAt
    : EXPIRED_AT;
  return {
    tier: d.tier === 'pro' ? 'pro' : 'free',
    status,
    expiresAt,
    source,
    productId: typeof d.productId === 'string' ? d.productId : null,
    trialUsed: d.trialUsed === true,
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
    ...(d.waitlist === 'eligible' || d.waitlist === 'claimed' || d.waitlist === 'none' ? { waitlist: d.waitlist } : {}),
    ...(typeof d.waitlistDays === 'number' && Number.isFinite(d.waitlistDays) && d.waitlistDays > 0
      ? { waitlistDays: Math.round(d.waitlistDays) } : {}),
    ...(d.waitlistFrom === 'code' ? { waitlistFrom: 'code' as const } : {}),
    ...(d.plan === 'max' ? { plan: 'max' as const } : {}),
    ...(typeof d.maxUntil === 'string' && Number.isFinite(Date.parse(d.maxUntil)) ? { maxUntil: d.maxUntil } : {}),
    ...(typeof d.bonusDays === 'number' && Number.isFinite(d.bonusDays) && d.bonusDays > 0 ? { bonusDays: Math.round(d.bonusDays) } : {}),
    ...(typeof d.bonusFrom === 'string' && Number.isFinite(Date.parse(d.bonusFrom)) ? { bonusFrom: d.bonusFrom } : {}),
    ...(typeof d.checkedAt === 'string' && Number.isFinite(Date.parse(d.checkedAt)) ? { checkedAt: d.checkedAt } : {}),
  };
}

/** sub 를 새로 쓸 때 지킬 칸 — 대기자 · 코드 자격, 약속한 맥스 기간, 이벤트로 더 받을 것(REPLACE_SUB 는 안 담은 칸을 지운다) */
export const keepOf = (cur: Subscription): Partial<Subscription> => ({
  ...(cur.waitlist ? { waitlist: cur.waitlist } : {}),
  ...(cur.waitlistDays ? { waitlistDays: cur.waitlistDays } : {}),
  ...(cur.waitlistFrom ? { waitlistFrom: cur.waitlistFrom } : {}),
  ...(cur.maxUntil ? { maxUntil: cur.maxUntil } : {}),
  ...(cur.bonusDays ? { bonusDays: cur.bonusDays } : {}),
  ...(cur.bonusFrom ? { bonusFrom: cur.bonusFrom } : {}),
});

/** 앱 스토어 · 플레이에서 결제한 구독인가 */
export const isStoreSub = (sub: Subscription | null | undefined): boolean => sub?.source === 'ios' || sub?.source === 'android';

/**
 * 자동 갱신 중인 스토어 구독은 기간이 지나도 이만큼은 열어 둔다(12/25).
 * 갱신됐다는 소식은 늦게 온다 — 앱이 물어볼 때만 알게 되고, 구글은 갱신 순간 몇 시간까지 비어 있을 수 있고,
 * 폰이 인터넷에 없으면 더 늦다. 그 사이 돈을 낸 사람이 잠기지 않게 한다. 해지 예약 · 만료 확인 · 결제 실패에는 주지 않는다.
 */
export const RENEW_LEEWAY_MS = 3 * 86_400_000;
const renewing = (sub: Subscription): boolean => isStoreSub(sub) && (sub.status === 'active' || sub.status === 'trial');

export function isProSub(sub: Subscription | null | undefined, now = Date.now()): boolean {
  if (!sub || sub.tier !== 'pro') return false;
  if (sub.status === 'none' || sub.status === 'expired') return false;
  if (!sub.expiresAt) return true;
  const t = Date.parse(sub.expiresAt);
  return Number.isFinite(t) && t + (renewing(sub) ? RENEW_LEEWAY_MS : 0) > now;
}

/** 지금 맥스인가 — 유료이면서 plan 이 max 이거나, 맥스 기간(maxUntil) 안 */
export function isMaxSub(sub: Subscription | null | undefined, now = Date.now()): boolean {
  if (!isProSub(sub, now)) return false;
  if (sub!.plan === 'max') return true;
  return !!sub!.maxUntil && Date.parse(sub!.maxUntil) > now;
}

/** 살아 있는 스토어 구독도 반나절에 한 번은 다시 묻는다 — 해지 · 환불 · 다른 계정으로 옮긴 것을 늦게 알지 않게 */
export const STORE_RECHECK_MS = 12 * 3_600_000;
/** 기간이 지났거나 끝난 스토어 구독 — 갱신 · 늦은 결제 · 다시 구독한 것을 알아채려고 더 자주 */
export const STORE_RECHECK_ENDED_MS = 10 * 60_000;

/** RevenueCat 에 다시 물어볼 때가 됐나(서버 전용) */
export function storeCheckDue(sub: Subscription, now = Date.now()): boolean {
  if (!isStoreSub(sub)) return false;
  const last = Date.parse(sub.checkedAt ?? '');
  const since = Number.isFinite(last) ? Math.abs(now - last) : Infinity;
  const ended = sub.status === 'expired' || (!!sub.expiresAt && !(Date.parse(sub.expiresAt) > now));
  return since >= (ended ? STORE_RECHECK_ENDED_MS : STORE_RECHECK_MS);
}

/**
 * 한 회원에게만 더 준 코치 횟수(2027-01-03 대표: 의견을 많이 준 회원에게 석 달 동안 하루 100번) — quotaGrants/{uid} = { coach: 100, until: 'YYYY-MM-DD'(그날까지) }.
 * 서버만 읽고 쓴다(규칙의 기본 거부). 구독이 살아 있어야 코치를 쓸 수 있으니(requirePro) 구독이 끝나면 저절로 멈춘다.
 * 원가 상한도 그만큼 올린다 — 안 그러면 100번을 준 뒤 달 중간에 하루 3번으로 줄어든다.
 */
export function grantOf(data: unknown, today: string): number | null {
  const d = (data ?? {}) as { coach?: unknown; until?: unknown };
  return typeof d.coach === 'number' && Number.isInteger(d.coach) && d.coach > 0 && d.coach <= 200 && typeof d.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.until) && today <= d.until ? d.coach : null;
}
