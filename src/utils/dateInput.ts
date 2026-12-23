/**
 * 날짜 칸(YYYY-MM-DD) — 숫자만 눌러도 '-' 가 저절로 들어간다(12/23).
 * 예전엔 숫자 · 기호 키패드에서 '-' 를 두 번 직접 눌러야 했다. 숫자만 남겨 다시 끊으므로 지울 때도 자연스럽다.
 */
export function dashDate(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}
