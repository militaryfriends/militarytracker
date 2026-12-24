/**
 * 스토어(RevenueCat) 오류 이름을 하나로 맞춘다 — 순수 계산.
 * 같은 오류라도 이름이 기기마다 다르다(아이폰 'PRODUCT_ALREADY_PURCHASED' · 안드로이드 'ProductAlreadyPurchasedError').
 * 예전엔 아이폰 이름으로만 찾아 안드로이드에서는 안내와 '이미 구독 중' 처리가 하나도 맞지 않았다(12/25).
 * 숫자 코드(문자열 '6')는 두 기기가 같아 그것으로 찾고, 표에 없으면 온 이름을 그대로 쓴다.
 */
const BY_NUMBER: Record<string, string> = {
  2: 'STORE_PROBLEM',
  3: 'PURCHASE_NOT_ALLOWED',
  4: 'PURCHASE_INVALID',
  5: 'PRODUCT_NOT_AVAILABLE_FOR_PURCHASE',
  6: 'PRODUCT_ALREADY_PURCHASED',
  7: 'RECEIPT_ALREADY_IN_USE',
  10: 'NETWORK_ERROR',
  18: 'INELIGIBLE_ERROR',
  20: 'PAYMENT_PENDING_ERROR',
  23: 'CONFIGURATION_ERROR',
  35: 'OFFLINE_CONNECTION_ERROR',
};

export function storeErrorCode(e: unknown): string {
  const r = (e ?? {}) as { code?: unknown; readableErrorCode?: unknown };
  const known = BY_NUMBER[String(r.code ?? '')];
  if (known) return known;
  return typeof r.readableErrorCode === 'string' ? r.readableErrorCode : '';
}
