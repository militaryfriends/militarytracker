/**
 * 운동 탭 › 그날 루틴 순서 바꾸기(12/20 대표). 종목 더하기 · 빼기는 planAddons.ts 의 addExercise · removeExercise(12/18).
 * 늘 새 객체를 돌려준다 — 바뀐 게 없으면 들어온 plan 을 그대로.
 */
import { exById, type Part } from '../data/exercises';
import type { Plan, PlanDay } from '../types';
import { cleanAim } from './aim';
import { clampSets } from './prescription';

function withDay(plan: Plan, dayIdx: number, fn: (d: PlanDay) => PlanDay | null): Plan {
  const d = plan.days[dayIdx];
  if (!d) return plan;
  const next = fn(d);
  if (!next || next === d) return plan;
  return { ...plan, days: plan.days.map((x, i) => (i === dayIdx ? next : x)) };
}

/** 종목을 바꿔도 세트 수는 그 자리에 남는다. 정한 것이 없으면 아무것도 더하지 않는다. 무게 · 횟수는 종목이 다르면 맞지 않아 지운다 */
const moveSets = ({ sets, auto, aim, ...d }: PlanDay, out: string, into: string): PlanDay => {
  const move = (x?: Record<string, number>) => {
    if (!x || !(out in x)) return x;
    const { [out]: n, ...rest } = x;
    return { ...rest, [into]: n };
  };
  const { [out]: _gone, ...left } = aim ?? {};
  return { ...d, ...(sets ? { sets: move(sets) } : {}), ...(auto ? { auto: move(auto) } : {}), ...(Object.keys(left).length ? { aim: left } : {}) };
};

/**
 * 그날 한 종목의 세트 수를 정한다(1/2 회원 의견: 세트 수가 정해져 있고 바꿀 곳을 못 찾겠다). base = 앱이 정한 수.
 * 앱이 정한 수로 돌아가면 적어 둔 것을 지운다. 그러면 레벨을 바꿀 때 추천도 따라 바뀐다.
 */
export function setDaySets(plan: Plan, dayIdx: number, id: string, n: number, base: number): Plan {
  return withDay(plan, dayIdx, (d) => {
    if (!d.ids.includes(id)) return null;
    const v = clampSets(n);
    if ((d.sets?.[id] ?? base) === v) return null;
    const { [id]: _old, ...rest } = d.sets ?? {};
    const sets = v === base ? rest : { ...rest, [id]: v };
    const { sets: _was, ...day } = d;
    return Object.keys(sets).length ? { ...day, sets } : day;
  });
}

/** 그날 한 종목의 무게 · 횟수를 정한다(1/3 대표: 운동할 때 미리 적혀 있으면 편하다). 둘 다 비우면 지운다 */
export function setDayAim(plan: Plan, dayIdx: number, id: string, v: { w?: number; r?: number }, at: string): Plan {
  return withDay(plan, dayIdx, (d) => {
    if (!d.ids.includes(id)) return null;
    const one = cleanAim(v);
    const old = d.aim?.[id];
    if (one ? old?.w === one.w && old?.r === one.r && old?.at === at : !old) return null;
    const { [id]: _old, ...rest } = d.aim ?? {};
    const aim = one ? { ...rest, [id]: { ...one, at } } : rest;
    const { aim: _was, ...day } = d;
    return Object.keys(aim).length ? { ...day, aim } : day;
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

/**
 * 종목 하나를 그 자리에서 다른 종목으로(12/28, 코치가 권한 '○○ 대신 △△') — 붙인 묶음의 종목이면 묶음 목록에서도 바꾼다.
 * 그날에 없는 종목이거나 새 종목이 이미 있으면 그대로. 되돌리기는 둘을 거꾸로 부르면 된다.
 */
export function swapInDay(plan: Plan, dayIdx: number, outId: string, inId: string): Plan {
  return withDay(plan, dayIdx, (d) => {
    if (!d.ids.includes(outId) || d.ids.includes(inId)) return null;
    const sub = (id: string) => (id === outId ? inId : id);
    return { ...moveSets(d, outId, inId), ids: d.ids.map(sub), ...(d.addons ? { addons: d.addons.map((a) => ({ ...a, ids: a.ids.map(sub) })) } : {}) };
  });
}

/**
 * 이 부위 종목을 더 넣기 좋은 날(12/28, 내 몸 '가슴 세트가 가장 적어요' → 종목 넣기) — 그 부위를 가장 많이 하는 날.
 * 하는 날이 없으면 종목이 가장 적은 날. 같으면 오늘부터 가까운 날. 넣을 날이 없으면 −1
 */
export function dayForPart(plan: Plan, part: Part, today: number): number {
  const n = plan.days.length;
  const days = plan.days.map((_, i) => (today + i) % n).filter((i) => plan.days[i]?.ids.length);
  const count = (i: number) => plan.days[i].ids.filter((id) => exById(id)?.part === part).length;
  const most = Math.max(0, ...days.map(count));
  if (most) return days.find((i) => count(i) === most)!;
  const least = Math.min(...days.map((i) => plan.days[i].ids.length));
  return days.find((i) => plan.days[i].ids.length === least) ?? -1;
}
