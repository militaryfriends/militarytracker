/**
 * '이 몸 유지하기'(12/29 대표 승인) : 목표 몸에 닿은 뒤 더 바꾸고 싶지 않은 사람의 숫자. 새로 계산하지 않고 엔진의 유지 단계를 그대로 쓴다.
 * 식단 탭이 이미 유지 칼로리로 바뀌었으면 그 숫자를 그대로 보인다(숫자는 한 곳에서만). 아직이면 지금 몸으로 계산하고, 식단 탭과 다르다고 말한다.
 */
import type { BodyProject } from '../types';
import { activityFactorOf, phaseNutrition } from './projection';
import { nutritionPoint } from './reach';

/**
 * 지키는 동안의 운동 날. 젊은 사람(20~35세)은 양을 3분의 1로 줄여도 늘린 근육이 지켜졌고, 60~75세는 지켜지지 않았다
 * (Bickel 2011, PMID 21131862 · data/sources.ts). 그래서 60세부터는 줄이라고 하지 않는다
 */
export const KEEP_DAYS = 3;
export const KEEP_LESS_UNTIL = 60;
export interface KeepPlan {
  kcal: number; proteinG: number;
  /** 이 숫자가 기준으로 삼은 주 운동 날 */
  days: number;
  /** 운동을 줄여도 된다고 말해도 되는 나이인가 · 주 3번으로 줄이면 달라지는 숫자. 이미 그만큼이거나 적으면 null */
  ease: boolean; less: number | null;
  /** 식단 탭의 목표와 같은 숫자인가 */
  same: boolean;
}
/** diet = 지금 식단 탭의 하루 목표(calcBodyStats) */
export function keepPlan(p: BodyProject, now: { weightKg: number; nffmi: number }, diet: { kcal: number; protein: number } | null, at = Date.now()): KeepPlan {
  const i = p.input;
  const of = (days: number) => phaseNutrition('keep', { sex: i.sex, age: i.age, heightCm: i.heightCm, weightKg: now.weightKg, days, level: i.level, nffmi: now.nffmi });
  const mine = of(i.days);
  const same = !!diet && p.status === 'active' && nutritionPoint(p, Math.floor((at - Date.parse(p.startedAt)) / (30.44 * 86_400_000))).phase === 'keep';
  const kcal = same ? diet!.kcal : mine.kcal;
  const drop = mine.kcal - of(KEEP_DAYS).kcal;
  return { kcal, proteinG: same ? diet!.protein : mine.proteinG, days: i.days, ease: i.age < KEEP_LESS_UNTIL, less: i.age < KEEP_LESS_UNTIL && activityFactorOf(i.days) > activityFactorOf(KEEP_DAYS) ? kcal - drop : null, same };
}
