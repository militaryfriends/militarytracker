/**
 * 운동 탭 › 그날 루틴 직접 고치기(12/20 대표) — 종목 추가 · 빼기 · 순서 바꾸기.
 * 붙인 부위 집중 묶음(addons)의 종목도 ids 안에 같이 있으므로, 빼면 그 묶음 목록에서도 뺀다(다 빠지면 묶음 표시도 지운다).
 * 늘 새 객체를 돌려준다 — 바뀐 게 없으면 들어온 plan 을 그대로.
 */
import type { Plan, PlanDay } from '../types';

function withDay(plan: Plan, dayIdx: number, fn: (d: PlanDay) => PlanDay | null): Plan {
  const d = plan.days[dayIdx];
  if (!d) return plan;
  const next = fn(d);
  if (!next || next === d) return plan;
  return { ...plan, days: plan.days.map((x, i) => (i === dayIdx ? next : x)) };
}

/** 맨 뒤에 넣는다 — 이미 있으면 그대로 */
export function addToDay(plan: Plan, dayIdx: number, id: string): Plan {
  return withDay(plan, dayIdx, (d) => (d.ids.includes(id) ? null : { ...d, ids: [...d.ids, id] }));
}

/** pos 번째를 뺀다 — 하나만 남았으면 못 뺀다(빈 날이 되면 운동을 시작할 수 없다) */
export function removeFromDay(plan: Plan, dayIdx: number, pos: number): Plan {
  return withDay(plan, dayIdx, (d) => {
    if (d.ids.length <= 1 || pos < 0 || pos >= d.ids.length) return null;
    const id = d.ids[pos];
    const ids = d.ids.filter((_, i) => i !== pos);
    const addons = (d.addons ?? [])
      .map((a) => ({ ...a, ids: a.ids.filter((x) => x !== id) }))
      .filter((a) => a.ids.length > 0);
    return { ...d, ids, ...(d.addons ? { addons } : {}) };
  });
}

/** pos 번째를 delta 칸 옮긴다(−1 위로, +1 아래로) */
export function moveInDay(plan: Plan, dayIdx: number, pos: number, delta: number): Plan {
  return withDay(plan, dayIdx, (d) => {
    const to = pos + delta;
    if (!delta || pos < 0 || pos >= d.ids.length || to < 0 || to >= d.ids.length) return null;
    const ids = [...d.ids];
    const [x] = ids.splice(pos, 1);
    ids.splice(to, 0, x);
    return { ...d, ids };
  });
}
