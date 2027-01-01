/** 유산소 기록 저장(utils/cardioFit.ts). 값은 첫 종목 칸의 cardio 에 — 규칙이 안쪽 칸은 보지 않아 서버 배포 없이 된다(PT 와 같다) */
import { CARDIO_DAY_IDX, cardioName, type CardioRoutine, type CardioStep, type CardioVals } from '../data/cardio';
import { useAppStore } from '../stores/appStore';
import type { WorkoutLog } from '../types';
import { persistLog } from './sync';
import { localDate, saveWorkoutLog } from './workoutService';

export const bareSteps = (steps: readonly CardioStep[]): CardioVals[] => steps.map(({ set: _set, ...v }) => v);

/** at = 기록의 createdAt(힘들었는지를 나중에 덧붙일 때 찾는다) */
export async function saveCardio(o: { uid: string; c: CardioRoutine; steps: readonly CardioStep[]; sec: number }): Promise<{ saved: boolean; at: string }> {
  const at = new Date().toISOString();
  const saved = await persistLog(o.uid, {
    userId: o.uid,
    date: localDate(new Date(Date.now() - o.sec * 1000)),
    dayIdx: CARDIO_DAY_IDX,
    dayName: cardioName(o.c, o.steps).slice(0, 40),
    exercises: [{ id: o.c.id, sets: 1, volume: 0, cardio: { steps: bareSteps(o.steps) } }],
    totalSets: 0,
    totalVolume: 0,
    durationSec: o.sec,
    createdAt: at,
  });
  return { saved, at };
}

/** 얼마나 힘들었는지 덧붙인다 — 같은 기록을 덮어쓴다. 못 올려도 화면은 바뀌고, 아직 안 올라간 기록이면 대기열의 것을 바꾼다 */
export async function feelCardio(uid: string, at: string, hard: 1 | 2 | 3): Promise<void> {
  const st = useAppStore.getState();
  const was = st.logs.find((l) => l.createdAt === at);
  if (!was) return;
  const { id, ...rest } = was;
  const log: Omit<WorkoutLog, 'id'> = { ...rest, exercises: rest.exercises.map((x, i) => (i === 0 && x.cardio ? { ...x, cardio: { ...x.cardio, hard } } : x)) };
  st.addLog({ ...log, id });
  if (id?.startsWith('local-')) { await persistLog(uid, log); return; }
  await saveWorkoutLog(log).catch(() => {});
}
