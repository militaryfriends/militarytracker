/**
 * RevenueCat 공개 SDK 키 — 대시보드 Project settings › API keys 의 "Public app-specific" 키.
 * 공개 값이라 커밋해도 된다(비밀 키 sk_… 는 절대 여기에 넣지 않는다 — 서버의 serverConfig/revenuecat).
 * 키를 넣고 코드 푸시하면 구독 화면의 가격표 · 구매 · 복원이 열린다(빈 문자열이면 숨김).
 *
 * 대시보드 설정 (같은 이름이어야 한다):
 *   Entitlement  identifier "pro"
 *   Offering     "default" (current) 에 패키지 — 월간 mt_pro_monthly (₩9,900) · mt_max_monthly (₩19,900),
 *                연간(12/16) mt_pro_yearly (₩79,000) · mt_max_yearly (₩159,000). 'max' 권한은 맥스 두 상품에.
 */
export const REVENUECAT = {
  ios: 'appl_yxQuCJzryXlufZMGjgNgRDnTgbq',
  android: 'goog_qfcJtwftsMjdCIVOxkemNWYOKnP',
  entitlement: 'pro',
} as const;
