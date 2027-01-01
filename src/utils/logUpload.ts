/**
 * 운동 기록 한 건을 올리는 차례(2027-01-01, services/sync.ts 에서 떼어 냄) — 끝낸 운동을 이어서 다시 끝내면(utils/resumeDone.ts)
 * 같은 기록이 두 번 올라간다. 그때도 지켜야 하는 것 셋:
 *  1) 운동 횟수는 한 번만, 볼륨은 늘어난 만큼만 센다. 이미 셌는지는 짐작하지 않고 적어 둔 것(counted)만 믿는다.
 *  2) 대기열에서 돌던 옛 내용이 나중에 한 세트를 덮거나 지우지 않는다. 대기열에 있는 것이 언제나 가장 새것이다.
 *  3) 통계는 서버 저장이 된 뒤에 센다. 먼저 세면 연결이 끊긴 채 앱이 꺼졌을 때 기록만 올라가고 통계가 모자란다.
 * 저장소 · 서버는 밖에서 받는다(시험에서 바꿔 끼운다).
 */
import type { WorkoutLog } from '../types';
import { stableDocId } from './merge';

export type NewLog = Omit<WorkoutLog, 'id'>;
export type PersistResult = 'saved' | 'queued' | 'rejected';

/** 회원이 적은 내용이 같은가 — 세트 수 · 볼륨만 보면 맨몸 운동의 횟수를 고친 것을 놓친다 */
const inside = (l: NewLog): string => JSON.stringify([l.dayName, l.durationSec, l.exercises.map((x) => [
  x.id, x.sets, (x.detail ?? []).map((d) => [d.w, d.r]), x.cardio?.hard ?? 0, x.pt?.parts ?? 0, x.pt?.hard ?? 0, x.pt?.memo ?? '',
])]);
export const sameLog = (a: NewLog, b: NewLog): boolean => a === b || inside(a) === inside(b);

/** 센 기록 표 — createdAt → 그때 센 볼륨. 최근 것만 남긴다 */
export type Counted = Record<string, number>;
const COUNTED_KEEP = 40;
export function markCounted(was: Counted | undefined, createdAt: string, volume: number): Counted {
  const next = { ...(was ?? {}), [createdAt]: volume };
  const keys = Object.keys(next).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - COUNTED_KEEP))) delete next[k];
  return next;
}

export interface UploadDeps {
  save: (log: NewLog) => Promise<WorkoutLog>;
  find: (uid: string, createdAt: string) => Promise<WorkoutLog | null>;
  pending: () => readonly NewLog[];
  queue: (log: NewLog) => void;
  drop: (createdAt: string) => void;
  addLog: (log: WorkoutLog) => void;
  /** 지금 열려 있는 운동이 이어서 하는 기록이면 그 createdAt */
  openAt: () => string | undefined;
  /** 통계에 더한다. prior = 전에 센 볼륨(없으면 처음) */
  count: (uid: string, saved: WorkoutLog, prior: number | undefined) => void;
  counted: () => Counted;
  setCounted: (createdAt: string, volume: number) => void;
  isRejected: (e: unknown) => boolean;
  onReject: (log: NewLog, e: unknown) => void;
}

export function logUploader(d: UploadDeps) {
  const inQueue = (createdAt: string) => d.pending().find((l) => l.createdAt === createdAt);
  /** 더 새 내용이 있나 — 대기열에서 꺼낸 것은 대기열에서 사라졌어도(새것이 이미 올라감) 옛것이다 */
  const stale = (log: NewLog, fromQueue: boolean): boolean => {
    const cur = inQueue(log.createdAt);
    return cur ? !sameLog(cur, log) : fromQueue;
  };
  const countOnce = (uid: string, saved: WorkoutLog) => {
    const prior = d.counted()[saved.createdAt];
    // 표를 먼저 적는다 — 같은 기록이 겹쳐 올라가도 두 번째는 차이 0
    d.setCounted(saved.createdAt, saved.totalVolume);
    // 통계 계산이 실패해도 이미 저장된 기록을 '못 올림'으로 되돌리지 않는다
    try { d.count(uid, saved, prior); } catch { /* 기록은 서버에 있다 */ }
  };

  /** 기록 한 건(규칙 크기 안) 올리기 */
  async function one(uid: string, log: NewLog, fromQueue = false): Promise<PersistResult> {
    try {
      const saved = await d.save(log);
      if (!stale(log, fromQueue)) {
        d.drop(log.createdAt);
        d.addLog(saved);
      }
      countOnce(uid, saved);
      return 'saved';
    } catch (e) {
      // 올리는 사이 회원이 이어서 더 했다 — 옛 내용으로 바꿔치기하지 않는다
      if (stale(log, fromQueue)) return 'queued';
      // 규칙에 걸린 기록도 버리지 않는다(12/21) — 기기 대기열 · 목록에 남고 다음 실행에 다시 올린다
      d.queue(log);
      // 화면에는 바로 보이게 — 동기화 전 표시용 임시 id
      d.addLog({ ...log, id: `local-${log.createdAt}` });
      if (!d.isRejected(e)) return 'queued';
      d.onReject(log, e);
      return 'rejected';
    }
  }

  /** 대기 기록 한 건 — 이미 서버에 있으면(타임아웃 뒤 SDK 큐가 커밋 · 예전 버전의 무작위 id) 그걸로 대체. 'skip' = 지금 올리지 않는다 */
  async function pending(uid: string, createdAt: string, save: (log: NewLog) => Promise<PersistResult>): Promise<PersistResult | 'skip'> {
    // 이어서 하는 중인 운동은 다시 끝낼 때 올린다
    if (d.openAt() === createdAt || !inQueue(createdAt)) return 'skip';
    const there = await d.find(uid, createdAt).catch(() => null);
    // 확인하는 사이 바뀌었을 수 있다 — 대기열에서 다시 꺼낸다
    const log = inQueue(createdAt);
    if (!log || d.openAt() === createdAt) return 'skip';
    // 같은 문서인데 내용이 다르면 기기 것이 나중이다 — 덮어쓴다
    if (!there || (there.id === stableDocId(uid, createdAt) && !sameLog(there, log))) return save(log);
    d.drop(createdAt);
    d.addLog(there);
    countOnce(uid, there);
    return 'saved';
  }

  return { one, pending };
}
