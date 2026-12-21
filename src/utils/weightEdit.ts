import type { WeightRecord } from '../types';

/**
 * 체중 기록 한 건 고치기 · 지우기(몸8, 12/21 7회차 B2) — 기기 목록에서 같은 기록을 찾아 바꾼다.
 * 같은 기록 = id 가 같거나(서버 · local- 둘 다), id 가 없으면 createdAt 이 같은 것. 다른 기록은 그대로 둔다.
 * kg 가 null 이면 지운다. 찾지 못하면 목록을 그대로 돌려준다.
 */
export function sameWeight(a: WeightRecord, b: WeightRecord): boolean {
  if (a.id && b.id) return a.id === b.id;
  return !!a.createdAt && a.createdAt === b.createdAt && a.userId === b.userId;
}

export function applyWeightEdit(ws: readonly WeightRecord[], target: WeightRecord, kg: number | null): WeightRecord[] {
  if (!ws.some((w) => sameWeight(w, target))) return ws.slice();
  if (kg == null) return ws.filter((w) => !sameWeight(w, target));
  return ws.map((w) => (sameWeight(w, target) ? { ...w, kg } : w));
}

/** 서버에 아직 안 올라간 기록(오프라인에서 적음) — 고치면 기기 값만 바꾸고, 다음에 올릴 때 바뀐 값이 올라간다 */
export const isLocalWeight = (w: WeightRecord): boolean => !w.id || w.id.startsWith('local-');
