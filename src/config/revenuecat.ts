/**
 * RevenueCat 공개 SDK 키 — 대시보드 Project settings › API keys 의 "Public app-specific" 키.
 * 공개 값이라 커밋해도 된다(비밀 키 sk_… 는 절대 여기에 넣지 않는다 — 서버의 serverConfig/revenuecat).
 * 키를 넣고 코드 푸시하면 구독 화면의 가격표 · 구매 · 복원이 열린다(빈 문자열이면 숨김).
 *
 * 대시보드 설정 (같은 이름이어야 한다):
 *   Entitlement  identifier "pro"
 *   Offering     "default" (current) 에 패키지 — 월간 mt_pro_monthly (₩9,900) · mt_max_monthly (₩19,900),
 *                연간 mt_max_yearly (₩159,000). 'max' 권한은 맥스 두 상품에. 프리미엄 연간 mt_pro_yearly (₩79,000)는 출시 때 팔지 않는다(entitlements.ts YEARLY_ON_SALE).
 *                ⚠️ 연간 패키지는 이 규칙이 든 코드가 나간 뒤에 넣는다 — 1.1.4 (25)까지의 코드는 연간이 하나라도 있으면 프리미엄까지 연간으로 바꿔 '준비 중'으로 막는다.
 */
export const REVENUECAT = {
  ios: 'appl_yxQuCJzryXlufZMGjgNgRDnTgbq',
  android: 'goog_qfcJtwftsMjdCIVOxkemNWYOKnP',
  entitlement: 'pro',
} as const;
