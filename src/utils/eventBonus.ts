/**
 * 인스타 10만 이벤트 코드(2027-01-01 대표) — 앱 쪽. 누구에게 무엇을 줄지는 서버가 정한다(functions/src/eventPure.ts).
 * 여기는 '더 받을 1개월이 남은 사람에게 무엇을 보여 줄까'만 정한다(순수 함수).
 *
 *  · 안드로이드: 서버가 다음 결제일을 미룬다. 회원이 할 일은 없다
 *  · 아이폰: App Store 확인 창에서 한 번 눌러야 한다(프로모션 혜택, 0원 1개월). 지금 기간이 끝나는 날부터 이어진다
 *  · 아이폰 앱 안에는 코드 칸을 두지 않는다(애플 3.1.1). 링크 페이지(/app?code=)의 버튼이 앱을 열며 코드를 넘긴다
 *
 * 콘솔에 올린 것(글자 그대로, 1/1): App Store Connect 의 두 상품에 프로모션 혜택 — 무료 · 1개월(eventOfferIos).
 * 애플은 한 구독 그룹 안에서 같은 식별자를 두 번 못 쓰게 해서 이름이 다르다. 앱이 권할 때만 열려 다른 사람에게 보이지 않는다.
 */
import type { Subscription } from '../types';
import { isMaxSub, isProSub } from './subscription';
import { offerOf } from './waitlistOffer';

export const EVENT_CODE = 'MF100K';
export const EVENT_IOS: Record<string, string> = { mt_pro_monthly: 'event_1m', mt_pro_monthly_wait1m: 'event_1m_wait' };
/** 이미 쓰고 있는 사람에게도 코드 칸을 보이는 마지막 날(안드로이드 · 웹). 코드를 정말 쓸 수 있는지는 서버의 validUntil 이 정한다 */
export const CODE_BOX_UNTIL = Date.parse('2027-02-01T00:00:00+09:00');

/** 주소로 들어온 코드 다듬기 — 코드 모양이 아니면 null */
export function linkCode(raw: unknown): string | null {
  const c = String(Array.isArray(raw) ? raw[0] : raw ?? '').trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{5,39}$/.test(c) ? c : null;
}

export const bonusWaiting = (sub: Subscription | null | undefined): boolean => !!sub?.bonusDays && !sub.bonusFrom;

/**
 * 남은 1개월을 어떻게 받나. 없으면 null.
 *  start 무료를 시작하면 이어서 · tap 여기서 App Store 확인 창 · soon 서버가 더하는 중 · resume 해지 예약을 풀어야 함 · iphone 구독을 시작한 아이폰에서
 */
export type BonusStep = 'start' | 'tap' | 'soon' | 'resume' | 'iphone';
export function bonusStep(sub: Subscription | null | undefined, os: string, now = Date.now()): BonusStep | null {
  if (!sub || !bonusWaiting(sub) || isMaxSub(sub, now)) return null;
  const pro = isProSub(sub, now);
  if (!pro && sub.waitlist === 'eligible') return 'start';
  // 아이폰은 구독이 끝난 뒤에도 받을 수 있다(프로모션 혜택은 전에 구독한 사람도 대상)
  if (sub.source === 'ios') return os === 'ios' ? 'tap' : 'iphone';
  if (!pro || sub.source !== 'android') return null;
  return sub.status === 'canceled' ? 'resume' : 'soon';
}

/** 아이폰에서 받은 1개월이 아직 시작 전인가 — 지금 취소하면 그 1개월도 오지 않는다 */
export const bonusAhead = (sub: Subscription | null | undefined, now = Date.now()): boolean =>
  sub?.source === 'ios' && !!sub.bonusFrom && Date.parse(sub.bonusFrom) > now && Date.parse(sub.expiresAt ?? '') > Date.parse(sub.bonusFrom);
/** 지금 취소하면 언제까지 쓰나 */
export const cancelEndsAt = (sub: Subscription, now = Date.now()): string | null => (bonusAhead(sub, now) ? sub.bonusFrom! : sub.expiresAt);

/** 코드 칸을 보일까(안드로이드 · 웹). 3개월 무료를 받은 사람 · 맥스 · 이미 받은 사람에게는 보이지 않는다 */
export function codeBox(sub: Subscription, o: { os: string; pro: boolean; admin?: boolean; now?: number }): boolean {
  const now = o.now ?? Date.now();
  if (o.os === 'ios' || o.admin || sub.bonusDays) return false;
  const wait = sub.waitlist === 'eligible' || sub.waitlist === 'claimed';
  if (wait && offerOf(sub.waitlistDays) === 'm3') return false;
  if (!o.pro && !wait) return true;
  return now < CODE_BOX_UNTIL && !isMaxSub(sub, now) && !(o.pro && sub.source !== 'ios' && sub.source !== 'android');
}
