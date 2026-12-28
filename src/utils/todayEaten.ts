import type { MealRecord } from '../types';

/** 그날 먹은 양 — 기록이 없으면 null(0 과 다르다). 오늘 탭의 '오늘 식단' 줄이 쓴다. 기기에 있는 기록만 본다 */
export function eatenOn(meals: readonly MealRecord[], uid: string | undefined, date: string): { kcal: number; p: number } | null {
  const mine = meals.filter((m) => m.date === date && m.userId === uid);
  if (!uid || !mine.length) return null;
  return { kcal: Math.round(mine.reduce((a, m) => a + m.kcal, 0)), p: Math.round(mine.reduce((a, m) => a + m.p, 0)) };
}
