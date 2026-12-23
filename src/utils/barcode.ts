/**
 * 상품 바코드(GTIN) 다루기(12/24).
 * 카메라는 가끔 한 자리를 잘못 읽는다 — 끝자리(검증 숫자)가 맞는 번호만 받는다.
 * iOS 는 미국식 12자리(UPC-A)를 앞에 0 을 붙인 13자리로 주기도 하고 12자리로 주기도 한다 — 13자리로 맞춘다(식약처 표가 13자리).
 */

/** 검증 숫자가 맞는 8 · 12 · 13 · 14 자리 번호인가 */
export function validGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  let sum = 0;
  // 오른쪽 끝(검증 숫자) 바로 왼쪽부터 3 · 1 · 3 · 1 … 을 곱한다
  for (let i = code.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += (code.charCodeAt(i) - 48) * w;
  return (10 - (sum % 10)) % 10 === code.charCodeAt(code.length - 1) - 48;
}

/** 읽은 값 → 표에서 찾을 번호. 숫자만 남기고 12자리는 13자리로. 검증 숫자가 틀리면 null */
export function normGtin(raw: string): string | null {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (!validGtin(d)) return null;
  return d.length === 12 ? `0${d}` : d;
}
