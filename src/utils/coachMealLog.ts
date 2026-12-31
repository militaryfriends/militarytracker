/**
 * 코치 식단 카드 → 식단 기록(12/28 대표: "각 탭이 모두 유기적으로 연결"). 회원이 [식단에 담기]를 눌렀을 때만 쓴다.
 * 숫자는 카드에 보인 값 그대로다. 이름으로 음식표를 다시 찾지 않는다 — 카드와 기록의 칼로리가 달라지지 않게.
 */
import type { MealEntryItem } from '../types';
import { cleanEntry } from './mealReuse';
import { MEAL_ITEMS_MAX } from './mealText';

const SLOTS = ['아침', '점심', '저녁', '간식'];

/** 담을 끼니 — 운동 전 · 후는 간식, 끼니를 모르는 '식단'은 지금 시각의 끼니 */
export function coachMealSlot(name: string, now: string): string {
  if (SLOTS.includes(name)) return name;
  return name.startsWith('운동') ? '간식' : now;
}

/** 카드의 음식 → 기록 항목. 단위 1 당 값은 카드의 kcal ÷ 양 */
export function coachMealItems(items: readonly { n: string; q: number; u: string; kcal: number; p: number; approx?: boolean }[]): MealEntryItem[] {
  return items.map(cleanEntry).filter((i): i is MealEntryItem => !!i).slice(0, MEAL_ITEMS_MAX);
}
