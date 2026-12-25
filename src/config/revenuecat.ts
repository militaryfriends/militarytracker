/**
 * RevenueCat 공개 SDK 키 — 대시보드 Project settings › API keys 의 "Public app-specific" 키.
 * 공개 값이라 커밋해도 된다(비밀 키 sk_… 는 절대 여기에 넣지 않는다 — 서버의 serverConfig/revenuecat).
 * 키를 넣고 코드 푸시하면 구독 화면의 가격표 · 구매 · 복원이 열린다(빈 문자열이면 숨김).
 *
 * 대시보드 설정 (같은 이름이어야 한다):
 *   Entitlement  identifier "pro"
 *   Offering     "default" (current) 에 월간 패키지 둘 — mt_pro_monthly (₩9,900) · mt_max_monthly (₩19,900).
 *   Offering     "yearly" (current 아님) 에 연간 패키지 — mt_max_yearly (₩159,000).
 *                프리미엄 연간 mt_pro_yearly (₩79,000)는 출시 때 팔지 않는다(entitlements.ts YEARLY_ON_SALE).
 *   'max' 권한은 맥스 두 상품에(맥스 상품은 'pro' 에도).
 *                ⚠️ 연간은 "default" 에 넣지 않는다 — 1.1.4 (25)까지의 빌드에 든 코드는 current 에 연간이 하나라도 있으면 프리미엄까지
 *                연간으로 바꿔 '준비 중'으로 막는다. 새로 깐 앱은 코드 푸시를 받아도 첫 실행은 빌드에 든 코드로 뜬다.
 */
export const REVENUECAT = {
  ios: 'appl_yxQuCJzryXlufZMGjgNgRDnTgbq',
  android: 'goog_qfcJtwftsMjdCIVOxkemNWYOKnP',
  entitlement: 'pro',
  yearlyOffering: 'yearly',
} as const;

interface OfferingLike<T> { availablePackages: T[] }

/** 가격표에 쓸 패키지 — 기본 가격표(current)에 "yearly" 가격표를 더한다. 기본 가격표가 비었으면 지금처럼 빈 목록(가격 준비 중) */
export function pickPackages<T extends { product: { identifier: string } }>(
  off: { current: OfferingLike<T> | null; all?: Record<string, OfferingLike<T>> },
): T[] {
  const base = off.current?.availablePackages ?? [];
  if (!base.length) return [];
  const have = new Set(base.map((k) => k.product.identifier));
  const yearly = off.all?.[REVENUECAT.yearlyOffering]?.availablePackages ?? [];
  return [...base, ...yearly.filter((k) => !have.has(k.product.identifier))];
}
