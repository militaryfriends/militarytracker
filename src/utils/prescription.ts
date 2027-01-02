/**
 * 처방(세트 · 반복 · 남길 반복 RIR) — 레벨은 종목이 아니라 강도를 바꾼다(대표 피드백 10/31 3절 원칙 1).
 * 플랜 · 홈 · 세션 · 루틴 화면이 모두 이 값을 쓴다(화면마다 숫자가 다르던 문제).
 *   입문: 세트 −1(최소 2) · RIR 3 — 동작을 익히는 강도
 *   중급: 기본 세트 · RIR 2
 *   상급: 고중량 복합(휴식 120초 이상)은 세트 +1 · RIR 1
 * 반복 범위는 종목 DB 값 그대로(종목 성격에 맞춘 값).
 */
import type { Exercise } from '../data/exercises';
import { t } from '../i18n';
import { restFor } from './restPref';
import { recRest } from './restRule';

export type Lv = 1 | 2 | 3;

export interface Rx {
  sets: number;
  reps: string;
  rir: number;
  rest: number;
}

/** 루틴의 그날에 회원이 정해 둔 세트 수(PlanDay.sets, 2027-01-02) */
export type DaySets = Readonly<Record<string, number>>;
/** 루틴에서 정할 수 있는 한 종목 세트 수. 운동 중에는 더 늘릴 수 있다 */
export const MAX_PLAN_SETS = 10;
export const clampSets = (n: number): number => Math.min(MAX_PLAN_SETS, Math.max(1, Math.round(n)));
/**
 * 그날의 세트 수 한 벌 — 회원이 정한 수(sets)가 먼저, 없으면 앱이 이 회원에게 맞춘 수(auto, utils/volume.ts).
 * 세트 수가 필요한 곳은 모두 day.sets 대신 이것을 넘긴다. 같은 날이면 같은 객체를 돌려준다(화면이 헛되이 다시 그리지 않게).
 */
const merged = new WeakMap<object, DaySets>();
export function daySets(d: { sets?: Record<string, number>; auto?: Record<string, number> } | null | undefined): DaySets | undefined {
  if (!d?.auto) return d?.sets;
  if (!d.sets) return d.auto;
  const had = merged.get(d);
  if (had) return had;
  const both = { ...d.auto, ...d.sets };
  merged.set(d, both);
  return both;
}
/** own 을 주면 회원이 정한 세트 수가 먼저다. 저장된 값이 이상하면(0 · 글자) 앱이 정한 수 */
const ownSets = (id: string, own?: DaySets | null): number | null => {
  const n = own?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? clampSets(n) : null;
};

export function prescription(e: Exercise, level: Lv = 2, own?: DaySets | null): Rx {
  const sets = ownSets(e.id, own) ?? (level === 1 ? Math.max(2, e.s - 1) : level === 3 && e.rest >= 120 ? e.s + 1 : e.s);
  const rir = level === 1 ? 3 : level === 3 ? 1 : 2;
  // 휴식은 종목 표 값이 아니라 권장 휴식(restRule.ts — 표의 크기 구분은 그대로, 값만 연구 범위로). 위 세트 +1 판정은 표 값 그대로
  return { sets, reps: e.r, rir, rest: recRest(e, level) };
}

/** 처방 횟수의 첫 숫자 — '10-12' → '10', '30-60초' → '30'. 아무것도 안 넣고 ✓ 를 누르면 이 값으로 기록한다(12/21) */
export const targetReps = (r: string): string => r.match(/\d+/)?.[0] ?? '';

/** "4세트 × 6-10회" — 시간 종목(초)은 '회'를 붙이지 않는다 */
export const repsText = (r: string) => (/[초회]$/.test(r) ? r : t('{r}회', { r }));
export const rxText = (rx: Rx) => t('{sets}세트 × {repsText}', { sets: rx.sets, repsText: repsText(rx.reps) });
/** RIR 을 풀어 쓴 안내 — "마지막 세트도 2회 더 할 수 있을 때 멈추기" */
export const rirText = (rx: Rx) => t('세트마다 {rir}회 정도 여유를 남기는 무게', { rir: rx.rir });

/** 세트 하나 하는 데 드는 시간(초) — 휴식은 따로(아래 restFor) */
export const SET_WORK_SEC = 40;

/**
 * 운동 시간 예상 — 앱의 '약 N분'은 전부 여기서 센다(12/22: 홈 '오늘 할 일' · 운동 탭은 '세트 × 2.4분', 루틴 카드는
 * '세트 × (40초 + 휴식)', 루틴 하루 화면은 같은 식인데 5분 단위가 아니어서, 같은 운동이 화면마다 다른 분으로 보였다).
 *
 * 식: 세트마다 수행 40초 + 그 세트 뒤 휴식. 휴식은 운동 화면 휴식 타이머가 실제로 세는 값과 같다 —
 * 이 계정이 그 종목에 ±15초로 맞춰 둔 값(restPrefs, appStore.restByUser)이 있으면 그 값, 없으면 종목 권장 휴식(e.rest).
 * 세트 수는 운동을 시작할 때 만들어지는 세트 수(회원이 정한 수, 없으면 레벨별)와 같다. 붙인 묶음(부위 집중 루틴)은 그날 ids 안에
 * 이미 들어 있어 따로 더하지 않는다. 유산소는 타이머가 단계 시간 합을 그대로 세므로 cardioMinutes(src/data/cardio.ts)를 쓴다.
 * 끝낸 운동의 '걸린 시간'(실측 durationSec)은 여기서 세지 않는다.
 */
export function sessionSeconds(exs: readonly Exercise[], level: Lv = 2, restPrefs?: unknown, own?: DaySets | null): number {
  return exs.reduce((a, e) => {
    const rx = prescription(e, level, own);
    return a + rx.sets * (restFor(restPrefs, e.id, rx.rest) + SET_WORK_SEC);
  }, 0);
}

/** 초 → '약 N분' 의 N — 5분 단위, 최소 10분 */
export const roundMinutes = (sec: number): number => Math.max(10, Math.round(sec / 60 / 5) * 5);

/** 한 세션 예상 시간(분) — 홈 · 운동 탭 · 루틴 카드 · 루틴 상세 · 루틴 하루 화면이 모두 이 값을 보인다 */
export function sessionMinutes(exs: readonly Exercise[], level: Lv = 2, restPrefs?: unknown, own?: DaySets | null): number {
  return roundMinutes(sessionSeconds(exs, level, restPrefs, own));
}
