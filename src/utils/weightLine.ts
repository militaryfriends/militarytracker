/**
 * 진행 그래프의 '실제 체중' 선. 앱은 체중 기록을 최근 30개만 들고 있어(services/session.ts WEIGHTS_KEEP),
 * 매일 재는 사람은 한 달만 지나도 시작점에서 한 달 전까지가 없던 직선으로 이어졌다(12/30).
 * 체크인은 전부 있으니 그때 적은 체중을 사이에 넣는다. 가까이에 체중 기록이 있으면 같은 체중이라 넣지 않는다.
 */
export interface LinePoint { m: number; kg: number }
/** 하루 반(개월로) */
const NEAR = 1.5 / 30.44;
export function weightLine(startKg: number, weights: readonly LinePoint[], checkins: readonly LinePoint[]): LinePoint[] {
  const extra = checkins.filter((c) => c.m > 0 && !weights.some((w) => Math.abs(w.m - c.m) < NEAR));
  return [{ m: 0, kg: startKg }, ...[...weights, ...extra].sort((a, b) => a.m - b.m)];
}
