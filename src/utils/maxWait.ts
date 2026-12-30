/**
 * 대기자가 무료(PREMIUM) 기간 중에 MAX 로 올리면, 무료로 남은 달만큼은 월 9,900원 · 그 뒤 월 19,900원(2026-12-30 대표).
 *  · 1개월 무료인 사람은 첫 달만, 3개월 무료인 사람은 올린 날부터 무료가 끝나던 날까지 남은 달만
 *  · 초대 코드로 받은 무료 · 14일 무료 체험에는 없다
 * 값과 달 수는 스토어에 올린 혜택에서만 읽는다. 스토어에 없거나 달 수가 다르면 아무 말도 하지 않고 지금까지처럼 판다.
 *
 * 콘솔에 올릴 것(글자 그대로, 모두 MAX 월간 상품 mt_max_monthly 에):
 *  · Play: 개발자 지정 혜택 셋. 태그 max-wait-1 · max-wait-2 · max-wait-3, 월 9,900원을 1 · 2 · 3번 반복.
 *    ⚠️ 셋 모두 태그 rc-ignore-offer 도 단다. 빠지면 이 코드가 없는 옛 앱이 누구에게나 이 값으로 판다(RevenueCat 이 가장 싼 옵션을 기본으로 고른다)
 *  · App Store: 프로모션 혜택 셋. 코드 max_wait_1 · max_wait_2 · max_wait_3, 매달 결제 9,900원을 1 · 2 · 3개월.
 *    프로모션 혜택은 앱이 권할 때만 열려 다른 사람에게 보이지 않는다. RevenueCat 에 앱 내 구입 키가 있어야 서명된다
 */
import type { Subscription } from '../types';
import { byInviteCode, offerOf } from './waitlistOffer';

export type MaxWaitMonths = 1 | 2 | 3;
export const MAX_WAIT_TAGS: Record<MaxWaitMonths, string> = { 1: 'max-wait-1', 2: 'max-wait-2', 3: 'max-wait-3' };
export const MAX_WAIT_IOS: Record<MaxWaitMonths, string> = { 1: 'max_wait_1', 2: 'max_wait_2', 3: 'max_wait_3' };
export const isMaxWaitTag = (t: string): boolean => Object.values(MAX_WAIT_TAGS).includes(t);

/** 화면에 보일 약속. price 는 스토어가 준 글자, after 는 그 뒤 값 */
export interface MaxWaitDeal { months: MaxWaitMonths; price: string; after: string }

/** now 에서 n 달 뒤. 31일에서 없는 날로 넘어가면 그 달의 마지막 날(스토어의 달 계산과 같게) */
function addMonths(now: number, n: number): number {
  const d = new Date(now);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

/** 이만큼 넘친 것은 한 달로 치지 않는다. 결제창을 여닫는 시간 · 스토어 시각의 어긋남 */
const SLACK_MS = 3_600_000;

/**
 * 무료로 남은 달. 하루라도 남은 달은 한 달로 친다(덜 주지 않는다). 받은 달 수를 넘지 않는다. 대상이 아니면 null.
 * 지금 정말 무료 기간인지(inFree)는 스토어에 물은 답을 받는다: 무료 중에 미리 취소해 둔 사람은 sub.status 가 'canceled' 라 여기서는 가를 수 없다.
 */
export function maxWaitMonths(sub: Subscription | null | undefined, inFree: boolean, now = Date.now()): MaxWaitMonths | null {
  if (!sub || !inFree || sub.waitlist !== 'claimed' || byInviteCode(sub) || sub.plan === 'max') return null;
  if (sub.status !== 'trial' && sub.status !== 'canceled') return null;
  const end = Date.parse(sub.expiresAt ?? '');
  if (!(end > now)) return null;
  const cap = offerOf(sub.waitlistDays) === 'm3' ? 3 : 1;
  for (let n = 1; n < cap; n++) if (addMonths(now, n) + SLACK_MS >= end) return n as MaxWaitMonths;
  return cap;
}

/** 스토어가 준 혜택이 약속과 같은가: 달 수가 맞고, 한 달에 한 번이고, 0원보다 크고 원래 값보다 싸다 */
export const dealFits = (o: { cycles?: number | null; unit?: string; every?: number; amount?: number }, months: number, full: number): boolean =>
  o.cycles === months && o.unit === 'MONTH' && o.every === 1 && (o.amount ?? 0) > 0 && (o.amount as number) < full;
