/**
 * 감량 목표면 유산소를 추천한다 (2026-12-05 대표: "체중 감량 목표인 사람들에게는 개인화 때 추천").
 *  · 감량 방식이 cut_fast(최대 감량)면 주 3~4회, cut(근육 유지 감량)면 주 2~3회.
 *    방식을 아직 안 골랐으면 목표(goal = 'cut')로 짐작해서 cut 처럼.
 *  · 처음(레벨 1)이거나 BMI 30 이상이면 무릎 편한 판(경사 6)부터.
 *  · 집에서만 운동하면(러닝머신 · 천국의 계단 없음) 추천하지 않는다.
 * 칼로리는 엔진(하루 목표 · 예상 몸)에 넣지 않는다 — 참고 표시만(src/data/cardio.ts).
 */
import { cardioById, type CardioRoutine } from '../data/cardio';
import type { UserProfile } from '../types';

export interface CardioRec {
  routine: CardioRoutine;
  /** "주 3~4회" */
  perWeek: string;
  /** 한 줄 이유 */
  why: string;
}

const num = (v?: string | number | null) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};

export function bmiOf(p: Pick<UserProfile, 'height' | 'weight'>): number | null {
  const h = num(p.height), w = num(p.weight);
  if (!h || !w || h < 100) return null;
  return w / ((h / 100) ** 2);
}

/** 이 사람한테 유산소를 추천할지 — 아니면 null */
export function cardioRec(p: UserProfile | null | undefined): CardioRec | null {
  if (!p) return null;
  const strategy = p.strategy ?? (p.goal === 'cut' ? 'cut' : undefined);
  if (strategy !== 'cut_fast' && strategy !== 'cut') return null;
  if (p.env === 'home') return null;

  const bmi = bmiOf(p);
  const gentle = p.level === 1 || (bmi != null && bmi >= 30);
  const id = gentle ? 'cardio_incline_easy' : strategy === 'cut_fast' ? 'cardio_stair_interval' : 'cardio_incline30';
  const routine = cardioById(id);
  if (!routine) return null;

  return {
    routine,
    perWeek: strategy === 'cut_fast' ? '주 3~4회' : '주 2~3회',
    why: gentle
      ? '처음엔 경사를 낮춰 무릎 부담 없이 시작해요'
      : '근력 운동 뒤나 쉬는 날에 해요',
  };
}

/** 감량 방식이면 루틴 목록에서 유산소 묶음을 위로 올린다 */
export const cardioFirst = (p: UserProfile | null | undefined) => cardioRec(p) != null;
