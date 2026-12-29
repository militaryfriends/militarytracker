/**
 * 오늘만 바꾼 운동(12/29) — "푸시업 오늘 루틴에 추가해줘" 는 저장된 루틴이 아니라 오늘 할 운동만 바꾼다.
 * 오늘 · 운동 · 코치 · 운동 시작이 모두 onlyIds 로 같은 목록을 읽는다. 루틴을 고치는 화면(편집 · 날 보기)은 저장된 루틴 그대로다.
 *
 * 지우러 다니지 않는다. 날이 바뀌거나(운동 조절과 같은 새벽 4시) · 운동을 끝냈거나 · 루틴이 바뀌면 읽을 때 저절로 풀린다(todayDay.ts 와 같은 방식).
 * 목록을 통째로 두지 않고 바꾼 것만 둔다 — 그사이 루틴에서 종목을 더하고 빼도 같이 따라간다. 순수 함수.
 */
import { CARDIO_DAY_IDX } from '../data/cardio';
import { exById } from '../data/exercises';
import type { Plan, WorkoutLog } from '../types';
import { MAX_DAY_EX } from './planAddons';
import { planKey } from './todayDay';

export interface TodayOnly {
  /** 고른 날짜(careDay) · 루틴 · 루틴의 몇 번째 날 · 그때의 마지막 운동 */
  on: string; plan: string; idx: number; after: string;
  add: string[];
  drop: string[];
  /** [뺀 종목, 넣은 종목] — 그 자리에서 바꾼다 */
  swap: [string, string][];
}
export type OnlyChange = Partial<Pick<TodayOnly, 'add' | 'drop' | 'swap'>>;
interface Now { plan: Plan | null; logs: readonly WorkoutLog[]; today: string }

const lastWorkout = (logs: readonly WorkoutLog[]): string =>
  logs.reduce((a, l) => (l.dayIdx !== CARDIO_DAY_IDX && (l.createdAt ?? '') > a ? l.createdAt : a), '');

/** 아직 오늘 것인가 — 아니면 null */
export function onlyOf(raw: TodayOnly | null | undefined, n: Now): TodayOnly | null {
  if (!raw || !n.plan || raw.on !== n.today || raw.plan !== planKey(n.plan) || raw.after !== lastWorkout(n.logs)) return null;
  return n.plan.days[raw.idx] && Array.isArray(raw.add) && Array.isArray(raw.drop) && Array.isArray(raw.swap) ? raw : null;
}

/** 그 날의 종목에 오늘 바꾼 것을 얹는다. 비게 되면 얹지 않는다 */
export function onlyIds(ids: readonly string[], idx: number, only: TodayOnly | null): readonly string[] {
  if (!only || only.idx !== idx) return ids;
  const swap = new Map(only.swap);
  const out: string[] = [];
  const put = (id: string) => { if (exById(id) && !out.includes(id) && out.length < MAX_DAY_EX) out.push(id); };
  for (const id of ids) if (!only.drop.includes(id)) put(swap.get(id) ?? id);
  for (const id of only.add) put(id);
  return out.length ? out : ids;
}

/** 지금 것 위에 한 번 더 바꾼다. 방금 넣은 것을 빼면 넣은 것이 없던 일이 된다 */
export function withOnly(raw: TodayOnly | null | undefined, idx: number, ch: OnlyChange, n: Now): TodayOnly | null {
  if (!n.plan?.days[idx]) return onlyOf(raw, n);
  const was = onlyOf(raw, n);
  const cur = was && was.idx === idx ? was : { on: n.today, plan: planKey(n.plan), idx, after: lastWorkout(n.logs), add: [], drop: [], swap: [] };
  const base = n.plan.days[idx].ids;
  let add = [...cur.add], drop = [...cur.drop], swap = cur.swap.map((x) => [...x] as [string, string]);
  const out = (id: string) => {
    if (add.includes(id)) add = add.filter((x) => x !== id);
    else {
      const from = swap.find(([, to]) => to === id)?.[0];
      if (from) { swap = swap.filter(([f]) => f !== from); drop = [...drop, from]; } else if (base.includes(id) && !drop.includes(id)) drop = [...drop, id];
    }
  };
  (ch.drop ?? []).forEach(out);
  for (const [from, to] of ch.swap ?? []) {
    if (add.includes(from)) add = add.map((x) => (x === from ? to : x));
    else {
      const orig = swap.find(([, x]) => x === from)?.[0] ?? from;
      swap = [...swap.filter(([f]) => f !== orig), ...(orig === to ? [] : [[orig, to] as [string, string]])];
    }
  }
  for (const id of ch.add ?? []) {
    // 오늘 다른 것으로 바꿨던 종목을 다시 넣는다 — 원래 종목은 제자리로, 대신 넣은 것은 그대로 둔다
    const sw = swap.find(([f]) => f === id);
    if (sw) { swap = swap.filter((x) => x !== sw); if (!add.includes(sw[1]) && !base.includes(sw[1])) add = [...add, sw[1]]; continue; }
    if (drop.includes(id)) drop = drop.filter((x) => x !== id);
    else if (!add.includes(id) && !base.includes(id)) add = [...add, id];
  }
  return add.length || drop.length || swap.length ? { ...cur, add, drop, swap } : null;
}
