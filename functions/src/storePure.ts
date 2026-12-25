/**
 * RevenueCat 이 알려 준 스토어 상태 → users/{uid}.sub 의 다음 값. 순수 계산(아무것도 불러오지 않는다).
 * 부르는 곳은 revenuecat.ts 하나. 앱 시험(src/utils/__tests__/subFlow1225.test.ts)이 이 파일을 직접 읽는다.
 */
import type { Subscription } from './subPure';
import { isMaxProduct, isProSub, isStoreSub } from './subPure';

export interface RcEntitlement {
  expires_date?: string | null; grace_period_expires_date?: string | null; product_identifier?: string;
}
export interface RcSub {
  store?: string; period_type?: string; purchase_date?: string | null; expires_date?: string | null;
  grace_period_expires_date?: string | null; unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null; refunded_at?: string | null;
  /** 이번 기간에 낸 돈 — 0 이면 무료 기간 */
  price?: { amount?: number; currency?: string } | null;
}
export interface RcSubscriber {
  entitlements?: Record<string, RcEntitlement>; subscriptions?: Record<string, RcSub>;
}

/** RevenueCat 권한 이름 — 'pro' = 유료(두 요금제 모두), 'max' = 맥스 상품만(12/15) */
const ENT_PRO = 'pro';
const ENT_MAX = 'max';
/**
 * 구글은 갱신 순간 새 기간을 몇 분 ~ 몇 시간 늦게 알려 준다. 자동 갱신이 켜진 채 막 지났으면 '확인 중'으로 보고 만료로 적지 않는다.
 * https://www.revenuecat.com/docs/customers/google-play-renewal-extensions
 */
const PLAY_RENEW_GAP_MS = 6 * 3_600_000;

const ms = (v?: string | null): number => (v ? Date.parse(v) : NaN);
const isOurProduct = (id: string): boolean => /^mt_(pro|max)_/.test(id);

/** 끝나는 때 — 결제 실패 유예 중이면 유예가 끝나는 때까지. 만료 없는 구매면 null */
function endOf(ent: RcEntitlement, rs: RcSub): string | null {
  const end = ent.expires_date ?? rs.expires_date ?? null;
  const grace = ent.grace_period_expires_date ?? rs.grace_period_expires_date ?? null;
  return end && grace && ms(grace) > ms(end) ? grace : end;
}

/** 볼 권한 하나 — 맥스가 살아 있으면 맥스 먼저(프리미엄 → 맥스로 올린 직후 두 권한이 겹칠 수 있다) */
function pickEntitlement(s: RcSubscriber, now: number): RcEntitlement | null {
  const ents = s.entitlements ?? {};
  const rsOf = (e: RcEntitlement) => s.subscriptions?.[e.product_identifier ?? ''] ?? {};
  const live = (e?: RcEntitlement): boolean => {
    if (!e?.product_identifier) return false;
    const end = endOf(e, rsOf(e));
    return !end || ms(end) > now;
  };
  if (live(ents[ENT_MAX])) return ents[ENT_MAX];
  if (live(ents[ENT_PRO])) return ents[ENT_PRO];
  // 권한이 비었는데 우리 상품 구독은 살아 있다 — 대시보드에서 상품에 권한을 안 붙인 것. 돈 낸 사람을 잠그지 않는다
  const loose = Object.entries(s.subscriptions ?? {})
    .filter(([id, r]) => isOurProduct(id) && !r.refunded_at && ms(r.grace_period_expires_date ?? r.expires_date) > now)
    .sort(([a], [b]) => Number(isMaxProduct(b)) - Number(isMaxProduct(a)))[0];
  if (loose) return { product_identifier: loose[0], expires_date: loose[1].expires_date };
  const ended = ents[ENT_PRO] ?? ents[ENT_MAX];
  return ended?.product_identifier ? ended : null;
}

/** 둘 중 더 늦은 때 */
const later = (a?: string, b?: string): string | undefined => (!a || !b ? a ?? b : ms(a) >= ms(b) ? a : b);

/**
 * 스토어 구독이 끝났는데 받아 둔 맥스 기간(maxUntil: 완주 보상 · 코드 · 관리자 지급)이 남았다 — 받은 것은 그날까지 카드 없는 맥스로 쓴다(12/25).
 * 자동 결제는 없고, 끝나면 무료다. 다시 구독하면 아래 granted 가 이 날짜를 그대로 이어 준다.
 * 새로 적는 기록이라 아래에 적은 칸만 남는다. 구독이 끝난 뒤에도 지켜야 할 칸(먼저 시작한 사람의 출시가 표시 등)이 생기면
 * 여기와 rewardPure.ts rewardSub 에도 옮겨 적는다 — 이용권을 쓰는 동안에는 구독이 끝난 것을 본인이 모를 수 있다.
 */
function leftMax(cur: Subscription, now: number, trialUsed: boolean): Omit<Subscription, 'updatedAt'> | null {
  if (!cur.maxUntil || !(ms(cur.maxUntil) > now)) return null;
  return {
    tier: 'pro', status: 'active', expiresAt: cur.maxUntil, source: 'promo', productId: 'max_left', trialUsed, plan: 'max',
    ...(cur.waitlist ? { waitlist: cur.waitlist } : {}),
    ...(cur.waitlistDays ? { waitlistDays: cur.waitlistDays } : {}),
    ...(cur.waitlistFrom ? { waitlistFrom: cur.waitlistFrom } : {}),
  };
}

/**
 * 다음 sub. 고칠 것이 없으면 null.
 * 스토어 구독이 없거나 끝났으면 다른 경로(체험 · 코드 · 관리자 지급)의 sub 는 건드리지 않는다.
 */
export function nextStoreSub(cur: Subscription, s: RcSubscriber, now = Date.now()): Omit<Subscription, 'updatedAt'> | null {
  const { updatedAt: _u, plan: _p, ...keep } = cur;
  // 기한 없이 지급한 맥스(관리자)는 스토어 구독이 있어도 그대로 둔다
  if (!isStoreSub(cur) && cur.plan === 'max' && !cur.expiresAt && isProSub(cur, now)) return null;
  const ent = pickEntitlement(s, now);
  if (!ent?.product_identifier) {
    // 스토어 구독으로 알고 있었는데 이 계정에는 이제 없다 — 다른 계정으로 옮겼거나 지워졌다
    if (!isStoreSub(cur)) return null;
    return leftMax(cur, now, cur.trialUsed) ?? (cur.status !== 'expired' ? { ...keep, tier: 'free', status: 'expired' } : null);
  }

  const product = ent.product_identifier;
  const isMax = ent === s.entitlements?.[ENT_MAX] || isMaxProduct(product);
  const rs = s.subscriptions?.[product] ?? {};
  const expires = endOf(ent, rs);
  const past = !!expires && !(ms(expires) > now);
  // 구글 갱신 순간의 빈틈 — 이어지는 구독으로 적는다(isProSub 이 여유를 준다). 한동안 앱을 안 열어 기록이 낡은 사람도 여기서 맞춰진다
  const pending = past && rs.store === 'play_store' && !rs.unsubscribe_detected_at && !rs.billing_issues_detected_at && !rs.refunded_at
    && now - ms(expires) < PLAY_RENEW_GAP_MS;
  const live = !past || pending;
  // 끝났거나 아직 확인 중인 스토어 구독보다 다른 경로(코드 · 대기자 · 관리자 지급)로 받은 것이 있으면 그쪽을 둔다
  if (!isStoreSub(cur) && (!live || (pending && isProSub(cur, now)))) return null;

  // 대기자 무료 자격(eligible)은 스토어 구독이 생기면 다 쓴 것 — 대기자 혜택(전용 상품 · 개발자 지정 혜택)으로
  // 무료 기간을 시작했든 일반 구독을 했든, 결제 수단이 등록된 구독이 됐다(waitlist.ts)
  const starting = live && cur.waitlist === 'eligible';
  const waitlist = starting ? 'claimed' as const : cur.waitlist;
  // 대기자 · 초대 코드의 무료 기간은 맥스가 아니라 산 상품 그대로 프리미엄이다(대표 12/25). 이미 적어 둔 맥스 기간(maxUntil)은 줄이지 않는다
  // 코드 · 관리자 지급으로 맥스를 쓰던 사람 — 스토어 구독이 생겨도 약속한 날까지는 맥스
  const granted = live && !isStoreSub(cur) && cur.plan === 'max' && isProSub(cur, now) ? cur.expiresAt ?? undefined : undefined;
  const maxUntil = later(cur.maxUntil, granted);
  const free = rs.period_type === 'trial' || rs.price?.amount === 0;
  const left = live ? null : leftMax(cur, now, cur.trialUsed || free);
  if (left) return left;

  return {
    tier: live ? 'pro' : 'free',
    status: !live ? 'expired'
      : rs.billing_issues_detected_at ? 'grace'
      : rs.unsubscribe_detected_at ? 'canceled'
      : free ? 'trial'
      : 'active',
    expiresAt: expires,
    source: rs.store === 'play_store' ? 'android' : rs.store === 'app_store' ? 'ios' : cur.source,
    productId: product,
    trialUsed: cur.trialUsed || free,
    ...(waitlist ? { waitlist } : {}),
    ...(cur.waitlistDays ? { waitlistDays: cur.waitlistDays } : {}),
    ...(cur.waitlistFrom ? { waitlistFrom: cur.waitlistFrom } : {}),
    ...(live && isMax ? { plan: 'max' as const } : {}),
    ...(maxUntil ? { maxUntil } : {}),
  };
}

/**
 * 더 나중에 물은 답이 이미 적혀 있나 — 그러면 늦게 온 이 답은 옛 소식이라 쓰지 않는다.
 * 앱을 켜며 묻는 중에 결제를 마치면 두 물음이 겹치고, 먼저 물은 쪽(아직 구독 없음)이 뒤에 도착할 수 있다.
 * checkedAt 은 답을 적은 때가 아니라 물은 때다(revenuecat.ts).
 */
export const answeredLater = (cur: Subscription, askedAt: string): boolean => ms(cur.checkedAt) > ms(askedAt);

const FIELDS = ['tier', 'status', 'expiresAt', 'source', 'productId', 'trialUsed', 'waitlist', 'waitlistDays', 'waitlistFrom', 'plan', 'maxUntil'] as const;
/** 저장된 값과 같은가(updatedAt · checkedAt 은 빼고) */
export const sameSub = (a: Omit<Subscription, 'updatedAt'>, b: Omit<Subscription, 'updatedAt'>): boolean => FIELDS.every((k) => a[k] === b[k]);
