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

/**
 * 온보딩 · 내 정보에서 다시 넣은 체중이 고칠 오늘 기록(12/22 실기기 S2 — '온보딩 다시 하기'마다 같은 날 체중이 하나씩 쌓였다).
 * 오늘(기기 날짜 = 기록의 date) 기록 중 가장 최근 것이 앱이 남긴 프로필 기록(src 'profile')이면 그 기록을 돌려준다 — 새로 더하지 않고 kg 만 고친다.
 * 그 뒤에 직접 적은 기록 · 건강 앱 기록이 있으면 null(새 기록을 더한다 — 그 기록들은 건드리지 않고, 다시 넣은 체중이 가장 최근이 되게).
 */
export function profileWeightToReplace(ws: readonly WeightRecord[], uid: string, today: string): WeightRecord | null {
  const todays = ws.filter((w) => w.userId === uid && w.date === today);
  if (!todays.length) return null;
  const latest = todays.reduce((a, b) => ((b.createdAt ?? '') > (a.createdAt ?? '') ? b : a));
  return latest.src === 'profile' ? latest : null;
}
