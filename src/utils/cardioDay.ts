/**
 * 요일 루틴에 넣는 유산소(2027-01-01 대표: "종목 추가에는 안 보이나 봐 … 원하면 루틴에서 빼거나 임의로 추가") — 순수 함수.
 *
 * PlanDay.cardio 의 뜻: 없음 = 손대지 않은 날(감량 회원이면 추천이 들어간다) · 목록 = 회원이 정한 것 · 빈 목록 = 회원이 뺀 것.
 * 추천은 저장하지 않는다 : 목표나 방식이 바뀌면 저절로 따라 바뀌고, 뺀 날에는 다시 나타나지 않는다.
 * 종목(ids)에 섞지 않는 까닭 : 세트가 없어 운동 화면 · 부위 균형 · 코치 서버가 모두 '모르는 종목'으로 읽는다.
 */
import { cardioById } from '../data/cardio';
import { exForLog } from '../data/exercises';
import type { Plan, PlanDay } from '../types';
import type { CardioRec } from './cardioRec';

export const MAX_DAY_CARDIO = 3;

/** 저장본 다듬기 — 배열이 아니면 '손대지 않음' */
export const normDayCardio = (v: unknown): string[] | undefined =>
  (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!cardioById(x)))].slice(0, MAX_DAY_CARDIO) : undefined);

const legs = (d: PlanDay): number => (d.ids.length ? d.ids.filter((id) => exForLog(id)?.part === 'legs').length / d.ids.length : 1);
/** 추천 유산소를 넣을 날 — 루틴이 더 많은 날이면 하체를 많이 하는 날부터 뺀다(걷기 · 계단도 다리로 한다) */
export function recDays(plan: Pick<Plan, 'days'>, times: number): number[] {
  const all = plan.days.map((_, i) => i);
  if (all.length <= times) return all;
  return [...all].sort((a, b) => legs(plan.days[a]) - legs(plan.days[b]) || a - b).slice(0, times).sort((a, b) => a - b);
}

export interface DayCardio { id: string; /** 회원이 정한 것이 아니라 추천으로 들어가 있다 */ auto: boolean }
/** 그날 할 유산소 */
export function cardioDayOf(plan: Pick<Plan, 'days'> | null | undefined, idx: number, rec: CardioRec | null): DayCardio[] {
  const day = plan?.days[idx];
  if (!day) return [];
  if (day.cardio) return day.cardio.map((id) => ({ id, auto: false }));
  return rec && recDays(plan!, rec.times).includes(idx) ? [{ id: rec.routine.id, auto: true }] : [];
}

const put = (plan: Plan, idx: number, cardio: string[]): Plan =>
  ({ ...plan, days: plan.days.map((d, i) => (i === idx ? { ...d, cardio } : d)) });
/** 그날에 더한다 — 들어가 있던 추천도 함께 남긴다. 이미 있거나 가득 찼으면 그대로 */
export function addCardio(plan: Plan, idx: number, id: string, rec: CardioRec | null): Plan {
  const now = cardioDayOf(plan, idx, rec).map((x) => x.id);
  if (!plan.days[idx] || !cardioById(id) || now.includes(id) || now.length >= MAX_DAY_CARDIO) return plan;
  return put(plan, idx, [...now, id]);
}
/** 그날에서 뺀다 — 추천을 뺐으면 빈 목록이 남아 다시 들어오지 않는다 */
export function removeCardio(plan: Plan, idx: number, id: string, rec: CardioRec | null): Plan {
  const now = cardioDayOf(plan, idx, rec).map((x) => x.id);
  return now.includes(id) ? put(plan, idx, now.filter((x) => x !== id)) : plan;
}

/**
 * 루틴을 통째로 바꿀 때(재구성 · 루틴 적용 · AI) 회원이 넣고 뺀 유산소를 새 루틴의 같은 차례 날로 옮긴다.
 * 새 루틴에 날이 더 많으면 그 날들은 손대지 않은 날이다. 다만 모든 날에서 뺀 사람에게는 새 날에도 넣지 않는다.
 */
export function carryCardio(old: Plan | null | undefined, next: Plan): Plan {
  if (!old || next.days.some((d) => d.cardio) || !old.days.some((d) => d.cardio)) return next;
  const off = old.days.every((d) => d.cardio && !d.cardio.length);
  return { ...next, days: next.days.map((d, i) => {
    const was = old.days[i]?.cardio ?? (off ? [] : undefined);
    return was ? { ...d, cardio: [...was] } : d;
  }) };
}
