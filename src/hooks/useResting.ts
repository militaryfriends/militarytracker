/** 지금 쉬어 가는 중인가(12/30 케어) — 날이 바뀌면 저절로 풀린다. 규칙은 utils/restDays.ts */
import { useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { lastRest, restNow, type Rest } from '../utils/restDays';
import { useCareDay } from './useCareDay';

/** 쉬는 중이거나 쉬고 와서 아직 운동하지 않은 그 쉬기 — 결석 알림이 쉬자마자 울리지 않게 */
export function useLastRest(): Rest | null {
  const rests = useAppStore((s) => s.careLog?.rests);
  const lastAt = useAppStore((s) => s.logs[0]?.createdAt ?? null);
  return useMemo(() => lastRest(rests ?? [], lastAt), [rests, lastAt]);
}
export function useResting(): Rest | null {
  const rests = useAppStore((s) => s.careLog?.rests);
  const lastAt = useAppStore((s) => s.logs[0]?.createdAt ?? null);
  const day = useCareDay();
  return useMemo(() => restNow(rests ?? [], day, lastAt), [rests, day, lastAt]);
}
