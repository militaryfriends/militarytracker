/**
 * 방금 끝낸 운동을 다시 열기(2027-01-01) — 실수로 [끝내기]를 누르면 오늘 탭에 '다음 운동'만 남아 그날 기록을 이어 적을 길이 없었다.
 *
 * 끝낸 세션을 기기에 한 벌 남겨 두고(appStore.lastDone), 다시 열 때 finishingAt 을 그대로 둔다 —
 * 기록의 createdAt(= 문서 id)이 같아 다시 끝내면 새 기록이 생기지 않고 같은 기록을 덮어쓴다.
 * 순수 함수.
 */
import type { WorkoutLog } from '../types';

/** 이보다 오래된 운동은 다시 열지 않는다 — 복구 기한(appStore SESSION_TTL_MS)과 같다 */
const KEEP_MS = 12 * 3600_000;
/** 자정을 넘겨 끝낸 운동은 날이 바뀌어도 이만큼은 연다 */
const LATE_MS = 3 * 3600_000;

interface SetLike { done: boolean }
export interface DoneLike {
  startedAt: number;
  exIdx: number;
  data: { id: string; sets: SetLike[] }[];
  finishingAt?: string;
  fit?: { until: number | null };
}

const dayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 남은(체크 안 한) 세트 수 */
export const setsLeft = (s: Pick<DoneLike, 'data'>): number =>
  s.data.reduce((n, x) => n + x.sets.filter((t) => !t.done).length, 0);

/** 다시 열 수 있나 — 오늘 끝낸 그 기록이 목록에 그대로 있을 때만 */
export function canResume(done: DoneLike | null | undefined, logs: readonly WorkoutLog[], now: number): boolean {
  if (!done?.finishingAt || !done.data?.length || now - done.startedAt >= KEEP_MS) return false;
  const log = logs.find((l) => l.createdAt === done.finishingAt);
  // 종목 수가 다르면 나눠 담긴 기록(logSplit)이다 — 한 조각만 덮어쓰지 않게 열지 않는다
  if (!log || log.exercises.length !== done.data.length) return false;
  return log.date === dayOf(now) || now - Date.parse(done.finishingAt) < LATE_MS;
}

/** 다시 연 세션 — 끝낸 뒤 쉬던 시간은 운동 시간에 넣지 않는다. 남은 세트가 있는 첫 종목에서 연다 */
export function reopen<S extends DoneLike>(done: S, durationSec: number, now: number) {
  const moved = now - Math.max(0, durationSec) * 1000;
  // 기록의 날짜는 시작한 시각에서 나온다 — 당겨서 날이 바뀌면 원래 시각을 둔다
  const startedAt = dayOf(moved) === dayOf(done.startedAt) ? moved : done.startedAt;
  const at = done.data.findIndex((x) => x.sets.some((t) => !t.done));
  const ended = Date.parse(done.finishingAt ?? '');
  const until = done.fit?.until;
  return {
    ...done,
    startedAt,
    lastActiveAt: now,
    exIdx: at < 0 ? done.data.length - 1 : at,
    restEndsAt: null,
    restOf: null,
    setOn: null,
    // '몇 분만' 으로 맞춰 둔 시간은 끝낼 때 남았던 만큼
    ...(done.fit ? { fit: { ...done.fit, until: until != null && Number.isFinite(ended) ? now + Math.max(0, until - ended) : null } } : {}),
  };
}
