/**
 * 로그아웃 전에 아직 못 올린 것을 먼저 올려 본다(7차 새1).
 * 예전엔 운동 기록 대기열만 세어 경고했고, 오프라인에서 넣은 체중 · 고친 루틴 · 저장 안 된 내 몸 계산은 로그아웃(resetAll) 때
 * 경고 없이 기기에서 지워졌다. 이제 ① 올려 보고 ② 남은 것을 세어 settings 화면이 무엇이 지워지는지 알린다.
 * 연결이 없으면 각 저장이 withTimeout(8초)에서 멈춘다 — 전체도 그 안에서 끝낸다(화면이 오래 붙잡히지 않게).
 * 데이터를 지우거나 바꾸지 않는다 — 올라간 것만 진짜 id 로 바꾼다(홈의 체중 다시 올리기와 같은 방식).
 */
import { useAppStore } from '../stores/appStore';
import { flushDirtyPlan, flushPendingLogs } from './sync';
import { flushPendingMeals } from './mealSync';
import { saveAnalysis, uploadLocalWeights } from './bodyService';
import { mergeByCreatedAt } from '../utils/merge';
import { unsyncedOf, type Unsynced } from '../utils/unsynced';

const CAP_MS = 9_000;

export async function pushBeforeLogout(uid: string): Promise<Unsynced> {
  const st = useAppStore.getState();
  const jobs: Promise<unknown>[] = [
    flushPendingLogs(uid),
    flushPendingMeals(uid),
    flushDirtyPlan(uid),
  ];
  if (st.weights.some((w) => w.id?.startsWith('local-') && w.userId === uid)) {
    jobs.push(uploadLocalWeights(uid, st.weights).then((up) => {
      if (!up.length) return;
      const now = useAppStore.getState();
      now.setWeights(mergeByCreatedAt(up, now.weights, Math.max(30, now.weights.length)));
    }));
  }
  const a = st.analysis;
  if (a?.pending && a.userId === uid) {
    jobs.push(saveAnalysis(a).then((ok) => {
      const cur = useAppStore.getState().analysis;
      if (ok && cur?.id === a.id) useAppStore.getState().setAnalysis({ ...cur, pending: undefined });
    }));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise<void>((res) => { timer = setTimeout(res, CAP_MS); }),
  ]);
  if (timer) clearTimeout(timer);
  return unsyncedOf(useAppStore.getState(), uid);
}
