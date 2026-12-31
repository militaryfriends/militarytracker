/**
 * 대기자 혜택 — 순수 계산(아무것도 불러오지 않는다). 앱 테스트(src/utils/__tests__/waitlistOffer.test.ts)가 이 파일을 직접 읽는다.
 *
 * 2026-11-28 대표 결정: 대기자도 결제 수단을 등록해야 무료 기간이 시작된다(스토어 결제창 — 끝나면 자동 결제, 그 전에 언제든 해지).
 * 앱 쪽 사본: src/utils/waitlistOffer.ts (offerOf · codeNeedsCard). 고칠 때 둘 다 고칠 것.
 */
export type WaitlistOffer = 'm3' | 'm1';

/** 명단 일수 → 스토어 혜택. 스토어에는 정해진 길이만 있어 3개월 · 1개월 두 가지로 묶는다(명단 가져오기는 90 · 30 만 쓴다) */
export const offerOf = (days: number | undefined | null): WaitlistOffer => ((Number(days) || 90) >= 60 ? 'm3' : 'm1');

/**
 * 초대 코드도 이때부터는 결제 수단을 등록해야 무료가 시작된다 — 한국 시각 2027-01-01 0시(2026-12-25 대표 결정).
 * 그 전에 넣은 코드(테스터)는 예전처럼 바로 시작하고 자동 결제도 없다. 서버 시계로 저절로 바뀐다.
 */
export const CODE_CARD_FROM = Date.parse('2027-01-01T00:00:00+09:00');
export const codeNeedsCard = (now = Date.now()): boolean => now >= CODE_CARD_FROM;

/**
 * 앱이 무료 자격을 물을 때 같이 보내는 표시(subStatus claim · subRedeemPromo). 없으면 대기자 무료를 '맥스'라고 말하는 옛 앱이다 —
 * 1.1.4 를 막 깐 사람은 첫 실행에 빌드 속 옛 코드로 켜지고, 껐다 켜면 새 코드가 된다. 지금 주는 것은 프리미엄이라(대표 12/25)
 * 옛 앱이 물으면 자격을 걸지 않고 기다렸다가, 새 코드가 물을 때 건다(12/26, waitlist.ts claim).
 * 앱 사본: src/utils/waitlistOffer.ts OFFER_V. 고칠 때 둘 다 고칠 것.
 */
export const OFFER_V = 2;
export const saysPremium = (v: unknown): boolean => Number(v) >= OFFER_V;
/** 기다리는 시간 — 새 코드를 끝내 못 받는 폰도 하루가 지나면 옛 앱 그대로 자격을 받는다 */
export const OFFER_HOLD_MS = 24 * 3_600_000;
/** 아직 기다릴까. heldAt = 이 계정을 처음 기다리게 한 때(waitlistChecks/{uid}.heldAt) */
export const holdOffer = (v: unknown, heldAt: unknown, now = Date.now()): boolean =>
  !saysPremium(v) && !(now - Date.parse(String(heldAt ?? '')) >= OFFER_HOLD_MS);

/**
 * 같은 지메일 우편함의 대표 주소. 지메일은 @ 앞의 점과 + 뒤를 보지 않고, googlemail.com 도 같은 우편함이다(12/29).
 * 구글 로그인은 계정을 만들 때 적은 모양으로 이메일을 주니, 사전 신청 때 점을 다르게 적은 사람을 이것으로 찾는다.
 * 지메일이 아니면 null. 다른 곳은 점이 다르면 다른 사람이다. (email 은 소문자로 다듬은 것, waitlist.ts normEmail)
 */
export function gmailBox(email: string): string | null {
  const m = /^([^@\s]+)@(?:gmail|googlemail)\.com$/.exec(email);
  const box = m ? m[1].split('+')[0].replace(/\./g, '') : '';
  return box ? `${box}@gmail.com` : null;
}

/** 코드에 적힌 일수 → 스토어 혜택 일수(3개월 = 90 · 1개월 = 30) */
export const offerDays = (days: number | undefined | null): number => (offerOf(days) === 'm3' ? 90 : 30);

/**
 * 초대 코드로 무료 자격을 받을 수 없는 까닭. 받을 수 있으면 null.
 *  used = 무료 기간을 이미 받음(대기자 · 코드) · eligible = 이미 자격이 있음(등록만 하면 됨) · using = 지금 이용 중
 */
export type CodeBlock = 'used' | 'eligible' | 'using';
export function codeBlock(a: { pro: boolean; waitlist?: string; usedCode: boolean }): CodeBlock | null {
  // 자격만 있고 아직 시작 전인 사람이 같은 코드를 다시 넣을 수 있다 — '이미 받았다'가 아니라 다음에 할 일을 알려 준다
  if (a.waitlist === 'eligible') return 'eligible';
  if (a.waitlist === 'claimed' || a.usedCode) return 'used';
  return a.pro ? 'using' : null;
}
