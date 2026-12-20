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
