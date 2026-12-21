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

export type Lv = 1 | 2 | 3;

export interface Rx {
  sets: number;
  reps: string;
  rir: number;
  rest: number;
}

export function prescription(e: Exercise, level: Lv = 2): Rx {
  const sets = level === 1 ? Math.max(2, e.s - 1) : level === 3 && e.rest >= 120 ? e.s + 1 : e.s;
  const rir = level === 1 ? 3 : level === 3 ? 1 : 2;
  return { sets, reps: e.r, rir, rest: e.rest };
}

/** 처방 횟수의 첫 숫자 — '10-12' → '10', '30-60초' → '30'. 아무것도 안 넣고 ✓ 를 누르면 이 값으로 기록한다(12/21) */
export const targetReps = (r: string): string => r.match(/\d+/)?.[0] ?? '';

/** "4세트 × 6-10회" — 시간 종목(초)은 '회'를 붙이지 않는다 */
export const repsText = (r: string) => (/[초회]$/.test(r) ? r : t('{r}회', { r }));
export const rxText = (rx: Rx) => t('{sets}세트 × {repsText}', { sets: rx.sets, repsText: repsText(rx.reps) });
/** RIR 을 풀어 쓴 안내 — "마지막 세트도 2회 더 할 수 있을 때 멈추기" */
export const rirText = (rx: Rx) => t('세트마다 {rir}회 정도 여유를 남기는 무게', { rir: rx.rir });

/** 한 세션 예상 시간(분) — 운동 탭과 같은 공식: 세트 수 × 2.4분, 5분 단위, 최소 10분 */
export function sessionMinutes(exs: readonly Exercise[], level: Lv = 2): number {
  const sets = exs.reduce((a, e) => a + prescription(e, level).sets, 0);
  return Math.max(10, Math.round((sets * 2.4) / 5) * 5);
}
