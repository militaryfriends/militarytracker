/** '1.1.3' 같은 버전 비교 — a 가 크면 1, 같으면 0, 작으면 -1. 빈 칸 · 이상한 값은 0 으로 본다 */
export function cmpVersion(a: string, b: string): number {
  const pa = String(a ?? '').trim().split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b ?? '').trim().split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** 관리자가 넣는 버전 칸 — '1.1.3' 꼴만 받는다 */
export const isVersion = (v: string): boolean => /^\d+\.\d+\.\d+$/.test(v.trim());
