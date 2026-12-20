/**
 * 운동 탭 › 그날 루틴 순서 바꾸기(12/20 대표). 종목 더하기 · 빼기는 planAddons.ts 의 addExercise · removeExercise(12/18).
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
