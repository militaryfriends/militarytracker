/**
 * 오늘 할 날(12/28 대표: "각 탭이 모두 유기적으로 연결 되어야하는데") — 오늘 · 운동 · 코치가 같은 날을 말하게 하는 한 곳.
 * 예전엔 오늘 탭과 운동 탭이 고른 날을 따로 들고 있었고 코치는 늘 다음 차례만 봐서, 하체로 바꾼 날에도 코치가 가슴 이야기를 했다.
 *
 * 순서: 하는 중인 운동의 날 → 오늘 고른 날 → 다음 차례.
 * 고른 날은 지우러 다니지 않고 볼 때마다 아직 맞는지 본다. 운동을 끝냈거나 · 플랜이 바뀌었거나 · 날이 바뀌면(운동 조절과 같은 새벽 4시) 저절로 풀린다.
 * 계정이 바뀌면 appStore 가 비운다.
 */
import { CARDIO_DAY_IDX } from '../data/cardio';
import type { Plan, WorkoutLog } from '../types';
import { ptNext, type PtPick } from './pt';
import { nextDayIdx } from './stats';

export interface PickedDay {
  idx: number;
  /** 고른 날짜(careDay) */
  on: string;
  /** 고를 때의 플랜 */
  plan: string;
  /** 고를 때의 마지막 운동 */
  after: string;
}

/** 어느 플랜인가 — 종목을 넣고 빼는 것은 같은 플랜이다(오늘 할 날을 고치는 중에 고른 날이 풀리지 않게) */
export const planKey = (plan: Plan | null): string =>
  (plan ? JSON.stringify([plan.routineId ?? '', plan.planSrc, plan.days.map((d) => d.name)]) : '');

/** 마지막 운동의 시각. 유산소는 뺀다: 하체를 골라 두고 먼저 걸었다고 고른 날이 풀리지 않게 */
const lastWorkout = (logs: readonly WorkoutLog[]): string =>
  logs.reduce((a, l) => (l.dayIdx !== CARDIO_DAY_IDX && (l.createdAt ?? '') > a ? l.createdAt : a), '');

const canDo = (plan: Plan, idx: number): boolean => (plan.days[idx]?.ids?.length ?? 0) > 0;

/** 다음 차례 — smart 면 PT 에서 한 부위를 피해 고른다(utils/pt.ts, 프리미엄). 아니면 루틴 순서 그대로 */
export function nextOf(plan: Plan | null, logs: WorkoutLog[], today: string, smart = false): PtPick {
  const base = nextDayIdx(logs, plan);
  return smart && plan?.days.length ? ptNext(plan, logs, base, today) : { idx: base, why: null, parts: [], date: null };
}

/** 날을 고른다 — 다음 차례를 도로 고르면 고른 것이 없는 것과 같다 */
export function pickDayOf(idx: number | null, plan: Plan | null, logs: WorkoutLog[], today: string, smart = false): PickedDay | null {
  if (idx === null || !plan || !canDo(plan, idx) || idx === nextOf(plan, logs, today, smart).idx) return null;
  return { idx, on: today, plan: planKey(plan), after: lastWorkout(logs) };
}

export interface TodayDay {
  idx: number;
  /** 다음 차례가 아닌 다른 날을 하기로 했다 */
  other: boolean;
}

export function todayDayOf(
  { plan, logs, pickedDay, session, ptSmart }: {
    plan: Plan | null; logs: WorkoutLog[]; pickedDay?: PickedDay | null; session?: { dayIdx: number; dayName: string } | null;
    /** PT 에 맞춰 다음 차례를 고르나(프리미엄) */
    ptSmart?: boolean;
  },
  today: string,
): TodayDay {
  const next = nextOf(plan, logs, today, ptSmart).idx;
  if (!plan) return { idx: next, other: false };
  // 운동 탭에서 다른 날을 시작하고 잠깐 접어 둔 동안에도 모든 탭이 그 날을 말한다. 플랜 밖 운동(−1)은 해당 없다
  if (session && plan.days[session.dayIdx]?.name === session.dayName) return { idx: session.dayIdx, other: session.dayIdx !== next };
  const p = pickedDay;
  if (p && p.on === today && canDo(plan, p.idx) && p.plan === planKey(plan) && p.after === lastWorkout(logs)) {
    return { idx: p.idx, other: p.idx !== next };
  }
  return { idx: next, other: false };
}
