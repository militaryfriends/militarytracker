/** 바뀐 그 자리에 붙는 까닭 한 줄과 되돌리기(12/30 케어) — 운동 탭 · 식단 탭. 규칙은 utils/careLog.ts */
import { WHY_FOOD, WHY_KIT, WHY_SKIP } from '../data/careTalk';
import { t, tr } from '../i18n';
import { canUndoFood, canUndoSwap, undoFood, undoSwap, undoToday } from '../services/careNow';
import { useAppStore } from '../stores/appStore';
import type { DietPlan } from '../types';
import { nameOf, rowLine, todayLine, withGa } from '../utils/careLine';
import { normLog, swapNow, whyNow } from '../utils/careLog';
import { eunNeunOf } from '../utils/josa';
import { avoidOf, leftOut } from '../utils/myPlan';
import { doneToday } from '../utils/stats';
import type { FitResult } from '../utils/todayFit';
import { useCareDay } from './useCareDay';
import { useTodayDay } from './useTodayDay';

export interface Why { text: string; undo?: () => void }
export function useTodayWhy(idx: number, ids: readonly string[], fit: FitResult & { today: { mins: number | null } }): { lines: Why[]; row: (id: string, from?: string) => string | null } {
  const log = useAppStore((s) => s.careLog);
  const care = useAppStore((s) => s.care);
  const logs = useAppStore((s) => s.logs);
  const busy = useAppStore((s) => !!s.session);
  const day = useCareDay();
  const today = useTodayDay().idx;
  const w = idx === today && !doneToday(logs) ? whyNow(log, care, day) : null;
  const text = w ? todayLine(w, fit, fit.today.mins) : null;
  const sw = swapNow(log, day, idx, ids);
  const lines: Why[] = [];
  if (text) lines.push({ text, ...(busy ? {} : { undo: undoToday }) });
  if (sw) {
    lines.push({
      text: sw.w.kind === 'skip' ? t(WHY_SKIP, { ex: nameOf(Object.values(sw.from)[0]) }) : t(WHY_KIT, withGa('k', sw.w.word ?? '')),
      ...(!busy && canUndoSwap(sw.w) ? { undo: undoSwap } : {}),
    });
  }
  return { lines, row: (id, from) => (from ? rowLine(w, from) ?? `← ${nameOf(from)}` : sw?.from[id] ? `← ${nameOf(sw.from[id])}` : null) };
}

/** 내 식단에서 그 음식이 정말 빠졌을 때만 */
export function useFoodWhy(diet: DietPlan | null): Why | null {
  const raw = useAppStore((s) => s.careLog);
  useAppStore((s) => s.profile?.allergy);
  const day = useCareDay();
  const w = normLog(raw).food;
  if (!w || w.on !== day || !diet) return null;
  const avoid = avoidOf(w.words.join(', '));
  if (!diet.meals.some((m) => leftOut(m.m, avoid))) return null;
  const said = w.words.map(tr).join(', ');
  return { text: t(WHY_FOOD, { w: said, v: eunNeunOf(said) }), ...(canUndoFood() ? { undo: undoFood } : {}) };
}
