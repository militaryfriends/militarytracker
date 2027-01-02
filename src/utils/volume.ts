/**
 * 세트 수 · 주간 볼륨을 회원마다 맞추기(2027-01-03 대표 "고정 3세트가 아니라 개인화시켜서 최적의 세트수와 볼륨수로").
 *
 * 예전에는 종목 표의 세트 수를 경력에 따라 하나 줄이거나 늘렸을 뿐이라, 주 2일 하는 사람과 6일 하는 사람의 한 종목 세트가 같았다.
 * 이제는 부위마다 '이 회원의 일주일 목표 세트'를 먼저 정하고, 루틴 전체를 한 바퀴 돌았을 때 그만큼 되게 종목마다 나눈다.
 *
 * 일주일 목표(weekTarget)
 *  · 출발점은 경력이다: 입문 8 · 중급 12 · 상급 16세트. ACSM 2026 은 근육을 키울 때 부위마다 일주일 10세트쯤을 권하고,
 *    운동해 온 젊은 남성은 12~20세트가 가장 알맞았다(Baz-Valle 등 2022). 입문은 동작을 익히는 때라 그보다 적게 시작한다
 *  · 목표: 늘리는 중이면 +2, 빼는 중이면 −2(먹는 것이 줄면 회복도 준다), 지키는 중이면 −3, 습관 만들기는 6~8
 *  · 60세부터 −2 · 더 키우고 싶다고 고른 부위 +4
 *  · 등 · 하체는 여러 근육이 묶여 있어 1.25배, 어깨 0.9배, 팔 0.7배 · 복근 0.6배(큰 종목에서 함께 쓰인다)
 *  경력별 출발점 밖의 더하기 · 빼기 · 배수는 우리 규칙이다(계산 근거 화면에 그렇게 적는다).
 *
 * 나누기(tuneSets)
 *  · 회원이 직접 정한 세트 수(PlanDay.sets)는 건드리지 않고, 그만큼을 이미 한 것으로 센다
 *  · 모자란 부위는 적게 하던 종목부터 한 세트씩, 목표를 30% 넘게 웃도는 부위는 많이 하던 종목부터 한 세트씩.
 *    한 종목 2~5세트(그날 첫 큰 종목은 3세트부터), 하루 시간은 원래보다 10분(또는 25%)까지만 길어진다
 *  · 세는 법은 점검 화면과 같다(planCheck: 함께 쓰는 근육은 절반)
 *
 * 내 기록에 맞추기
 *  · 최근에 늘 정해진 것보다 덜(더) 했으면 그만큼으로 — 하지 않을 세트를 적어 두지 않는다
 *  · 세 번 같은 무게 · 같은 횟수에 머물렀으면 한 세트 더(빼는 중이 아닐 때), 두 번 이어서 떨어졌으면 한 세트 덜
 *
 * 언제: 새 루틴을 넣을 때 · 조건(경력 · 목표 · 부위 · 나이)이 바뀔 때 · 일주일에 한 번(services/volumeNow.ts). 운동하는 중에는 바꾸지 않는다.
 * 직접 만든 루틴(ownRoutine)은 회원이 본 세트 수 그대로 두고, 점검 화면에서 누를 때만 맞춘다.
 * 순수 함수만 둔다.
 */
import { exById, PART_ORDER, type Exercise, type Part } from '../data/exercises';
import { isBig } from '../data/joints';
import type { FocusPart, Plan, PlanDay, UserProfile, WorkoutLog } from '../types';
import { isOwn } from './ownRoutine';
import { helpersOf } from './planCheck';
import { daySets, prescription, sessionSeconds, type Lv } from './prescription';

export type Aim = 'gain' | 'cut' | 'keep' | 'habit';
export interface VolumeCtx {
  level: Lv;
  aim: Aim;
  age: number | null;
  focus: readonly FocusPart[];
  restPrefs?: unknown;
  /** 가볍게 하기로 한 날들 — 그날 줄인 세트를 버릇으로 읽지 않는다 */
  lightDays?: readonly string[];
}

const START: Record<Lv, number> = { 1: 8, 2: 12, 3: 16 };
const SCALE: Partial<Record<Part, number>> = { back: 1.25, legs: 1.25, shoulders: 0.9, biceps: 0.7, triceps: 0.7, abs: 0.6 };
const FOCUS_OF: Record<FocusPart, readonly Part[]> = { chest: ['chest'], back: ['back'], shoulders: ['shoulders'], arms: ['biceps', 'triceps'], abs: ['abs'], legs: ['legs'] };
const WIDE: ReadonlySet<Part> = new Set<Part>(['back', 'legs']);
/** 한 종목 · 하루 한 부위의 세트 범위 */
const MIN_EX = 2;
const capEx = (e: Exercise): number => (isBig(e.id) ? 5 : 4);
const capDay = (p: Part): number => (WIDE.has(p) ? 14 : 10);
/** 세트를 더해 하루가 이보다 길어지지 않게(분) */
const capMin = (c: VolumeCtx): number => (c.aim === 'habit' ? 45 : c.level === 1 ? 60 : c.level === 2 ? 75 : 90);
/** 늘리더라도 원래 걸리던 시간에서 이만큼까지만 — 갑자기 15분씩 길어지면 못 지킨다 */
const roomOf = (sec: number): number => Math.max(sec + 600, sec * 1.25);
/** 목표보다 이만큼까지는 넘어도 그대로 둔다 — 더 많이 한다고 해로운 것이 아니라 회복할 수 있느냐의 문제라, 조금 넘는 것은 줄이지 않는다 */
const roof = (goal: number): number => Math.max(goal + 2, goal * 1.3);

/** 회원 정보 → 세트를 정하는 조건. phase = 진행 중인 프로젝트의 지금 단계 */
export function volumeCtx(p: Pick<UserProfile, 'level' | 'goal' | 'strategy' | 'age' | 'focus'> | null | undefined, phase?: 'cut' | 'gain' | 'keep' | null, more: Pick<VolumeCtx, 'restPrefs' | 'lightDays'> = {}): VolumeCtx {
  const age = Number(p?.age);
  const aim: Aim = p?.goal === 'habit' ? 'habit'
    : phase ?? (p?.strategy === 'leanmass' || p?.strategy === 'bulk' ? 'gain' : p?.strategy === 'cut' || p?.strategy === 'cut_fast' ? 'cut' : p?.goal === 'cut' ? 'cut' : 'gain');
  return { level: (p?.level ?? 2) as Lv, aim, age: Number.isFinite(age) && age > 0 ? age : null, focus: p?.focus ?? [], ...more };
}

/** 이 회원이 이 부위에 일주일 동안 할 세트(함께 쓰는 몫까지 센 수) */
export function weekTarget(part: Part, c: VolumeCtx): number {
  const start = START[c.level];
  const byAim = c.aim === 'habit' ? Math.min(start, 6 + c.level) - start : c.level === 1 ? (c.aim === 'keep' ? -1 : 0) : c.aim === 'gain' ? 2 : c.aim === 'cut' ? -2 : -3;
  const old = c.age != null && c.age >= 60 ? -2 : 0;
  const more = c.focus.some((f) => FOCUS_OF[f]?.includes(part)) ? 4 : 0;
  const n = Math.max(5, start + byAim + old) * (SCALE[part] ?? 1) + more;
  return Math.round(Math.min(WIDE.has(part) ? 25 : 20, Math.max(3, n)));
}

// ─── 내 기록에서 읽기 ─────────────────────────────────────────────────────

const DAY = 86_400_000;
const WINDOW = 42;
export type SetWhy = 'less' | 'more' | 'stall' | 'tired';
interface Past { date: string; n: number; top: number; reps: number }

function pastOf(logs: readonly WorkoutLog[], id: string, today: string, light: readonly string[]): Past[] {
  const out: Past[] = [];
  const from = Date.parse(today) - WINDOW * DAY;
  for (const l of [...logs].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    if (out.length >= 3) break;
    if (!(Date.parse(l.date) >= from) || l.date > today || light.includes(l.date)) continue;
    const x = l.exercises.find((y) => y.id === id && y.sets > 0);
    if (!x) continue;
    const d = x.detail ?? [];
    const top = d.length ? Math.max(...d.map((s) => s.w)) : 0;
    out.push({ date: l.date, n: x.sets, top, reps: d.filter((s) => s.w === top).reduce((a, s) => a + s.r, 0) });
  }
  return out;
}

/** 이 종목의 기록이 세트 수를 바꿀 까닭이 되나. base = 앱이 처음 정한 수, now = 지금 적혀 있는 수 */
export function recordSays(logs: readonly WorkoutLog[], id: string, base: number, now: number, today: string, c: VolumeCtx): { why: SetWhy; n?: number } | null {
  const p = pastOf(logs, id, today, c.lightDays ?? []);
  if (p.length < 2) return null;
  const ns = p.map((x) => x.n);
  // 정해진 수(처음 수 · 지금 수) 그대로 한 것은 버릇이 아니라 시킨 대로 한 것이다
  if (Math.max(...ns) < Math.min(base, now)) return { why: 'less', n: Math.max(...ns) };
  if (Math.min(...ns) > Math.max(base, now)) return { why: 'more', n: Math.min(...ns) };
  if (p.length < 3) return null;
  const [a, b, d] = p; // 최근부터
  const down = (x: Past, y: Past) => x.top < y.top || (x.top === y.top && x.reps < y.reps && x.n >= y.n);
  if (a.reps > 0 && down(a, b) && down(b, d)) return { why: 'tired' };
  if (a.reps > 0 && a.top === b.top && b.top === d.top && a.reps <= d.reps && b.reps <= d.reps) return { why: 'stall' };
  return null;
}

// ─── 나누기 ───────────────────────────────────────────────────────────────

interface Row { day: number; id: string; e: Exercise; n: number; min: number; max: number; fixed: boolean }
type Totals = Record<Part, number>;

function totals(rows: readonly Row[]): Totals {
  const t = Object.fromEntries(PART_ORDER.map((p) => [p, 0])) as Totals;
  for (const r of rows) {
    if (r.e.part in t) t[r.e.part] += r.n;
    for (const h of helpersOf(r.e)) t[h] += r.n / 2;
  }
  return t;
}

/** 루틴의 부위별 일주일 세트와 이 회원의 목표 — 코치와 점검 화면이 같이 쓴다 */
export interface WeekVolume { part: Part; sets: number; goal: number }
export function weekVolume(plan: Pick<Plan, 'days'>, c: VolumeCtx): WeekVolume[] {
  const t = totals(rowsOf(plan, c, (d) => daySets(d) ?? {}));
  return PART_ORDER.map((part) => ({ part, sets: t[part], goal: weekTarget(part, c) }));
}

const rowsOf = (plan: Pick<Plan, 'days'>, c: VolumeCtx, have: (d: PlanDay) => Readonly<Record<string, number>>): Row[] =>
  plan.days.flatMap((d, day) => d.ids.flatMap((id): Row[] => {
    const e = exById(id);
    if (!e || e.part === 'warm') return [];
    const own = d.sets?.[id];
    // 그날의 첫 큰 종목은 중급부터 3세트 아래로 내리지 않는다 — 가장 힘이 있을 때 하는 중심 종목이다
    const lead = c.level > 1 && isBig(id) && !d.ids.slice(0, d.ids.indexOf(id)).some((x) => exById(x)?.part !== 'warm');
    return [{ day, id, e, n: own ?? have(d)[id] ?? prescription(e, c.level).sets, min: lead ? 3 : MIN_EX, max: capEx(e), fixed: own !== undefined }];
  }));

/**
 * 세트 수를 맞춘 루틴. 바뀐 것이 없으면 들어온 것을 그대로 돌려준다.
 * key 를 주면 맞춘 때를 첫 날에 적는다(tuneKey).
 */
export function tuneSets(plan: Plan, c: VolumeCtx, logs: readonly WorkoutLog[] = [], today = '', key?: string): Plan {
  // 처음 정한 수에서 다시 시작한다 — 지난주에 맞춘 것 위에 또 더하면 매주 늘어난다
  const rows = rowsOf(plan, c, () => ({}));
  const secs = plan.days.map((d, day) => sessionSeconds(rows.filter((r) => r.day === day).map((r) => r.e), c.level, c.restPrefs, Object.fromEntries(rows.filter((r) => r.day === day).map((r) => [r.id, r.n]))));
  const secOf = (r: Row) => sessionSeconds([r.e], c.level, c.restPrefs, { [r.id]: 1 });
  const nudge: { r: Row; d: 1 | -1 }[] = [];
  const put = (r: Row, n: number) => { secs[r.day] += (n - r.n) * secOf(r); r.n = n; };
  if (today) {
    for (const r of rows) {
      if (r.fixed) continue;
      const says = recordSays(logs, r.id, r.n, plan.days[r.day].auto?.[r.id] ?? r.n, today, c);
      if (!says) continue;
      // 늘 그만큼 하던 종목은 그 수로 못 박고 나머지로 부위의 목표를 채운다
      if (says.n) { put(r, Math.min(6, Math.max(1, says.n))); r.fixed = true; } else if (says.why === 'tired') nudge.push({ r, d: -1 });
      else if (c.aim !== 'cut') nudge.push({ r, d: 1 });
    }
  }
  const goal = Object.fromEntries(PART_ORDER.map((p) => [p, weekTarget(p, c)])) as Totals;
  const own = (day: number, p: Part) => rows.filter((r) => r.day === day && r.e.part === p).reduce((a, r) => a + r.n, 0);
  const capSec = secs.map((s) => Math.min(capMin(c) * 60, roomOf(s)));
  const rank = (r: Row) => r.n + (isBig(r.id) ? 0 : 0.5) + rows.indexOf(r) * 0.001;
  const stuck = new Set<Part>();
  for (let k = 0; k < 120; k++) {
    const t = totals(rows);
    const need = PART_ORDER.filter((p) => !stuck.has(p) && goal[p] - t[p] >= 1).sort((a, b) => t[a] / goal[a] - t[b] / goal[b])[0];
    if (!need) break;
    const r = rows.filter((x) => x.e.part === need && !x.fixed && x.n < x.max && own(x.day, need) < capDay(need) && secs[x.day] + secOf(x) <= capSec[x.day]).sort((a, b) => rank(a) - rank(b))[0];
    if (r) put(r, r.n + 1); else stuck.add(need);
  }
  stuck.clear();
  for (let k = 0; k < 120; k++) {
    const t = totals(rows);
    const over = PART_ORDER.filter((p) => !stuck.has(p) && t[p] > roof(goal[p])).sort((a, b) => t[b] / goal[b] - t[a] / goal[a])[0];
    if (!over) break;
    const r = rows.filter((x) => x.e.part === over && !x.fixed && x.n > x.min).sort((a, b) => rank(b) - rank(a))[0];
    if (r) put(r, r.n - 1); else stuck.add(over);
  }
  for (const { r, d } of nudge) if (d > 0 ? r.n < r.max && secs[r.day] + secOf(r) <= capSec[r.day] : r.n > r.min) put(r, r.n + d);

  let changed = false;
  const days = plan.days.map((d, day): PlanDay => {
    const auto = Object.fromEntries(rows.filter((r) => r.day === day && d.sets?.[r.id] === undefined).map((r) => [r.id, r.n]));
    const tuned = day === 0 ? key ?? d.tuned : undefined;
    if (same(d.auto, auto) && d.tuned === tuned) return d;
    changed = true;
    const { auto: _a, tuned: _t, ...rest } = d;
    return { ...rest, ...(Object.keys(auto).length ? { auto } : {}), ...(tuned ? { tuned } : {}) };
  });
  return changed ? { ...plan, days } : plan;
}
const same = (a: Readonly<Record<string, number>> = {}, b: Readonly<Record<string, number>> = {}): boolean => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => a[x] === b[x]);
};

/** 세트 수가 달라지는 종목들 — 누르기 전에 무엇이 바뀌는지 보인다(점검 화면) */
export interface SetMove { day: number; id: string; from: number; to: number }
export function setMoves(before: Pick<Plan, 'days'>, after: Pick<Plan, 'days'>, lv: Lv): SetMove[] {
  return before.days.flatMap((d, day) => d.ids.flatMap((id): SetMove[] => {
    const e = exById(id);
    if (!e || e.part === 'warm') return [];
    const from = prescription(e, lv, daySets(d)).sets, to = prescription(e, lv, daySets(after.days[day])).sets;
    return from === to ? [] : [{ day, id, from, to }];
  }));
}

/** 지난 월요일(그 주의 이름) */
export function weekOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}
/** 이 조건으로 이번 주에 맞췄나 — 다르면 다시 맞춘다 */
export const tuneKey = (plan: Pick<Plan, 'days'>, c: VolumeCtx, today: string): string =>
  [weekOf(today), c.level, c.aim, c.age != null && c.age >= 60 ? 'o' : '', [...c.focus].sort().join('+'), plan.days.length].join('|');
/** 지금 맞출 때인가. 직접 만든 루틴은 회원이 정한 수 그대로 둔다(점검 화면에서 누를 때만) */
export const tuneDue = (plan: Plan | null | undefined, c: VolumeCtx, today: string): plan is Plan =>
  !!plan?.days.length && !isOwn(plan) && plan.days[0].tuned !== tuneKey(plan, c, today);

/**
 * 루틴을 고치는 중에 새로 들어온 종목만 세트를 채운다 — 하나 넣었다고 다른 종목의 세트가 눈앞에서 바뀌면 안 된다.
 * 그 부위에 남은 몫을 그날 하는 만큼 나눠 2~4세트.
 */
export function fillAuto(plan: Plan, c: VolumeCtx): Plan {
  if (!plan.days.some((d) => d.auto)) return plan;
  let next = plan;
  plan.days.forEach((d, i) => {
    const miss = d.ids.filter((id) => d.sets?.[id] === undefined && d.auto?.[id] === undefined && exById(id) && exById(id)!.part !== 'warm');
    if (!miss.length) return;
    const auto = { ...d.auto };
    for (const id of miss) {
      const e = exById(id)!;
      const now = totals(rowsOf({ days: next.days.map((x, k) => (k === i ? { ...x, ids: x.ids.filter((y) => y in auto || x.sets?.[y] !== undefined), auto } : x)) }, c, (x) => daySets(x) ?? {}));
      const left = Math.round(weekTarget(e.part, c) - (now[e.part] ?? 0));
      auto[id] = Math.min(isBig(id) ? 4 : 3, Math.max(MIN_EX, left));
    }
    next = { ...next, days: next.days.map((x, k) => (k === i ? { ...x, auto } : x)) };
  });
  return next;
}
