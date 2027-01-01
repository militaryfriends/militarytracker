/**
 * 인스타 10만 이벤트 코드(2027-01-01 대표) — 누구에게 무엇을 주는지. 순수 계산(앱 시험 eventCode0101.test.ts 가 직접 읽는다).
 *
 *  · 새로 온 사람: PREMIUM 1개월 무료 자격(start). 초대 코드와 같은 길로, 결제 수단을 등록하면 시작된다
 *  · 1개월 대기자 · 14일 무료 · 프리미엄을 쓰는 사람: 지금 쓰는(곧 시작할) 기간에 1개월을 더한다(add)
 *  · 3개월 무료를 받은 사람(대기자 · 12월 코드)은 대상이 아니다. MAX 도 아니다(PREMIUM 이벤트)
 *
 * 더하는 방법은 스토어마다 다르다.
 *  · 구글: 서버가 다음 결제일을 미룬다(eventBonus.ts). 무료 기간 중에도 된다
 *  · 애플: 무료 기간 중인 구독은 서버가 못 늘린다. 앱이 App Store 확인 창(프로모션 혜택, 0원 1개월)을 열고, 지금 기간이 끝나는 날부터 이어진다
 *
 * 아직 안 더했으면 sub.bonusDays 만, 더했으면 그때의 끝나는 날을 sub.bonusFrom 에 적는다.
 */
import { isMaxSub, isProSub, isStoreSub, type Subscription } from './subPure';

/** 앞으로 쓴 다른 코드가 이만큼이면 '3개월 무료를 받은 사람' */
const LONG_DAYS = 60;

export type EventNo = 'three' | 'given' | 'max' | 'again' | 'ended' | 'code';
export type EventPlan = { do: 'start' } | { do: 'add' } | { do: 'keep' } | { do: 'no'; why: EventNo };

/** 아직 안 더한 1개월이 있나 */
export const bonusWaiting = (sub: Subscription | null | undefined): boolean => !!sub?.bonusDays && !sub.bonusFrom;

export function eventFor(a: {
  sub: Subscription;
  /** 이 코드를 이미 넣었다 */
  again: boolean;
  /** 전에 넣은 다른 코드들의 일수 */
  others: readonly number[];
  now?: number;
}): EventPlan {
  const { sub, others, now = Date.now() } = a;
  const no = (why: EventNo): EventPlan => ({ do: 'no', why });
  const pro = isProSub(sub, now);
  const wait = sub.waitlist === 'eligible' || sub.waitlist === 'claimed';
  // 같은 코드를 또 넣은 사람 — 아직 안 쓴 것이 있으면 이어서 안내한다
  if (a.again) return bonusWaiting(sub) || (!pro && sub.waitlist === 'eligible') ? { do: 'keep' } : no('again');
  // 아이폰에서 애플 공식 코드로 이미 1개월을 받은 사람(storePure.ts appleCode) — 우리 코드로 또 받지 않는다
  if (sub.bonusDays) return no('again');
  if ((wait && Number(sub.waitlistDays ?? 90) >= LONG_DAYS) || others.some((d) => d >= LONG_DAYS)) return no('three');
  if (pro) {
    if (isMaxSub(sub, now)) return no('max');
    return isStoreSub(sub) ? { do: 'add' } : no('given');
  }
  if (sub.waitlist === 'eligible') return sub.waitlistFrom === 'code' ? no('code') : { do: 'add' };
  if (sub.waitlist === 'claimed' || others.length) return no('ended');
  return { do: 'start' };
}

/** 애플 공식 코드를 만든 때 — 그 전에 시작된 무료는 이 코드가 아니다 */
const APPLE_CODE_FROM = Date.parse('2027-01-01T00:00:00+09:00');
/**
 * 애플 공식 코드 MF100K 로 시작한 1개월인가(1/1 저녁). RevenueCat 구독 정보에는 코드 이름이 없어 길이로 가린다 —
 * mt_pro_monthly 에 붙은 첫 무료는 14일뿐이라, 20일이 넘는 0원 기간은 이벤트다(앱 버튼으로 받은 것은 bonusDays 가 이미 있다).
 * 그러면 '이벤트 1개월을 받았다'고 적어(bonusDays · bonusFrom) 버튼이나 코드로 또 받지 않게 한다.
 */
export function appleCodeMonth(cur: Subscription, r: { product: string; free: boolean; from?: string | null; to?: string | null }): { bonusDays: number; bonusFrom: string } | null {
  const a = Date.parse(r.from ?? ''), b = Date.parse(r.to ?? '');
  return !cur.bonusDays && r.free && r.product === 'mt_pro_monthly' && a >= APPLE_CODE_FROM && b - a > 20 * 86_400_000
    ? { bonusDays: 30, bonusFrom: new Date(a).toISOString() } : null;
}

/** 구글 결제일을 지금 미룰 수 있나. 해지 예약 · 결제 실패 중이면 구글이 받아 주지 않는다 */
export const canDefer = (sub: Subscription, now = Date.now()): boolean =>
  bonusWaiting(sub) && sub.source === 'android' && isProSub(sub, now) && !isMaxSub(sub, now)
  && (sub.status === 'trial' || sub.status === 'active') && Date.parse(sub.expiresAt ?? '') > now;

const HOUR = 3_600_000;
/** 못 미뤘을 때 다음에 다시 해 볼 때까지 : 10분, 20분, 40분 … 하루까지 */
export const retryIn = (tries: number): number => Math.min(24 * HOUR, 10 * 60_000 * 2 ** Math.max(0, tries - 1));

/**
 * 어디까지 미룰까. 일수가 아니라 '이날까지'로 정해, 답을 못 들어 다시 보내도 두 번 늘어나지 않는다.
 * 지난번에 보낸 것이 이미 들어가 있으면(끝나는 날이 그날이다) done.
 */
export function deferPlan(expiresAt: string, days: number, before?: { from?: string; target?: string } | null): { from: string; target: string; done: boolean } {
  const end = Date.parse(expiresAt);
  const t = Date.parse(before?.target ?? '');
  if (before?.from && Number.isFinite(t)) {
    if (end >= t - HOUR) return { from: before.from, target: before.target!, done: true };
    if (Math.abs(end - Date.parse(before.from)) < HOUR) return { from: before.from, target: before.target!, done: false };
  }
  return { from: expiresAt, target: new Date(end + days * 24 * HOUR).toISOString(), done: false };
}

/**
 * 아이폰에서 1개월을 받은 뒤 적을 것. from = 누르기 전에 앱이 알던 끝나는 날.
 * 그날보다 뒤로 이미 늘어나 있으면(구독이 끝난 뒤에 받은 사람 — 그 자리에서 시작된다) 애플 날짜가 맞으니 더하지 않는다.
 */
export function appleBonus(cur: Subscription, from?: string | null, now = Date.now()): { bonusFrom: string; expiresAt?: string } | null {
  const end = Date.parse(cur.expiresAt ?? '');
  if (!bonusWaiting(cur) || cur.source !== 'ios' || !Number.isFinite(end)) return null;
  const before = Date.parse(from ?? '');
  if (Number.isFinite(before) && before < now && end - before > 24 * HOUR) return { bonusFrom: new Date(before).toISOString() };
  return { bonusFrom: cur.expiresAt!, ...(isProSub(cur, now) && end > now && cur.status !== 'canceled' ? { expiresAt: addMonth(cur.expiresAt!) } : {}) };
}

/** n 달 뒤 — 31일에서 없는 날로 넘어가면 그 달의 마지막 날(스토어의 달 계산과 같게) */
export function addMonth(iso: string): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString();
}
