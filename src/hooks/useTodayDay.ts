import { useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { careDay } from '../utils/todayFit';
import { todayDayOf, type TodayDay } from '../utils/todayDay';
import { useCareDay } from './useCareDay';

/** 오늘 할 날 — 오늘 · 운동 · 코치가 이것 하나를 본다(utils/todayDay.ts) */
export function useTodayDay(): TodayDay {
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const pickedDay = useAppStore((s) => s.pickedDay);
  const session = useAppStore((s) => s.session);
  const today = useCareDay();
  return useMemo(() => todayDayOf({ plan, logs, pickedDay, session }, today), [plan, logs, pickedDay, session, today]);
}

/** 화면을 그릴 때가 아니라 지금(코치에게 보내는 순간) 볼 때 */
export const todayDayNow = (): TodayDay => todayDayOf(useAppStore.getState(), careDay());
