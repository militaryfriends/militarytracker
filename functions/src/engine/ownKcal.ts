// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/ownKcal.ts. 고친 뒤 npm run engine:sync
/**
 * 하루 목표 칼로리를 직접 정하기(2027-01-01 의견 "3300칼로리 먹고 싶은데 … 그런 게 없네요").
 *
 * 앱 계산(projection.ts phaseNutrition)은 그대로 두고, 회원이 정한 숫자가 있으면 그것을 목표로 쓴다. 단백질은 체중에서 나온 값 그대로이고
 * 탄수화물 · 지방만 새 칼로리에 맞춰 다시 나눈다(body.ts calcBodyStats). 앱 화면 · AI 식단 · 코치가 모두 같은 숫자를 본다.
 *  · 어느 계획에서 정했는지(at = 방식:단계)를 같이 적는다 — 벌크업에서 정한 3,300kcal 가 감량으로 바꾼 뒤에도 남아 있지 않게.
 *    계획이나 단계가 바뀌면 적어 둔 숫자는 쓰지 않고 앱 계산으로 돌아간다.
 *  · 너무 적게는 정할 수 없다: 기초대사량 · 남 1,500 / 여 1,200 · 주 체중의 1%보다 빨리 빠지는 숫자 아래는 막는다.
 *    만 18세 미만과 저체중은 앱 계산(또는 유지 칼로리)보다 적게 정할 수 없다.
 * 앱과 서버(projectDiet)가 같은 파일을 쓴다 — scripts/engine-sync.mjs 가 functions/src/engine/ 로 복사한다.
 */
import { FAST_CUT_MIN_AGE, FAST_LOSS_WEEKLY, KCAL_FLOOR, LEAN_KCAL, STRATEGY, SURPLUS_STORED, UNDERWEIGHT_BMI, bmiOf, monthlyMuscle, type NutritionCtx, type Phase, type Strategy } from './projection';

/** 회원이 정한 목표 — n: 하루 kcal, at: 정할 때의 '방식:단계'(ownAt) */
export interface OwnKcal { n: number; at: string }

export const ownAt = (strategy: Strategy | null | undefined, phase: Phase): string => `${strategy ?? 'none'}:${phase}`;

/** 정할 수 있는 폭 — careful: 아래를 앱 계산으로 막은 몸(만 18세 미만 · 저체중) */
export interface KcalRange { min: number; max: number; careful: boolean }

const DAYS_PER_MONTH = 30.44;
const FAT_KCAL = 7700;
/** 유지 칼로리보다 이만큼까지 더 정할 수 있다 — 계산이 몸보다 적게 나오는 사람(일이 고된 사람)도 있다 */
const OVER_MAX = 1500;
export const OWN_KCAL_MAX = 6000;

export function kcalRange(c: NutritionCtx, auto: { kcal: number; tdee: number }): KcalRange {
  const bmr = 10 * c.weightKg + 6.25 * c.heightCm - 5 * c.age + (c.sex === 'male' ? 5 : -161);
  const careful = c.age < FAST_CUT_MIN_AGE || bmiOf(c.weightKg, c.heightCm) < UNDERWEIGHT_BMI;
  const low = Math.max(KCAL_FLOOR[c.sex], bmr, auto.tdee - (c.weightKg * FAST_LOSS_WEEKLY * FAT_KCAL) / 7, careful ? Math.min(auto.kcal, auto.tdee) : 0);
  return {
    min: Math.min(auto.kcal, Math.ceil(low / 10) * 10),
    max: Math.max(auto.kcal, Math.min(OWN_KCAL_MAX, Math.floor((auto.tdee + OVER_MAX) / 10) * 10)),
    careful,
  };
}

/** 쓸 목표 — 정한 것이 없거나 다른 계획에서 정했으면 null(앱 계산을 쓴다) */
export function ownKcalOf(own: OwnKcal | null | undefined, at: string, r: KcalRange): number | null {
  if (!own || own.at !== at || !Number.isFinite(own.n) || own.n <= 0) return null;
  return Math.min(r.max, Math.max(r.min, Math.round(own.n / 10) * 10));
}

/**
 * 이만큼 먹으면 한 달에 몸이 얼마나 달라지나(어림) — 카드와 같은 상수로 계산한다: 더 먹은 것의 절반이 몸에 남고, 근육은 한 달에 붙는 한도까지만,
 * 나머지는 체지방. 덜 먹은 것은 7,700kcal 에 1kg. fat 은 그중 체지방(늘 때만).
 */
export function monthlyChange(c: NutritionCtx, tdee: number, kcal: number): { kg: number; fatKg: number } {
  const day = kcal - tdee;
  if (day <= 0) return { kg: (day * DAYS_PER_MONTH) / FAT_KCAL, fatKg: 0 };
  const kept = day * DAYS_PER_MONTH * SURPLUS_STORED;
  const top = monthlyMuscle(c.sex, c.level, c.nffmi);
  // 천천히(린매스업) · 빠르게(벌크업) 카드의 근육 몫과 지방 비율을 지나는 선
  const slow = { lean: top * (STRATEGY.leanmass.leanShare ?? 1), fat: STRATEGY.leanmass.fatRatio ?? 0.5 };
  const per = LEAN_KCAL + slow.fat * FAT_KCAL;
  const at1 = slow.lean * per;
  const at2 = top * (LEAN_KCAL + (STRATEGY.bulk.fatRatio ?? 1) * FAT_KCAL);
  const lean = kept <= at1 ? kept / per : slow.lean + (top - slow.lean) * Math.min(1, (kept - at1) / Math.max(1, at2 - at1));
  const fatKg = (kept - lean * LEAN_KCAL) / FAT_KCAL;
  return { kg: lean + fatKg, fatKg };
}
