import { useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { careDay } from '../utils/todayFit';
import { nextOf, todayDayOf, type TodayDay } from '../utils/todayDay';
import type { PtPick } from '../utils/pt';
import { daySets, type DaySets } from '../utils/prescription';
import { onlyIds, onlyOf, type TodayOnly } from '../utils/todayOnly';
import { useCareDay } from './useCareDay';

/** 오늘 할 날 — 오늘 · 운동 · 코치가 이것 하나를 본다(utils/todayDay.ts) */
export function useTodayDay(): TodayDay {
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const pickedDay = useAppStore((s) => s.pickedDay);
  const session = useAppStore((s) => s.session);
  const ptSmart = useAppStore((s) => s.ptSmart);
  const today = useCareDay();
  return useMemo(() => todayDayOf({ plan, logs, pickedDay, session, ptSmart }, today), [plan, logs, pickedDay, session, ptSmart, today]);
}

/** 다음 차례와 그 까닭. want: 프리미엄이 아니어도 'PT 에 맞췄으면 어디였나'를 본다(오늘 탭의 안내 한 줄) */
export function useNextPick(want = false): PtPick {
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const ptSmart = useAppStore((s) => s.ptSmart);
  const today = useCareDay();
  return useMemo(() => nextOf(plan, logs, today, ptSmart || want), [plan, logs, today, ptSmart, want]);
}

/** 화면을 그릴 때가 아니라 지금(코치에게 보내는 순간) 볼 때 */
export const todayDayNow = (): TodayDay => todayDayOf(useAppStore.getState(), careDay());

/** 오늘만 바꾼 운동(12/29, utils/todayOnly.ts) — 아직 오늘 것일 때만 */
export function useTodayOnly(): TodayOnly | null {
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const raw = useAppStore((s) => s.todayOnly);
  const today = useCareDay();
  return useMemo(() => onlyOf(raw, { plan, logs, today }), [raw, plan, logs, today]);
}
const NONE: readonly string[] = [];
/** 그 날에 오늘 실제로 할 종목 — 저장된 루틴에 오늘만 바꾼 것을 얹은 것 */
export function useDayIds(idx: number): readonly string[] {
  const plan = useAppStore((s) => s.plan);
  const only = useTodayOnly();
  return useMemo(() => onlyIds(plan?.days[idx]?.ids ?? NONE, idx, only), [plan, idx, only]);
}
/** 그 날의 세트 수 — 회원이 정한 것, 없으면 앱이 맞춘 것(prescription.daySets) */
export const useDaySets = (idx: number): DaySets | undefined => useAppStore((s) => daySets(s.plan?.days[idx]));
export const daySetsNow = (idx: number = todayDayNow().idx): DaySets | undefined => daySets(useAppStore.getState().plan?.days[idx]);
export function dayIdsNow(idx: number = todayDayNow().idx): readonly string[] {
  const s = useAppStore.getState();
  return onlyIds(s.plan?.days[idx]?.ids ?? NONE, idx, onlyOf(s.todayOnly, { plan: s.plan, logs: s.logs, today: careDay() }));
}
