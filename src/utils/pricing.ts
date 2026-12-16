/**
 * 연간 가격 환산(12/16, 필라이즈 벤치마크 4절) — 모두 실제 가격을 나눈 값. 화면 문구는 결제 화면(app/subscribe.tsx).
 *  · 월 환산 = 연 ÷ 12, 하루 환산 = 연 ÷ 365(내림 — 어림해서 더 싸 보이게 하지 않는다)
 *  · 절약 = 같은 요금제 월간 × 12 − 연간(우리 월간 요금과의 차이로만 말한다)
 *  · '커피 한 잔보다 적어요'는 하루 값에만 붙인다 — 월 환산가는 커피보다 비싸다
 */
export interface YearlyMath {
  perMonth: number;
  perDay: number;
  /** 월간 × 12 보다 덜 내는 돈 */
  save: number;
  /** 절약 비율(%) — 내림 */
  savePct: number;
}

/** 커피 한 잔 — 이보다 하루 값이 작을 때만 '커피 한 잔보다 적어요' */
export const COFFEE_KRW = 1500;

export function yearlyMath(yearAmount: number, monthAmount: number): YearlyMath | null {
  if (!(yearAmount > 0) || !(monthAmount > 0)) return null;
  const full = monthAmount * 12;
  const save = Math.max(0, Math.round(full - yearAmount));
  return {
    perMonth: Math.floor(yearAmount / 12),
    perDay: Math.floor(yearAmount / 365),
    save,
    savePct: Math.floor((save / full) * 100),
  };
}
