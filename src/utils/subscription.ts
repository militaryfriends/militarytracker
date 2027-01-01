/**
 * 구독 상태 판정 — 클라이언트/서버가 같은 규칙을 써야 한다.
 * 서버 사본: functions/src/subPure.ts (isProSub / isMaxSub / normalizeSub). 고칠 때 둘 다 고칠 것.
 */
import type { Subscription } from '../types';

export const FREE_SUB: Subscription = {
  tier: 'free',
  status: 'none',
  expiresAt: null,
  source: 'none',
  productId: null,
  trialUsed: false,
  updatedAt: '',
};

/** 앱 스토어 · 플레이에서 결제한 구독인가 */
export const isStoreSub = (sub: Subscription | null | undefined): boolean => sub?.source === 'ios' || sub?.source === 'android';

/**
 * 자동 갱신 중인 스토어 구독은 기간이 지나도 이만큼은 열어 둔다(12/25) — 갱신 소식은 앱이 물어볼 때만 오고,
 * 비행기 모드 · 스토어 지연으로 더 늦을 수 있다. 그 사이 돈을 낸 사람이 잠기지 않게. 해지 예약 · 만료 · 결제 실패에는 주지 않는다.
 */
export const RENEW_LEEWAY_MS = 3 * 86_400_000;
const renewing = (sub: Subscription): boolean => isStoreSub(sub) && (sub.status === 'active' || sub.status === 'trial');

/**
 * 지금 PRO 인가.
 * canceled·grace 는 남은 기간 동안은 계속 PRO 로 본다(스토어 관행).
 * expiresAt 이 null 이면 만료 없는 지급분(관리자·평생권).
 */
export function isProSub(sub: Subscription | null | undefined, now = Date.now()): boolean {
  if (!sub || sub.tier !== 'pro') return false;
  if (sub.status === 'none' || sub.status === 'expired') return false;
  if (!sub.expiresAt) return true;
  const t = Date.parse(sub.expiresAt);
  return Number.isFinite(t) && t + (renewing(sub) ? RENEW_LEEWAY_MS : 0) > now;
}

/** 적어 둔 기간이 지났는데 아직 정리되지 않았다 — 열려 있든 아니든 서버에 갱신 · 만료를 물어볼 때 */
export const subOverdue = (sub: Subscription | null | undefined, now = Date.now()): boolean =>
  !!sub && sub.tier === 'pro' && sub.status !== 'expired' && !!sub.expiresAt && !(Date.parse(sub.expiresAt) > now);

/**
 * 서버에 구독을 다시 물을 간격(ms). null 이면 물을 것이 없다.
 *  · 기간이 지났는데 아직 정리되지 않았다 — 1분
 *  · 끝난 스토어 구독 — 10분. 늦게 결제했거나 스토어에서 다시 구독한 사람이 잠긴 채로 있지 않게(서버도 10분마다 스토어에 묻는다)
 *  · 살아 있는 스토어 구독(갱신 · 해지 · 환불 · 다른 기기에서 바꾼 것) — 6시간
 */
export function recheckEvery(sub: Subscription | null | undefined, now = Date.now()): number | null {
  if (subOverdue(sub, now)) return 60_000;
  if (!isStoreSub(sub)) return null;
  return sub!.status === 'expired' ? 10 * 60_000 : 6 * 3_600_000;
}

/**
 * 다른 스토어에서 산 구독인가(안드로이드에서 사고 아이폰으로 연 사람). 여기서 요금제를 올리면 바뀌는 것이 아니라
 * 구독이 하나 더 생겨 두 스토어에서 돈이 나간다.
 */
export const fromOtherStore = (sub: Subscription | null | undefined, os: string): boolean => isStoreSub(sub) && sub!.source !== os;

/** 형식이 깨진 expiresAt 에 쓰는 "이미 만료" 값 — fail-open 이 아니라 fail-closed */
const EXPIRED_AT = '1970-01-01T00:00:00.000Z';

/** 서버에서 온 값이 깨져 있어도 앱이 죽지 않도록 */
export function normalizeSub(raw: unknown): Subscription {
  const d = (raw ?? {}) as Partial<Subscription>;
  const tier = d.tier === 'pro' ? 'pro' : 'free';
  const status: Subscription['status'] =
    d.status === 'trial' || d.status === 'active' || d.status === 'grace' ||
    d.status === 'expired' || d.status === 'canceled'
      ? d.status
      : 'none';
  const source: Subscription['source'] =
    d.source === 'ios' || d.source === 'android' || d.source === 'promo' || d.source === 'admin'
      ? d.source
      : 'none';
  // null/undefined 만 "만료 없음". Timestamp·number 등 다른 타입은 만료로 본다(서버와 동일)
  const expiresAt =
    d.expiresAt === null || d.expiresAt === undefined ? null
    : typeof d.expiresAt === 'string' ? d.expiresAt
    : EXPIRED_AT;
  return {
    tier,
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
  };
}

/** 지금 맥스인가 — 서버 isMaxSub 와 같은 규칙(유료 + plan max 또는 맥스 기간 안) */
export function isMaxSub(sub: Subscription | null | undefined, now = Date.now()): boolean {
  if (!isProSub(sub, now)) return false;
  if (sub!.plan === 'max') return true;
  return !!sub!.maxUntil && Date.parse(sub!.maxUntil) > now;
}

/** 요금제 이름 — 무료 · 프리미엄 · 맥스 */
export type PlanName = 'free' | 'premium' | 'max';
export const planOf = (sub: Subscription | null | undefined, now = Date.now()): PlanName =>
  isMaxSub(sub, now) ? 'max' : isProSub(sub, now) ? 'premium' : 'free';

/** 남은 일수 — 0 이하이거나 무기한이면 null */
export function daysLeft(sub: Subscription | null | undefined, now = Date.now()): number | null {
  if (!sub?.expiresAt) return null;
  const t = Date.parse(sub.expiresAt);
  if (!Number.isFinite(t) || t <= now) return null;
  return Math.ceil((t - now) / 86_400_000);
}

/**
 * 이용 중인 사람에게 날짜로 할 말(구독 화면)
 *  renews = 그날 자동 결제 · until = 그날까지 쓰고 끝(해지 예약 · 결제 실패) · gift = 그날까지, 자동 결제 없음(코드 · 관리자 지급)
 *  · checking = 결제일이 막 지나 갱신을 확인하는 중 · forever = 기한 없음
 */
export type SubPhase = 'renews' | 'until' | 'gift' | 'checking' | 'forever';
export function subPhase(sub: Subscription, now = Date.now()): SubPhase {
  if (!sub.expiresAt) return 'forever';
  if (!isStoreSub(sub)) return 'gift';
  if (!(Date.parse(sub.expiresAt) > now)) return 'checking';
  return renewing(sub) ? 'renews' : 'until';
}

export const SUB_STATUS_LABEL: Record<Subscription['status'], string> = {
  none: '무료 플랜',
  trial: '무료 체험 중',
  active: '구독 중',
  grace: '결제 확인 중',
  expired: '만료됨',
  canceled: '해지 예약됨',
};
