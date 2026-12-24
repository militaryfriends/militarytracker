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
import type { MealMarks } from '../utils/mealMerge';

/** 저장이 타임아웃 난 기록을 기기 대기열에 넣는다 */
export function queueMealSave(m: MealRecord): void {
  useAppStore.getState().queueMealOp({ op: 'save', m });
}

/** 지금 서버에 지우기를 보내는 중인 끼니 — 그 사이 읽은 서버 답이 지운 끼니를 되살리지 않게(12/25) */
const deleting = new Set<string>();

/**
 * 한 끼 지우기 — 화면에서는 바로 뺀다.
 * 'done' = 서버에서 지움, 'queued' = 오프라인이라 기기 대기열에 남김(연결되면 지움). 그 밖의 실패는 화면을 되돌리고 던진다.
 */
export async function removeMealEverywhere(m: MealRecord): Promise<'done' | 'queued'> {
  const { removeMeal, addMeal, queueMealOp, dropMealOp } = useAppStore.getState();
  // 아직 서버에 못 올린(저장 대기 중) 끼니인가 — 지우기 전에 본다
  const wasPendingSave = useAppStore.getState().pendingMeals.some((x) => x.op === 'save' && x.m.createdAt === m.createdAt);
  removeMeal(m.createdAt);
  deleting.add(m.createdAt);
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
    // 12/21 통합 검수 2 S3-2 — 저장 대기 중이던 끼니는 서버에 문서가 없어 지우기가 permission-denied 로 온다.
    // SDK 는 쓰기를 순서대로 보내므로(저장 → 지우기), 거절됐다면 저장도 서버에 없다 — 지운 것과 같다(flushPendingMeals 와 같은 판단)
    if (wasPendingSave && permanent(e)) {
      dropMealOp(m.createdAt);
      return 'done';
    }
    addMeal(m);
    throw e;
  } finally {
    deleting.delete(m.createdAt);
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
      // 12/21 통합 검수 2 S3-1 — 올리는 사이(느린 연결) 같은 끼니가 지워져 대기열이 '지우기'로 바뀌었으면, 이 저장의 성공이
      // 그 지우기를 빼면 안 된다(재접속 전 앱이 꺼지면 지운 끼니가 되살아났다). 처리한 작업 객체 그대로일 때만 뺀다.
      const { dropMealJob } = useAppStore.getState();
      try {
        if (job.op === 'save') await writeMeal(job.m);
        else await deleteMeal(job.m);
        dropMealJob(job);
      } catch (e) {
        if (e instanceof SaveTimeout) break;
        // 지우기의 permission-denied = 서버에 없는 문서(저장이 끝내 안 올라간 기록) — 지운 것과 같다
        if (permanent(e)) {
          if (job.op === 'save') console.warn('[flushPendingMeals] dropped', (e as FirestoreError)?.code);
          dropMealJob(job);
          continue;
        }
        break; // 그 밖(네트워크 등) — 다음 기회에
      }
    }
  } finally {
    flushing = false;
  }
}

/** syncMeals 에 넘길 것 — 지금의 기기 기록과, 아직 서버에 못 올린 저장(그 값이 이긴다) · 지우기(서버 답에서 뺀다) */
export function localMeals(uid: string): { meals: MealRecord[]; marks: MealMarks } {
  const st = useAppStore.getState();
  const mine = st.pendingMeals.filter((x) => x.m.userId === uid);
  return {
    meals: st.meals,
    marks: {
      saves: new Map(mine.filter((x) => x.op === 'save').map((x) => [x.m.createdAt, x.m])),
      dels: new Set([...mine.filter((x) => x.op === 'del').map((x) => x.m.createdAt), ...deleting]),
    },
  };
}
