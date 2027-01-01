/** 유산소를 보여 주는 화면들이 함께 쓰는 것 — 추천 · 그날 할 것 · 넣을 값이 어디서나 같게(오늘 탭 · 운동 탭 · 운동 끝 화면 · 유산소 화면) */
import { useMemo } from 'react';
import { cardioById, type CardioRoutine } from '../data/cardio';
import type { Joint } from '../data/joints';
import { useAppStore } from '../stores/appStore';
import { cardioDayOf, type DayCardio } from '../utils/cardioDay';
import { cardioFit, type CardioFit } from '../utils/cardioFit';
import { cardioRec, type CardioRec } from '../utils/cardioRec';
import { useEntitlement } from './useEntitlement';
import { useToday } from './useToday';

/** 감량 회원에게 권하는 유산소. pain 을 안 주면 켜 둔 아픈 곳 */
export function useCardioRec(pain?: readonly Joint[]): CardioRec | null {
  const profile = useAppStore((s) => s.profile);
  const project = useAppStore((s) => s.project);
  const care = useAppStore((s) => s.care.pain);
  const pick = useAppStore((s) => s.cardioPick);
  const sore = pain ?? care;
  // 프로젝트의 단계(감량 → 린매스업)는 날짜로 바뀐다
  const today = useToday();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => cardioRec(profile, project, sore, pick), [profile, project, sore, pick, today]);
}

/** 유산소 하나에 넣을 값을 정하는 함수 */
function useFitter(rec: CardioRec | null, pain?: readonly Joint[]): (c: CardioRoutine) => CardioFit {
  const logs = useAppStore((s) => s.logs);
  const vals = useAppStore((s) => s.cardioVals);
  const p = useAppStore((s) => s.profile);
  const care = useAppStore((s) => s.care.pain);
  const { can } = useEntitlement();
  // 날이 바뀌면 다시 셈한다(오래 쉰 것)
  const today = useToday();
  const smart = !!rec && can('routine_reco');
  const sore = pain ?? care;
  return useMemo(() => (c) => cardioFit({ c, logs, mine: vals[c.id], smart, p, pain: sore, now: Date.now() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [logs, vals, smart, p, sore, today]);
}

export interface DayRow extends DayCardio { c: CardioRoutine; fit: CardioFit }
/** 그날 할 유산소와 값 */
export function useDayCardio(idx: number, rec: CardioRec | null, pain?: readonly Joint[]): DayRow[] {
  const plan = useAppStore((s) => s.plan);
  const fitOf = useFitter(rec, pain);
  return useMemo(() => cardioDayOf(plan, idx, rec).flatMap((x) => {
    const c = cardioById(x.id);
    return c ? [{ ...x, c, fit: fitOf(c) }] : [];
  }), [plan, idx, rec, fitOf]);
}
/** 유산소 하나의 값 */
export function useCardioFit(c: CardioRoutine | undefined, rec: CardioRec | null): CardioFit | null {
  const fitOf = useFitter(rec);
  return useMemo(() => (c ? fitOf(c) : null), [c, fitOf]);
}
