/**
 * 운동 기록을 서버 규칙 크기 안으로 나눠 담는다(12/21 운동 검수 S1).
 * firestore.rules validLog: 종목 1~30개, 끝낸 세트 합 0~500. 넘기면 permission-denied 로 그날 기록이 통째로 거절됐다.
 *
 *  1) 세트를 하나도 안 한 종목은 뺀다(안 한 종목도 sets 0 으로 다 들어가 칸을 채웠다) — 다 0이면 그대로 둔다
 *  2) 그래도 넘으면 앞에서부터 규칙 안으로 여러 건으로 나눈다. 두 번째부터는 createdAt 을 1ms씩 뒤로 —
 *     문서 id(stableDocId = 사용자 + createdAt)가 서로 다르고, 같은 기록을 다시 나누면 늘 같은 id 가 나온다(중복 없음).
 *     운동 시간은 첫 건에만 둔다(합이 실제 시간과 같게).
 * 순수 함수 — 단위 테스트 대상.
 */
import type { WorkoutLog } from '../types';

export const LOG_MAX_EX = 30;
export const LOG_MAX_SETS = 500;
/** 한 종목 세트 상한 — 세트 추가 버튼이 여기서 멈춘다(한 종목이 500을 넘어 나눌 수 없게 되는 일을 막는다) */
export const MAX_SETS_PER_EX = 50;

type Log = Omit<WorkoutLog, 'id'>;

const fits = (l: Log) => l.exercises.length <= LOG_MAX_EX && l.totalSets <= LOG_MAX_SETS;

export function splitLogForRules(log: Log): Log[] {
  if (fits(log)) return [log];
  const done = log.exercises.filter((x) => x.sets > 0);
  const exs = done.length ? done : log.exercises.slice(0, LOG_MAX_EX);
  const trimmed: Log = { ...log, exercises: exs };
  if (fits(trimmed)) return [trimmed];

  const groups: Log['exercises'][] = [];
  let cur: Log['exercises'] = [];
  let sets = 0;
  for (const x of exs) {
    const n = Math.min(x.sets, LOG_MAX_SETS);
    if (cur.length && (cur.length >= LOG_MAX_EX || sets + n > LOG_MAX_SETS)) {
      groups.push(cur);
      cur = [];
      sets = 0;
    }
    cur.push(x);
    sets += n;
  }
  if (cur.length) groups.push(cur);

  const t0 = Date.parse(log.createdAt);
  return groups.map((g, i) => ({
    ...log,
    exercises: g,
    totalSets: g.reduce((a, x) => a + x.sets, 0),
    totalVolume: g.reduce((a, x) => a + x.volume, 0),
    durationSec: i === 0 ? log.durationSec : 0,
    createdAt: i === 0 || !Number.isFinite(t0) ? log.createdAt : new Date(t0 + i).toISOString(),
  }));
}

/** 한 기록을 나눌 때 나올 수 있는 조각 수의 넉넉한 상한(종목 30칸 · 종목당 세트 50 → 실제로는 몇 조각) */
const MAX_PARTS = 64;

/**
 * 나눠 담은 기록의 두 번째 이후 조각인가(12/21 7회차 A · 통합 검수 S3-2).
 * 조각은 운동 시간이 0이고 createdAt 이 첫 조각보다 1~(조각 수)ms 뒤다 — 같은 사용자 · 같은 날 · 같은 요일의
 * 기록이 그 자리에 있으면 이어진 조각이다. 개인 기록 요약의 운동 횟수를 조각마다 한 번씩 더 세던 것을 막는다.
 * known: 기기가 아는 기록(목록 + 대기열). 순수 함수.
 */
export function isSplitPart(
  log: Pick<WorkoutLog, 'userId' | 'date' | 'dayIdx' | 'durationSec' | 'createdAt'>,
  known: readonly Pick<WorkoutLog, 'userId' | 'date' | 'dayIdx' | 'createdAt'>[],
): boolean {
  if (log.durationSec !== 0) return false;
  const t = Date.parse(log.createdAt);
  if (!Number.isFinite(t)) return false;
  return known.some((k) => {
    if (k.userId !== log.userId || k.date !== log.date || k.dayIdx !== log.dayIdx) return false;
    const d = t - Date.parse(k.createdAt);
    return d >= 1 && d <= MAX_PARTS;
  });
}
