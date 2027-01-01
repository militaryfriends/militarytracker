/**
 * 감량 목표면 유산소를 추천한다 (2026-12-05 대표: "체중 감량 목표인 사람들에게는 개인화 때 추천").
 *  · 감량 방식이 cut_fast(최대 감량)면 주 3~4회, cut(근육 유지 감량)면 주 2~3회.
 *    방식을 아직 안 골랐으면 목표(goal = 'cut')로 짐작해서 cut 처럼.
 *  · 방식은 목표 이름(goalLabel) · 하루 칼로리(calcBodyStats)와 같은 순서로 본다(12/24):
 *    진행 중인 프로젝트의 방식 → 내 정보에 저장된 방식. 만 15~17세가 예전에 저장한 '최대 감량'은 근육 유지 감량으로.
 *  · 처음(레벨 1)이거나 BMI 30 이상이면 무릎 편한 판(경사 6)부터.
 *  · 무릎 · 발목 · 고관절 · 허리가 아프다고 골라 두었으면(운동 조절) 역시 경사 6 — 이 판의 설명이 '무릎이 불편한 날'인데 이어져 있지 않았다(12/25).
 *  · 집에서만 운동하면(러닝머신 · 천국의 계단 없음) 추천하지 않는다.
 *  · 회원이 다른 유산소를 골라 두었으면(appStore.cardioPick) 그것을 보인다(1/1 회원 의견: 경사가 안 되는 러닝머신).
 *    아픈 곳이 있는 동안은 뛰거나 오르는 것(low 가 아닌 것)은 고른 것이어도 미룬다 — 다 나으면 다시 그것으로 돌아온다.
 * 칼로리는 엔진(하루 목표 · 예상 몸)에 넣지 않는다 — 참고 표시만(src/data/cardio.ts).
 */
import { CARDIO_ROUTINES, cardioById, type CardioRoutine } from '../data/cardio';
import type { Joint } from '../data/joints';
import { expectedPoint, youngForFastCut, type Strategy } from './projection';
import { tailOf } from './reach';
import type { BodyProject, UserProfile } from '../types';

export interface CardioRec {
  routine: CardioRoutine;
  /** "주 3~4회" */
  perWeek: string;
  /** 루틴에 넣어 둘 날 수 — perWeek 의 위쪽 */
  times: number;
  /** 한 줄 이유 */
  why: string;
  /** 회원이 직접 고른 것인가 */
  mine: boolean;
  /** 우리가 권하는 것 — 고른 것이 있어도 목록에 '추천'으로 보인다 */
  base: CardioRoutine;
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

/**
 * 유산소를 고를 때 보는 방식 — 화면의 목표 이름과 어긋나지 않게 같은 순서로 정한다.
 * 프로젝트를 벌크업으로 바꿨는데 내 정보에 예전 감량 방식이 남아 있으면 유산소를 권하지 않는다(반대도 같다).
 */
export function cardioStrategy(p: UserProfile, project?: BodyProject | null): Strategy | undefined {
  // 체크인에서 목표 몸에 닿았으면 감량은 끝났다 — 식단이 '고정'으로 바뀌는 것과 같은 기준(12/24)
  if (project && project.status === 'active' && (project.reachedAt || project.cutDoneAt)) return undefined;
  // 감량 카드의 린매스업 달(12개월 카드, 12/23)에는 '감량 계획엔 주 3~4회'를 권하지 않는다
  if (project && project.status === 'active' && tailOf(project)) {
    const month = Math.floor((Date.now() - Date.parse(project.startedAt)) / (30.44 * 86_400_000));
    if (expectedPoint(project.track, project.trackOffset, month).phase === 'gain') return undefined;
  }
  if (project && project.status === 'active' && project.strategy) return project.strategy;
  const st: Strategy | undefined = (p.goal as string) === 'habit' ? undefined : p.strategy ?? (p.goal === 'cut' ? 'cut' : undefined);
  return st === 'cut_fast' && youngForFastCut(Number(p.age)) ? 'cut' : st;
}

/** 걷기 · 계단에서 힘이 실리는 곳 */
const WALK_JOINTS: readonly Joint[] = ['knee', 'ankle', 'hip', 'back'];

export const soreLegs = (pain: readonly Joint[]): boolean => pain.some((j) => WALK_JOINTS.includes(j));

/** 바꿔 고를 수 있는 유산소 — 아픈 곳이 있는 동안은 뛰거나 오르지 않는 것만 */
export const cardioChoices = (pain: readonly Joint[] = []): CardioRoutine[] =>
  (soreLegs(pain) ? CARDIO_ROUTINES.filter((c) => c.low) : [...CARDIO_ROUTINES]);

/** 이 사람한테 유산소를 추천할지 — 아니면 null. pain = 지금 아프다고 골라 둔 곳 · pick = 회원이 골라 둔 유산소 */
export function cardioRec(p: UserProfile | null | undefined, project?: BodyProject | null, pain: readonly Joint[] = [], pick?: string | null): CardioRec | null {
  if (!p) return null;
  const strategy = cardioStrategy(p, project);
  if (strategy !== 'cut_fast' && strategy !== 'cut') return null;
  if (p.env === 'home') return null;

  const bmi = bmiOf(p);
  const sore = soreLegs(pain);
  const gentle = sore || p.level === 1 || (bmi != null && bmi >= 30);
  const id = gentle ? 'cardio_incline_easy' : strategy === 'cut_fast' ? 'cardio_stair_interval' : 'cardio_incline30';
  const base = cardioById(id);
  if (!base) return null;
  const own = pick ? cardioChoices(pain).find((c) => c.id === pick) : undefined;
  const routine = own ?? base;
  const mine = !!own && own.id !== base.id;

  return {
    routine,
    perWeek: strategy === 'cut_fast' ? '주 3~4회' : '주 2~3회',
    times: strategy === 'cut_fast' ? 4 : 3,
    mine,
    base,
    why: mine
      ? '직접 고른 유산소예요. 근력 운동 뒤나 쉬는 날에 해요'
      : sore
      ? '아픈 곳이 있는 동안은 경사를 낮춰 걸어요'
      : gentle
      ? '처음엔 경사를 낮춰 무릎 부담 없이 시작해요'
      : '근력 운동 뒤나 쉬는 날에 해요',
  };
}

/** 감량 방식이면 루틴 목록에서 유산소 묶음을 위로 올린다 */
export const cardioFirst = (p: UserProfile | null | undefined, project?: BodyProject | null) => cardioRec(p, project) != null;
