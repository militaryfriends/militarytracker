/**
 * 종목별 지난 기록(12/21) — 운동 중 '지난 기록' 줄을 펼치면 보이는 최근 6일.
 * 기기에 있는 기록(appStore.logs — 최근 60건, 아직 서버에 못 올린 것 포함)만 쓴다. 서버를 새로 읽지 않는다.
 *
 *  · 하루 = 한 줄. 같은 날 두 번 운동했으면(또는 긴 기록이 여러 건으로 나뉘어 올라갔으면) 한 줄로 합친다
 *  · 가장 무거운 세트: 무게가 가장 큰 세트, 같으면 횟수가 많은 쪽. 맨몸(무게 0)은 횟수가 가장 많은 세트
 *  · 볼륨: Σ(무게 × 횟수) — 기록에 저장되는 값과 같은 계산(종목 · 기록마다 반올림). 맨몸은 0 이라 화면은 횟수 합을 보인다
 *  · 세트별 수치(detail)가 없는 옛 기록은 건너뛴다 — 가장 무거운 세트를 알 수 없다
 *  · 무게 단위는 기록된 그대로(kg) — 바꾸지 않는다
 *  · 무게를 싣는 날과 맨몸인 날이 섞인 종목(중량 풀업 등): 맨몸으로 한 날은 그 줄만 횟수 합으로 보이고 막대는 비운다(12/21 S3-4)
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
import type { SetDetail, WorkoutLog } from '../types';

/** 보여 주는 날 수 */
export const HISTORY_MAX = 6;
/** 이보다 적으면 화면에 아예 안 보인다(비교할 것이 없다) */
export const HISTORY_MIN = 2;

export interface HistoryDay {
  /** YYYY-MM-DD(로컬) */
  date: string;
  /** 그날 가장 무거운 세트 */
  top: SetDetail;
  /** 그날 볼륨 Σ(무게 × 횟수), kg — 맨몸은 0 */
  volume: number;
  /** 그날 횟수 합 — 맨몸 종목은 볼륨 대신 이것을 보인다 */
  reps: number;
  /** 완료한 세트 수 */
  sets: number;
}

type LogLike = Pick<WorkoutLog, 'date' | 'exercises'>;

const validSet = (d: unknown): d is SetDetail => {
  if (!d || typeof d !== 'object') return false;
  const { w, r } = d as SetDetail;
  return typeof w === 'number' && typeof r === 'number' && Number.isFinite(w) && Number.isFinite(r)
    && w >= 0 && r >= 0 && (w > 0 || r > 0);
};

/** 더 무거운 세트 — 무게가 같으면 횟수가 많은 쪽 */
const heavier = (a: SetDetail, b: SetDetail): SetDetail => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a);

/** 이 종목의 최근 기록 — 최신 날짜가 앞, 최대 max 일 */
export function exerciseHistory(logs: readonly LogLike[] | null | undefined, exId: string, max: number = HISTORY_MAX): HistoryDay[] {
  if (!Array.isArray(logs) || !exId) return [];
  // Array.isArray 는 readonly 배열을 any[] 로 좁힌다 — 타입을 되돌려 둔다
  const list: readonly LogLike[] = logs;
  const byDate = new Map<string, HistoryDay>();
  for (const l of list) {
    if (!l || typeof l.date !== 'string' || !l.date || !Array.isArray(l.exercises)) continue;
    for (const x of l.exercises) {
      if (!x || x.id !== exId || !Array.isArray(x.detail)) continue;
      const sets = x.detail.filter(validSet);
      if (!sets.length) continue;
      const top = sets.reduce(heavier);
      const volume = Math.round(sets.reduce((a, d) => a + d.w * d.r, 0));
      const reps = sets.reduce((a, d) => a + d.r, 0);
      const day = byDate.get(l.date);
      if (day) {
        day.top = heavier(day.top, top);
        day.volume += volume;
        day.reps += reps;
        day.sets += sets.length;
      } else {
        byDate.set(l.date, { date: l.date, top: { w: top.w, r: top.r }, volume, reps, sets: sets.length });
      }
    }
  }
  return [...byDate.values()]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, Math.max(0, max));
}

/** 무게를 한 번이라도 실은 종목인가 — 아니면(맨몸) 그래프 · 줄이 횟수 기준으로 바뀐다 */
export const isWeighted = (days: readonly HistoryDay[]): boolean => days.some((d) => d.top.w > 0);

/**
 * 무게 종목인데 그날은 맨몸으로만 했다(중량 풀업을 맨몸으로 한 날 — 12/21 S3-4).
 * top 은 그날 가장 무거운 세트라, 그 무게가 0 이면 그날 세트는 전부 맨몸이다.
 * 예전엔 이런 날도 무게 기준으로 그려 '0kg 막대'와 "볼륨 0kg"이 보였다 — 0kg 을 든 것이 아니라 무게를 안 실은 것이다.
 */
export const isBodyweightDay = (d: HistoryDay, weighted: boolean): boolean => weighted && !(d.top.w > 0);

/**
 * 그래프 막대의 값 — 무게 종목은 가장 무거운 세트의 무게, 맨몸 종목은 그 세트의 횟수.
 * 무게 종목을 맨몸으로 한 날은 null — 막대를 그리지 않는다(kg 막대 사이에 횟수 막대를 섞지도 않는다).
 */
export const barValue = (d: HistoryDay, weighted: boolean): number | null =>
  (weighted ? (isBodyweightDay(d, weighted) ? null : d.top.w) : d.top.r);

/** 줄 오른쪽 값 — 'volume' = 그날 볼륨(kg), 'reps' = 그날 횟수 합(맨몸 종목 · 무게 종목을 맨몸으로 한 날) */
export const dayTotalKind = (d: HistoryDay, weighted: boolean): 'volume' | 'reps' =>
  (weighted && !isBodyweightDay(d, weighted) ? 'volume' : 'reps');

/**
 * 막대 높이(0~1) — 가장 큰 값이 1, 나머지는 0 을 바닥으로 한 비율 그대로.
 * 바닥을 올려 차이를 키워 보이게 하지 않는다(60 → 62.5kg 은 막대로도 딱 그만큼만 높아진다) — 숫자는 막대 위에 적는다.
 * 0 이하 · 숫자가 아닌 값 · null(막대를 비우는 날)은 0 — 다른 막대의 비율을 바꾸지 않는다.
 */
export function barScale(values: readonly (number | null)[]): number[] {
  const vals = values.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0));
  const max = Math.max(0, ...vals);
  if (max <= 0) return vals.map(() => 0);
  return vals.map((v) => v / max);
}
