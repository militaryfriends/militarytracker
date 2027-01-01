/**
 * 인스타 10만 이벤트 코드(2027-01-01 대표) — 앱 쪽. 누구에게 무엇을 줄지는 서버가 정한다(functions/src/eventPure.ts).
 * 여기는 '더 받을 1개월이 남은 사람에게 무엇을 보여 줄까'만 정한다(순수 함수).
 *
 *  · 안드로이드: 서버가 다음 결제일을 미룬다. 회원이 할 일은 없다
 *  · 아이폰: App Store 확인 창에서 한 번 눌러야 한다(프로모션 혜택, 0원 1개월). 지금 기간이 끝나는 날부터 이어진다
 *  · 코드는 인스타에서 보고 손으로 친다(1/1 저녁 대표). 안드로이드는 앱의 칸에, 아이폰은 애플의 입력 창에 친다.
 *    아이폰에 우리 칸을 두면 심사에서 막힌다(3.1.1). 그래서 App Store Connect 에 같은 글자의 공식 코드(Offer Codes)를 만들었다
 *  · 애플 코드는 한 상품(mt_pro_monthly)에만 걸린다. 대기자 상품을 쓰는 사람이 치면 상품이 바뀌며 남은 무료가 사라지므로,
 *    아이폰에서 이미 쓰는 사람 · 1개월 대기자는 치지 않고 버튼으로 받는다(iosEvent 'claim')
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

/** 이벤트가 끝나는 때 — 서버 promoCodes/MF100K 의 validUntil(1/8 23:59:59)과 같다. 애플 코드는 미국 서부 1/9 0시(한국 1/9 17시)에 닫힌다 */
export const EVENT_UNTIL = Date.parse('2027-01-09T00:00:00+09:00');
export const eventOn = (now = Date.now()): boolean => now < EVENT_UNTIL;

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

/**
 * 아이폰 구독 화면에 보일 이벤트 — 안드로이드의 코드 칸(codeBox) 자리.
 *  apple 애플의 코드 입력 창을 연다(처음 쓰는 사람 · 무료나 구독이 끝난 사람) · claim 치지 않고 버튼으로 받는다 · null 보일 것이 없다
 */
export function iosEvent(sub: Subscription, o: { pro: boolean; admin?: boolean; /** 이 App Store 계정은 첫 무료를 이미 썼다(offerUsed.ts) */ used?: boolean; now?: number }): 'apple' | 'claim' | null {
  const now = o.now ?? Date.now();
  if (!eventOn(now) || o.admin || sub.bonusDays) return null;
  const wait = sub.waitlist === 'eligible' || sub.waitlist === 'claimed';
  if (wait && offerOf(sub.waitlistDays) === 'm3') return null;
  if (o.pro) return sub.source === 'ios' && !isMaxSub(sub, now) && !!EVENT_IOS[sub.productId ?? ''] ? 'claim' : null;
  // 첫 무료를 이미 쓴 App Store 계정은 대기자 상품으로 시작할 수 없다. 애플 코드는 전에 구독한 사람도 받는다
  if (sub.waitlist === 'eligible') return o.used ? 'apple' : sub.waitlistFrom === 'code' ? null : 'claim';
  return sub.waitlist === 'claimed' ? null : 'apple';
}
