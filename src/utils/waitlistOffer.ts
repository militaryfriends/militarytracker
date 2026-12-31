/**
 * 대기자 혜택 — 무료 자격(sub.waitlist === 'eligible')을 스토어 혜택으로 바꾸는 이름표.
 *
 * 2026-11-28 대표 결정: 대기자도 결제 수단을 등록해야 무료 기간이 시작된다
 * (스토어 결제창 — 끝나면 월 구독으로 자동 결제, 그 전에 언제든 해지).
 *  · iOS: 처음 3개월(1개월)이 무료인 전용 구독 상품 WAITLIST_IOS — 명단과 맞은 사람에게만 그 결제창을 연다.
 *    (12/25 대표 "코드 안 만든다, 이메일 아니면 번호랑 매칭" — 예전엔 애플 일회용 코드를 나눠 주려 했다. 코드는 쓰지 않는다)
 *  · Android: Play Console 개발자 지정 혜택 — 태그 OFFER_TAG(+ rc-ignore-offer)
 * 초대 코드도 2027-01-01 부터 같은 길이다(sub.waitlistFrom === 'code' — 화면 글만 갈린다).
 * 서버 사본: functions/src/offerPure.ts (offerOf · codeNeedsCard · OFFER_V). 고칠 때 둘 다 고칠 것.
 */
import type { Subscription } from '../types';
import { hiddenMail } from './socialLogin';

export type WaitlistOffer = 'm3' | 'm1';

/** 명단 일수 → 스토어 혜택(스토어에는 정해진 길이만 있어 3개월 · 1개월 두 가지) */
export const offerOf = (days: number | undefined | null): WaitlistOffer => ((Number(days) || 90) >= 60 ? 'm3' : 'm1');

export const OFFER_LABEL: Record<WaitlistOffer, string> = { m3: '3개월', m1: '1개월' };

/** Play Console 개발자 지정 혜택의 태그 — 콘솔에서 글자 그대로 단다 */
export const OFFER_TAG: Record<WaitlistOffer, string> = { m3: 'waitlist-3m', m1: 'waitlist-1m' };
/**
 * App Store 전용 구독 상품 — mt_pro_monthly 와 같은 그룹 · 같은 가격, 도입 혜택만 '무료 3개월' · '무료 1개월'.
 * 콘솔에 글자 그대로 올리고 RevenueCat 권한 'pro' 에 붙인다. 'default' offering 에는 넣지 않는다(일반 가격표에 나오면 안 된다).
 */
export const WAITLIST_IOS: Record<WaitlistOffer, string> = { m3: 'mt_pro_monthly_wait3m', m1: 'mt_pro_monthly_wait1m' };
export const WAITLIST_TAGS: readonly string[] = [OFFER_TAG.m3, OFFER_TAG.m1];
/**
 * 구독 중인 상품을 가격표의 상품으로 — 아이폰 전용 상품은 가격표에 없지만 무료가 끝나면 프리미엄 월간과 같은 값이다.
 * 안드로이드는 상품 뒤에 요금제 이름(:)이 붙는다.
 */
export const listedProductId = (id: string | null | undefined): string => {
  const base = (id ?? '').split(':')[0];
  return Object.values(WAITLIST_IOS).includes(base) ? 'mt_pro_monthly' : base;
};

/** 홈의 '사전 신청하셨나요?'(WaitlistNote.tsx)를 닫은 계정을 기기에 적는 열쇠. 사전 신청을 안 했다는 답이다 */
export const noSignupKey = (uid: string) => `mt-wl-verify-hide:${uid}`;
/** 결제창 앞의 물음(app/subscribe.tsx)에 답한 계정. 홈 안내를 닫은 것은 '신청 안 했다'는 답이 아닐 수 있어 따로 적는다(12/29 검수) */
export const askedBuyKey = (uid: string) => `mt-wl-asked-buy:${uid}`;
/** 위 열쇠의 값: 신청했다고 했고 아직 확인 전. 결제창 앞에서 한 번 더 알린다(12/30). 다른 값은 답이 끝난 것 */
export const BUY_WAITING = 'yes';

/**
 * 서버에 무료 자격을 물을 때 같이 보낸다 — 이 앱은 대기자 무료를 '프리미엄'이라고 말한다는 표시(대표 12/25).
 * 없으면 서버가 '맥스'라고 말하는 옛 앱(1.1.4 빌드 속 코드)으로 보고, 껐다 켜서 이 코드가 될 때까지 자격을 미룬다(12/26, offerPure.ts holdOffer).
 */
export const OFFER_V = 2;

/**
 * '사전 신청하셨나요?'를 물어볼 사람인가. 무료 자격이 아직 없는 사람만 받는다(이용 중 · 닫은 사람은 부르는 쪽에서 뺀다).
 * 신청한 이메일과 다른 구글 · 애플 · 네이버 이메일로 들어온 대기자는 명단에서 저절로 찾을 수 없어, 한 번 물어보고 번호로 찾게 한다(12/29).
 *  · 인증 전 이메일 · 이메일이 없거나 가린 계정: 전부터 늘 물었다
 *  · 인증된 이메일인데 명단에 없음: 출시일부터 SIGNUP_ASK_UNTIL 까지만. 나중에 들어온 사람에게는 뜻 모를 말이다
 *  · waited: 서버 답(명단에 없음)을 아직 못 들었지만 기다릴 만큼 기다렸다. 답이 오기 전에 떴다 사라지지 않게 한다
 */
export const SIGNUP_ASK_UNTIL = Date.parse('2027-03-01T00:00:00+09:00');
export function askSignup(a: { waitlist?: string; verified: boolean; email: string | null | undefined; waited: boolean; now?: number }): boolean {
  if (a.waitlist === 'eligible' || a.waitlist === 'claimed') return false;
  if (!a.verified || !a.email || hiddenMail(a.email)) return true;
  const now = a.now ?? Date.now();
  return now >= CODE_CARD_FROM && now < SIGNUP_ASK_UNTIL && (a.waitlist === 'none' || a.waited);
}

/** 번호로 확인이 안 된 까닭. 서버 글로 가른다(functions/src/waitlist.ts · subscription.ts 와 같은 글자, 시험이 지킨다) */
export const PHONE_MISSING = '대기자 명단에서 이 번호를 찾지 못했습니다.';
export const PHONE_TAKEN = '이미 다른 계정에서 받은 혜택입니다.';
export const PHONE_SPENT = '이 사전 신청으로 무료 혜택을 이미 시작하셨습니다. 쓰시던 구독은 구독 화면의 [구매 복원]으로 이어집니다.';
export const phoneFail = (message: string): 'missing' | 'taken' | 'spent' | null =>
  (message === PHONE_MISSING ? 'missing' : message === PHONE_TAKEN ? 'taken' : message === PHONE_SPENT ? 'spent' : null);

/** 무료 자격이 있고 아직 시작 전이면 그 혜택, 아니면 null */
export const waitlistOffer = (sub: Subscription | null | undefined): WaitlistOffer | null =>
  sub?.waitlist === 'eligible' ? offerOf(sub.waitlistDays) : null;

/** 초대 코드도 이때부터 결제 수단을 등록해야 시작된다 — 실제 판정은 서버 시계, 앱은 넣기 전 안내 글만 가른다 */
export const CODE_CARD_FROM = Date.parse('2027-01-01T00:00:00+09:00');
export const codeNeedsCard = (now = Date.now()): boolean => now >= CODE_CARD_FROM;

/** 자격이 초대 코드에서 왔나(아니면 대기자 명단) */
export const byInviteCode = (sub: Subscription | null | undefined): boolean => sub?.waitlistFrom === 'code';

/**
 * 사전 신청 때 적은 휴대폰 번호 — 숫자만, +82 는 0 으로. 휴대폰 번호가 아니면 null.
 * 서버 사본: functions/src/waitlist.ts normPhone · isPhone (서버가 다시 검사한다)
 */
export function waitlistPhone(text: string): string | null {
  let d = String(text ?? '').replace(/[^0-9]/g, '');
  if (d.startsWith('82')) d = `0${d.slice(2)}`;
  return /^01[016789][0-9]{7,8}$/.test(d) ? d : null;
}

/** 입력하는 동안 하이픈을 넣어 보인다 — 010-1234-5678 */
export function phoneDashes(text: string): string {
  let d = String(text ?? '').replace(/[^0-9]/g, '');
  if (d.startsWith('82')) d = `0${d.slice(2)}`;
  d = d.slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  const mid = d.length === 11 ? 7 : 6;
  return `${d.slice(0, 3)}-${d.slice(3, mid)}-${d.slice(mid)}`;
}
