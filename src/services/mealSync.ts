/**
 * 먹은 것(meals) 대기열 — 운동 로그의 pendingLogs · flushPendingLogs(sync.ts)와 같은 방식(12/21 검수 S1-3).
 *
 * 오프라인에서 저장하면 Firestore SDK 큐(메모리)에만 남아, 앱을 닫으면 기록이 사라졌다. 그래서 타임아웃 난 저장 · 지우기를
 * 기기(appStore.pendingMeals, AsyncStorage)에 남기고 다음 기회(식단 탭 열 때 · 새로 저장한 뒤)에 다시 올린다.
 * 문서 id 가 사용자+만든 시각(stableDocId)이라 SDK 큐가 먼저 커밋했어도 다시 올리면 같은 문서를 덮을 뿐 중복이 없다.
 */
import { FirestoreError } from 'firebase/firestore';
import { useAppStore } from '../stores/appStore';
import { SaveTimeout } from './workoutService';
import { deleteMeal, writeMeal } from './mealService';
import type { MealRecord } from '../types';

/** 저장이 타임아웃 난 기록을 기기 대기열에 넣는다 */
export function queueMealSave(m: MealRecord): void {
  useAppStore.getState().queueMealOp({ op: 'save', m });
}

/**
 * 한 끼 지우기 — 화면에서는 바로 뺀다.
 * 'done' = 서버에서 지움, 'queued' = 오프라인이라 기기 대기열에 남김(연결되면 지움). 그 밖의 실패는 화면을 되돌리고 던진다.
 */
export async function removeMealEverywhere(m: MealRecord): Promise<'done' | 'queued'> {
  const { removeMeal, addMeal, queueMealOp, dropMealOp } = useAppStore.getState();
  removeMeal(m.createdAt);
  try {
    await deleteMeal(m);
    dropMealOp(m.createdAt);
    return 'done';
  } catch (e) {
    if (e instanceof SaveTimeout) {
      // 저장 대기 중이던 기록이면 그 저장은 지우기로 바뀐다(같은 createdAt 은 하나만 남는다)
      queueMealOp({ op: 'del', m });
      return 'queued';
    }
    addMeal(m);
    throw e;
  }
}

/** 영구 실패 — 다시 해도 같다. 대기열에 두면 뒤의 정상 기록까지 막는다 */
const permanent = (e: unknown) => {
  const code = (e as FirestoreError)?.code;
  return code === 'permission-denied' || code === 'invalid-argument';
};

let flushing = false;

/** 대기 중인 식사 저장 · 지우기를 순서대로 올린다. 오프라인이면 첫 타임아웃에서 멈추고 다음 기회에 */
export async function flushPendingMeals(uid: string): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const mine = useAppStore.getState().pendingMeals.filter((x) => x.m.userId === uid);
    for (const job of mine) {
      const { dropMealOp } = useAppStore.getState();
      try {
        if (job.op === 'save') await writeMeal(job.m);
        else await deleteMeal(job.m);
        dropMealOp(job.m.createdAt);
      } catch (e) {
        if (e instanceof SaveTimeout) break;
        // 지우기의 permission-denied = 서버에 없는 문서(저장이 끝내 안 올라간 기록) — 지운 것과 같다
        if (permanent(e)) {
          if (job.op === 'save') console.warn('[flushPendingMeals] dropped', (e as FirestoreError)?.code);
          dropMealOp(job.m.createdAt);
          continue;
        }
        break; // 그 밖(네트워크 등) — 다음 기회에
      }
    }
  } finally {
    flushing = false;
  }
}

/** syncMeals 에 넘길 대기 표시 — 서버 답에 아직 없는 저장은 남기고, 지우기 대기는 서버 답에서 뺀다 */
export function pendingMealMarks(uid: string): { saves: Set<string>; dels: Set<string> } {
  const mine = useAppStore.getState().pendingMeals.filter((x) => x.m.userId === uid);
  return {
    saves: new Set(mine.filter((x) => x.op === 'save').map((x) => x.m.createdAt)),
    dels: new Set(mine.filter((x) => x.op === 'del').map((x) => x.m.createdAt)),
  };
}
