import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit as fsLimit,
  getDocs,
  getDocsFromServer,
} from 'firebase/firestore';
import { db } from './firebase';
import { WorkoutLog, WeightRecord, SetDetail } from '../types';
import { stableDocId } from '../utils/merge';
import { isDocServerConfirmed } from '../utils/serverTruth';
import { PT_EX, normPt } from '../utils/pt';
import { normCardio } from '../utils/cardioFit';

const nowIso = () => new Date().toISOString();

/** 로컬 시간 기준 YYYY-MM-DD (toISOString 은 UTC라 한국 새벽에 날짜가 밀린다) */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export class SaveTimeout extends Error {}

/**
 * 서버 저장 확인을 이 시간까지만 기다린다.
 * Firestore JS SDK 의 addDoc 은 오프라인에서 reject 하지 않고 재접속까지 pending 이라,
 * 타임아웃이 없으면 오프라인 사용자는 무한 스피너를 본다.
 */
const SAVE_TIMEOUT_MS = 8_000;

/** 쓰기를 timeoutMs 까지만 기다린다 — 넘기면 SaveTimeout. SDK 의 쓰기는 큐에 남아 재접속 때 커밋될 수 있다 */
export function withTimeout<T>(write: Promise<T>, timeoutMs = SAVE_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SaveTimeout('save timeout')), timeoutMs);
  });
  return Promise.race([write, timeout]).finally(() => clearTimeout(timer));
}

// ─── Workout Logs ─────────────────────────────────────────────────────────
/**
 * 문서 id 는 사용자 + 만든 시각(stableDocId) — 타임아웃 뒤 SDK 큐가 먼저 커밋했든, 대기열에서 다시 올리든
 * 같은 문서를 덮어써서 중복 기록이 생기지 않는다. (예전 addDoc 은 재시도마다 새 문서가 생길 수 있었다)
 */
export async function saveWorkoutLog(log: Omit<WorkoutLog, 'id'>): Promise<WorkoutLog> {
  const id = stableDocId(log.userId, log.createdAt);
  return withTimeout(setDoc(doc(db, 'workoutLogs', id), log).then(() => ({ id, ...log })));
}

export async function getWorkoutLogs(userId: string, limitCount = 60): Promise<WorkoutLog[]> {
  return logsQuery(userId, null, limitCount);
}

/**
 * since(createdAt) 보다 나중 기록만 — 앱을 켤 때 기기 캐시 위에 새 것만 얹는다.
 * 새 기록이 없으면 읽기 1건(빈 결과도 1건으로 친다). 인덱스는 전체 조회와 같은 (userId, createdAt desc).
 */
export async function getWorkoutLogsSince(userId: string, since: string, limitCount = 60): Promise<WorkoutLog[]> {
  return logsQuery(userId, since, limitCount);
}

/**
 * before(createdAt) 보다 앞선 기록 — 지난 운동 화면의 [이전 기록 더 보기](12/25). 기기에는 최근 60건만 두니 그 앞은 누를 때 서버에서 읽는다.
 * 서버 답만 믿는다 — 오프라인의 빈 캐시 답을 '더 없음'으로 보이면 옛 기록이 사라진 것 같다. 인덱스는 전체 조회와 같은 (userId, createdAt desc).
 */
export async function getWorkoutLogsBefore(userId: string, before: string, limitCount = 60): Promise<{ logs: WorkoutLog[]; end: boolean }> {
  const snap = await withTimeout(getDocsFromServer(query(
    collection(db, 'workoutLogs'),
    where('userId', '==', userId),
    where('createdAt', '<', before),
    orderBy('createdAt', 'desc'),
    fsLimit(limitCount)
  )));
  const logs: WorkoutLog[] = [];
  for (const d of snap.docs) {
    try { logs.push(normalizeLog(d.id, d.data())); } catch { /* 깨진 문서 하나가 나머지를 막지 않게 */ }
  }
  return { logs, end: snap.size < limitCount };
}

async function logsQuery(userId: string, since: string | null, limitCount: number): Promise<WorkoutLog[]> {
  const q = query(
    collection(db, 'workoutLogs'),
    where('userId', '==', userId),
    ...(since ? [where('createdAt', '>', since)] : []),
    orderBy('createdAt', 'desc'),
    fsLimit(limitCount)
  );
  const snap = await getDocs(q);
  const out: WorkoutLog[] = [];
  for (const d of snap.docs) {
    // 내 대기 쓰기(아직 서버에 없음)는 서버 기록으로 치지 않는다 — 기기 임시본(local-)을 '올라감'으로 바꿔 버렸다(S1-2 같은 원인)
    if (d.metadata.hasPendingWrites) continue;
    // 문서 하나가 깨졌다고 전체 기록을 잃지 않는다
    try { out.push(normalizeLog(d.id, d.data())); } catch { /* skip */ }
  }
  return out;
}

/**
 * 같은 createdAt 의 로그가 이미 서버에 있는지 — 타임아웃 후 재시도의 중복 방지.
 * 12/21 통합 검수 2 S1-2 — 서버가 확인한 문서만 '있음'으로 본다. 오프라인 getDocs 는 캐시 + 내 대기 쓰기로 답해,
 * 아직 안 올라간 기록을 '이미 있음'으로 보고 대기열에서 뺐다(그 뒤 앱이 꺼지면 기기에도 서버에도 없었다).
 * 확인 못 하면 null — 부르는 쪽(flushPendingLogs)은 같은 문서 id 로 다시 올릴 뿐이라 중복이 생기지 않는다.
 */
export async function findLogByCreatedAt(userId: string, createdAt: string): Promise<WorkoutLog | null> {
  const q = query(
    collection(db, 'workoutLogs'),
    where('userId', '==', userId),
    where('createdAt', '==', createdAt),
    fsLimit(1)
  );
  const snap = await getDocs(q);
  const d = snap.docs.find((x) => isDocServerConfirmed(snap.metadata, x.metadata));
  if (!d) return null;
  return normalizeLog(d.id, d.data());
}

const sanitizeDetail = (v: unknown): SetDetail[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const list = v
    .filter((x): x is SetDetail => !!x && typeof x === 'object')
    .map((x) => ({ w: Number(x.w) || 0, r: Number(x.r) || 0 }));
  return list.length ? list : undefined;
};

/** 구버전 문서(dayIdx·totalSets·detail 없음) 대비 정규화 */
export function normalizeLog(id: string, data: Record<string, unknown>): WorkoutLog {
  const d = data as Partial<WorkoutLog>;
  const rawEx = Array.isArray(d.exercises) ? d.exercises : [];
  const exercises = rawEx.filter((x) => !!x && typeof x === 'object' && typeof x.id === 'string').map((x) => {
    const detail = sanitizeDetail(x.detail);
    // 맨몸·시간 종목은 w=0 이 정상이다 — r 만 있으면 best 로 인정한다
    const best =
      x.best && Number(x.best.r) > 0 && Number(x.best.w) >= 0
        ? { w: Number(x.best.w) || 0, r: Number(x.best.r) }
        : undefined;
    const pt = x.id === PT_EX ? normPt(x.pt) : undefined;
    const cardio = x.cardio ? normCardio(x.cardio) : undefined;
    return {
      id: x.id,
      sets: Math.max(0, Number(x.sets) || 0),
      volume: Math.max(0, Number(x.volume) || 0),
      // 세트별 수치는 '지난 기록'·개인기록 판정의 근거라 반드시 보존한다
      ...(detail ? { detail } : {}),
      ...(best ? { best } : {}),
      ...(pt ? { pt } : {}),
      ...(cardio ? { cardio } : {}),
    };
  });
  return {
    id,
    userId: d.userId ?? '',
    date: d.date ?? localDate(),
    dayIdx: typeof d.dayIdx === 'number' ? d.dayIdx : -1,
    dayName: d.dayName ?? '',
    exercises,
    totalSets: Number.isFinite(Number(d.totalSets)) && d.totalSets != null
      ? Number(d.totalSets) : exercises.reduce((a, x) => a + x.sets, 0),
    totalVolume: Number.isFinite(Number(d.totalVolume)) && d.totalVolume != null
      ? Number(d.totalVolume) : exercises.reduce((a, x) => a + x.volume, 0),
    durationSec: Math.max(0, Number(d.durationSec) || 0),
    createdAt: d.createdAt ?? nowIso(),
    ...(d.src === 'import' || d.src === 'manual' ? { src: d.src } : {}),
    ...(typeof d.imp === 'string' ? { imp: d.imp } : {}),
  };
}

// ─── Weight Records ───────────────────────────────────────────────────────
/**
 * 체중 저장. 오프라인이면 예전엔 끝나지 않는 스피너였다 — 8초 뒤 queued: true 로 돌려주고,
 * 쓰기는 SDK 큐에 남아 연결되면 올라간다(앱을 완전히 끄기 전까지).
 * queued 인 기록은 id 가 local- — 증분 동기화의 기준(latestServerCreatedAt)에서 빠지고,
 * 서버에 올라간 뒤 받으면 같은 createdAt 의 서버 것으로 바뀐다.
 */
export async function saveWeight(
  userId: string, kg: number, src?: WeightRecord['src'],
): Promise<{ record: WeightRecord; queued: boolean }> {
  const createdAt = nowIso();
  const data: Omit<WeightRecord, 'id'> = { userId, date: localDate(), kg, createdAt, ...(src ? { src } : {}) };
  const id = stableDocId(userId, createdAt);
  try {
    await withTimeout(setDoc(doc(db, 'weights', id), data));
    return { record: { id, ...data }, queued: false };
  } catch (e) {
    if (e instanceof SaveTimeout) return { record: { id: `local-${createdAt}`, ...data }, queued: true };
    throw e;
  }
}

/**
 * 체중 기록 고치기 · 지우기(몸8, 12/21 7회차 B2) — 사용자가 직접 누르고(지우기는 확인 창) 부른다.
 * 문서 모양은 그대로(kg 칸만 바꾼다 — firestore.rules validWeight · 본인 update · delete 허용).
 * - 아직 안 올라간 기록(local-): 고치기는 기기 값만(다음 uploadLocalWeights 가 바뀐 값으로 같은 문서 id 에 올린다).
 *   지우기는 SDK 큐에 남았을 수 있는 처음 쓰기를 같은 문서 id 로 지워 둔다(실패해도 기기에서는 지운다).
 * - 서버 기록: 저장과 같은 8초 — 넘기면 queued(SDK 큐에 남아 연결되면 반영, 앱을 완전히 끄기 전까지).
 */
export async function updateWeight(uid: string, w: WeightRecord, kg: number): Promise<{ queued: boolean }> {
  if (!w.id || w.id.startsWith('local-')) return { queued: true };
  try {
    await withTimeout(updateDoc(doc(db, 'weights', w.id), { kg }));
    return { queued: false };
  } catch (e) {
    if (e instanceof SaveTimeout) return { queued: true };
    throw e;
  }
}

export async function deleteWeight(uid: string, w: WeightRecord): Promise<{ queued: boolean }> {
  const local = !w.id || w.id.startsWith('local-');
  const id = local ? (w.createdAt ? stableDocId(uid, w.createdAt) : null) : w.id!;
  if (!id) return { queued: true };
  try {
    await withTimeout(deleteDoc(doc(db, 'weights', id)));
    return { queued: false };
  } catch (e) {
    if (e instanceof SaveTimeout || local) return { queued: true };
    throw e;
  }
}

export async function getWeights(userId: string, limitCount = 30): Promise<WeightRecord[]> {
  return weightsQuery(userId, null, limitCount);
}

/** since(createdAt) 보다 나중 체중만 — getWorkoutLogsSince 와 같은 방식 */
export async function getWeightsSince(userId: string, since: string, limitCount = 30): Promise<WeightRecord[]> {
  return weightsQuery(userId, since, limitCount);
}

async function weightsQuery(userId: string, since: string | null, limitCount: number): Promise<WeightRecord[]> {
  const q = query(
    collection(db, 'weights'),
    where('userId', '==', userId),
    ...(since ? [where('createdAt', '>', since)] : []),
    orderBy('createdAt', 'desc'),
    fsLimit(limitCount)
  );
  const snap = await getDocs(q);
  // 12/21 통합 검수 2 S1-2 같은 원인 — 오프라인 getDocs 는 아직 안 올라간 내 체중을 진짜 id 로 돌려준다. 그걸 받으면 기기 임시본(local-)이
  // '올라감'으로 바뀌어 uploadLocalWeights 가 다시 올리지 않고, 그 뒤 앱이 꺼지면 서버에 영영 없다. 대기 쓰기 문서는 건너뛴다.
  return snap.docs
    .filter((d) => !d.metadata.hasPendingWrites)
    .map((d) => ({ id: d.id, ...(d.data() as Omit<WeightRecord, 'id'>) }));
}
