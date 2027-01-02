/**
 * 운동 로그 저장·동기화.
 *
 * 저장 한 번에 두 가지가 일어난다:
 *   1) workoutLogs 에 문서 추가
 *   2) users/{uid}.stats(개인 기록 요약) 갱신 — 앱은 최근 로그 일부만 들고 있어서
 *      오래된 PR·누적치는 여기서만 살아남는다
 *
 * 오프라인이면 쓰기가 끝나지 않는다(SDK 가 reject 하지 않고 대기). 그래서 saveWorkoutLog
 * 는 타임아웃으로 빠져나오고, 로그는 pendingLogs 에 남아 다음 기회(앱 시작, 포그라운드 복귀)에
 * 여기 flushPendingLogs 가 올린다. 문서 id 가 사용자+만든 시각(stableDocId)이라 타임아웃 뒤
 * SDK 큐가 먼저 커밋했어도 다시 올리면 같은 문서를 덮어쓸 뿐 중복이 생기지 않는다.
 * (예전 버전이 무작위 id 로 남긴 대기 기록 때문에 재시도 전 createdAt 확인은 남겨 둔다 — 대기 기록당 읽기 1건)
 */
import { FirestoreError } from 'firebase/firestore';
import { Plan, WorkoutLog } from '../types';
import { saveWorkoutLog, findLogByCreatedAt, SaveTimeout } from './workoutService';
import { savePlan, saveStats } from './authService';
import { isSplitPart, splitLogForRules } from '../utils/logSplit';
import { heldOf, isHeld } from '../utils/pendingHold';
import { decidePlanReconcile } from '../utils/serverTruth';
import { carryCardio } from '../utils/cardioDay';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { LOGS_KEEP } from '../utils/merge';
import { nextStats } from '../utils/stats';
import { exportWorkout } from './health';
import { filledPlan, retuned, tunedPlan } from './volumeNow';
import { logUploader, type PersistResult } from '../utils/logUpload';

/** 규칙 거부 · 잘못된 값 — 다시 올려도 같다 */
const isRejected = (e: unknown) => {
  if (e instanceof SaveTimeout) return false;
  const code = (e as FirestoreError)?.code;
  return code === 'permission-denied' || code === 'invalid-argument';
};

/** 이 실행에서 서버가 거절한 기록(createdAt) — 기기 대기열엔 남기되 같은 실행에서는 다시 올리지 않는다 */
const rejectedThisRun = new Set<string>();

/** 저장 성공 후 stats 갱신 — 실패해도 로그는 이미 저장돼 있으니 조용히 넘긴다. prior = 이 기록으로 전에 센 볼륨(이어서 한 운동) */
function bumpStats(uid: string, saved: WorkoutLog, prior: number | undefined): void {
  const { user, patchUser } = useAuthStore.getState();
  if (!user || user.uid !== uid) return;
  const { logs, pendingLogs } = useAppStore.getState();
  const past = logs.filter((l) => l.createdAt !== saved.createdAt);
  // 나눠 담은 기록(종목 30 · 세트 500 초과)의 이어진 조각은 운동 횟수에 더하지 않는다 — 한 번 운동은 한 번(12/21 통합 검수 S3-2)
  const again = prior !== undefined;
  const stats = nextStats(user.stats, again ? { ...saved, totalVolume: saved.totalVolume - prior } : saved, past,
    { countLog: !again && !isSplitPart(saved, [...logs, ...pendingLogs]) });
  patchUser({ stats });
  // 기다리지 않는다(연결이 끊기면 '완료'가 여기서 멈췄다, 12/21 시스템 검수 5)
  saveStats(uid, stats).catch(() => {});
}

/** 한 건 올리기 — 차례와 까닭은 utils/logUpload.ts */
const upload = logUploader({
  save: saveWorkoutLog,
  find: findLogByCreatedAt,
  pending: () => useAppStore.getState().pendingLogs,
  queue: (log) => useAppStore.getState().queuePending(log),
  drop: (at) => useAppStore.getState().dropPending(at),
  addLog: (log) => useAppStore.getState().addLog(log),
  openAt: () => useAppStore.getState().session?.finishingAt,
  count: bumpStats,
  counted: () => useAppStore.getState().counted,
  setCounted: (at, volume) => useAppStore.getState().setCounted(at, volume),
  isRejected,
  onReject: (log, e) => {
    console.warn('[persistLog] rejected', (e as FirestoreError)?.code);
    // 거절 횟수는 실행마다 한 번만 센다 — 여러 번 거절되면 '보류'(자동 재시도에서 빠짐, 설정에서 다시 시도 · 지우기, 12/21 통9)
    if (!rejectedThisRun.has(log.createdAt)) useAppStore.getState().markRejected(log.createdAt);
    rejectedThisRun.add(log.createdAt);
  },
});

/**
 * 서버 규칙(종목 30 · 세트 500) 안으로 나눠서 올린다(logSplit). 나눌 땐 조각들을 먼저 대기열에 넣어 둔다 —
 * 첫 조각은 원래 기록과 같은 createdAt 이라 그 자리를 바꾸고, 중간에 앱이 꺼져도 남은 조각이 기기에 있다.
 */
async function persistParts(uid: string, log: Omit<WorkoutLog, 'id'>, fromQueue = false): Promise<PersistResult> {
  const parts = splitLogForRules(log);
  if (parts.length === 1 && parts[0] === log) return upload.one(uid, log, fromQueue);
  const { queuePending } = useAppStore.getState();
  parts.forEach((p) => queuePending(p));
  let out: PersistResult = 'saved';
  for (const p of parts) {
    const r = await upload.one(uid, p);
    if (r === 'queued') return 'queued'; // 오프라인 — 남은 조각은 대기열에서 다음 기회에
    if (r === 'rejected') out = 'rejected';
  }
  return out;
}

/**
 * 로그 하나를 서버에 올리고 스토어에 반영한다.
 * 반환값 false = 아직 못 올렸고 pendingLogs 에 남아 있다(기기에는 보관 — 다음 기회에 다시 올린다).
 */
export async function persistLog(uid: string, log: Omit<WorkoutLog, 'id'>): Promise<boolean> {
  // 건강 앱에 보내기 — 서버 저장과 따로(오프라인이어도 기기 안에서 된다), 기다리지 않는다
  // 지난 운동을 나중에 적은 것은 보내지 않는다 — 활동 기록이 뒤늦게 늘어난다
  if (!log.src) exportWorkout(uid, log).catch(() => {});
  // 이어서 한 운동의 옛 내용이 대기열에 있으면 먼저 새것으로 바꾼다 — 돌고 있던 올리기가 옛것으로 덮지 않게(utils/logUpload.ts)
  const { pendingLogs, queuePending } = useAppStore.getState();
  if (pendingLogs.some((l) => l.createdAt === log.createdAt)) queuePending(log);
  return (await persistParts(uid, log)) === 'saved';
}

/** 대기 기록 한 건 올리기(utils/logUpload.ts) */
const uploadPending = (uid: string, log: Omit<WorkoutLog, 'id'>): Promise<PersistResult | 'skip'> =>
  upload.pending(uid, log.createdAt, (now) => {
    if (!now.src) exportWorkout(uid, now).catch(() => {});
    return persistParts(uid, now, true);
  });

/** 지금 도는 올리기(한 번에 하나) — 겹쳐 부르면 같은 약속을 돌려준다(다 끝난 뒤의 상태를 보게) */
let flushing: Promise<void> | null = null;

/** 대기 중인 로그를 순서대로 올린다. 앱 시작·포그라운드 복귀·저장 직후에 부른다 */
export function flushPendingLogs(uid: string): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const { pendingLogs, pendingRejects } = useAppStore.getState();
    const pending = pendingLogs.filter((l) => l.userId === uid);
    for (const log of pending) {
      if (rejectedThisRun.has(log.createdAt)) continue;
      // 여러 번 거절돼 보류된 기록은 자동으로 다시 올리지 않는다(설정 › 올리지 못한 기록에서 사용자가)
      if (isHeld(pendingRejects, log.createdAt)) continue;
      // 거절된 것은 건너뛰고 다음 기록으로 — 오프라인일 때만 멈춘다
      if ((await uploadPending(uid, log)) === 'queued') break; // 아직 오프라인 — 다음 기회에
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

/**
 * 보류된 기록을 지금 한 번 더 올린다 — 설정의 '다시 시도'(사용자가 누름). 보류 표시는 지우지 않는다:
 * 올라가면 대기열과 함께 사라지고, 또 거절되면 그대로 보류로 남는다(자동 재시도가 다시 시작되지 않게).
 * 돌려주는 값: 남은 보류 수 · 연결이 안 돼 못 해 본 것이 있었는지
 */
export async function retryHeldLogs(uid: string): Promise<{ left: number; offline: boolean }> {
  if (flushing) await flushing.catch(() => {});
  let offline = false;
  const held = heldOf(useAppStore.getState().pendingLogs, useAppStore.getState().pendingRejects, uid);
  for (const log of held) {
    rejectedThisRun.delete(log.createdAt);
    const r = await uploadPending(uid, log);
    if (r === 'queued') { offline = true; break; }
  }
  const { pendingLogs, pendingRejects } = useAppStore.getState();
  return { left: heldOf(pendingLogs, pendingRejects, uid).length, offline };
}

/** 보류된 기록을 기기에서 지운다 — 설정에서 사용자가 확인 창의 '지우기'를 눌렀을 때만 부른다. 지운 수 */
export function discardHeldLogs(uid: string): number {
  const { pendingLogs, pendingRejects, discardPending } = useAppStore.getState();
  const held = heldOf(pendingLogs, pendingRejects, uid).map((l) => l.createdAt);
  if (held.length) discardPending(held);
  return held.length;
}

// ─── 플랜 저장(12/21 운동 검수 2 · 3 · 4) ─────────────────────────────────
/**
 * 플랜 바꾸기 — 화면 먼저, 서버 저장은 뒤에서. 운동 탭의 편집 · 종목 추가 · 떼기 · 재구성이 모두 이 길로 간다.
 *  · fn 은 스토어의 '지금' 플랜에 적용한다 — 저장을 기다리는 사이 다른 편집이 있어도 서로 덮지 않는다.
 *  · 저장이 끝나도 들고 있던 옛 플랜을 다시 넣지 않는다(예전 떼기 · 재구성은 저장 뒤 setPlan 이라 그 사이 편집이 사라졌다).
 *  · 기기에 '아직 서버에 없음'(planDirtyAt)을 남겨, 오프라인에서 고치고 앱을 꺼도 다음 실행에 서버 옛 플랜으로 안 돌아간다.
 * 돌려주는 값: saved 서버 확인 · queued 연결 안 됨(기기에 남김, 연결되면 올라감) · rejected 서버가 거절 · same 바뀐 것 없음
 */
export async function commitPlan(uid: string, fn: (p: Plan) => Plan): Promise<PersistResult | 'same'> {
  const st = useAppStore.getState();
  const cur = st.plan;
  if (!cur) return 'same';
  const made = fn(cur);
  if (made === cur) return 'same';
  // 다시 구성하면 날이 통째로 새것이다 — 넣고 뺀 유산소는 옮긴다(편집은 날을 그대로 들고 있어 바뀌지 않는다)
  // 통째로 바꾼 루틴(다시 짜기 · 다른 루틴)은 이 회원에게 맞춰 세트를 나누고, 고친 것이면 새로 들어온 종목만 채운다(services/volumeNow.ts)
  const same = made.days.some((d) => cur.days.includes(d)) || made.days.some((d) => d.auto || d.tuned);
  const next = same ? filledPlan(carryCardio(cur, made)) : tunedPlan(carryCardio(cur, made));
  const at = new Date().toISOString();
  st.setPlanLocal(next, at);
  return uploadPlan(uid, next, at);
}

/**
 * 플랜을 통째로 바꾼다 — 기기에 플랜이 없을 때도(루틴 적용, 12/21 7회차 A · 운3). commitPlan 과 같은 길:
 * 화면(스토어)은 부르는 순간 바뀌고, 저장은 뒤에서 — 예전엔 플랜이 없으면 저장(오프라인 8초 → 실패)을 기다린 뒤에야 바꿨다.
 */
export function replacePlan(uid: string, fresh: Plan): Promise<PersistResult> {
  const at = new Date().toISOString();
  const next = tunedPlan(carryCardio(useAppStore.getState().plan, fresh));
  useAppStore.getState().setPlanLocal(next, at);
  return uploadPlan(uid, next, at);
}

/** 이번 주 세트를 아직 안 맞췄으면 맞춰서 저장한다(앱을 켜거나 돌아왔을 때, services/session.ts). 바꾼 것이 없으면 아무 일도 없다 */
export async function retunePlan(uid: string): Promise<void> {
  const next = retuned();
  if (!next) return;
  const at = new Date().toISOString();
  useAppStore.getState().setPlanLocal(next, at);
  await uploadPlan(uid, next, at);
}

/** 오프라인에서 고친 플랜(planDirtyAt)이 남아 있으면 지금 올려 본다 — 로그아웃 전(7차 새1). 없으면 'none' */
export function flushDirtyPlan(uid: string): Promise<PersistResult | 'none'> {
  const { plan, planDirtyAt } = useAppStore.getState();
  if (!plan || !planDirtyAt) return Promise.resolve('none');
  return uploadPlan(uid, plan, planDirtyAt);
}

/** 기기 플랜을 서버에 올린다 — 성공하면 그 시각의 '아직 서버에 없음' 표시를 지운다 */
async function uploadPlan(uid: string, plan: Plan, at: string): Promise<PersistResult> {
  try {
    await savePlan(uid, plan);
    useAppStore.getState().clearPlanDirty(at);
    return 'saved';
  } catch (e) {
    if (isRejected(e)) {
      // 다시 올려도 같다 — 표시를 지워 다음 동기화 때 서버본을 받는다(무한 재시도 방지)
      useAppStore.getState().clearPlanDirty(at);
      return 'rejected';
    }
    return 'queued';
  }
}

/**
 * 서버에서 받은 플랜과 기기 플랜을 맞춘다 — session.ts refreshData 가 setPlan(서버본) 대신 부른다.
 * 기기에서 고친 것이 아직 확인 안 됐고(planDirtyAt), 서버본이 그보다 옛것(updatedAt 이 더 이르거나 없음)이면
 * 기기본을 지키고 다시 올린다. 서버본이 같거나 더 새것이면(다른 기기에서 고침 · 이미 올라감) 서버본을 받는다.
 * 12/21 통합 검수 2 S1-1 — '같거나 새것'은 서버가 확인한 답(confirmed)일 때만 믿는다. 오프라인 getDoc 은 캐시에
 * 내 대기 쓰기를 얹어 답해, 올라가지도 않은 수정을 '서버본'으로 보고 표시를 지웠다(그 뒤 앱이 꺼지면 다음 실행에 되돌아갔다).
 * 판단은 utils/serverTruth.ts decidePlanReconcile(테스트 있음).
 */
export function reconcileServerPlan(uid: string, server: Plan | null, confirmed = true): void {
  const { plan, planDirtyAt, setPlan, clearPlanDirty } = useAppStore.getState();
  const act = decidePlanReconcile({
    dirtyAt: planDirtyAt, hasLocal: !!plan, serverExists: !!server, serverUpdatedAt: server?.updatedAt, confirmed,
  });
  if (act === 'keepLocalAndUpload' && plan && planDirtyAt) {
    void uploadPlan(uid, plan, planDirtyAt);
    return;
  }
  if (act === 'keepLocal') return;
  if (planDirtyAt) clearPlanDirty();
  setPlan(server);
}

/** 서버 로그 목록에 아직 못 올린 로컬 로그를 합친다(재시작 후 기록 화면에서 사라지지 않게) */
export function mergePendingIntoLogs(uid: string): void {
  const { logs, pendingLogs, setLogs } = useAppStore.getState();
  const mine = pendingLogs.filter((l) => l.userId === uid);
  if (!mine.length) return;
  const have = new Set(logs.map((l) => l.createdAt));
  const old = logs.length >= LOGS_KEEP ? logs[logs.length - 1].createdAt : '';
  const extra = mine
    .filter((l) => !have.has(l.createdAt) && l.createdAt > old)
    .map((l) => ({ ...l, id: `local-${l.createdAt}` }));
  if (!extra.length) return;
  setLogs([...extra, ...logs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
}
