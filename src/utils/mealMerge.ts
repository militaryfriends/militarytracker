/**
 * 식사 기록(meals) — 서버에서 읽은 것과 기기에 있는 것 합치기 · 기기에 몇 건까지 들고 있나(2026-12-25 엣지 점검).
 * 순수 함수만 둔다(npm test 로 돈다).
 */
import type { MealRecord } from '../types';

/** 식단 탭에서 넘겨 볼 수 있는(적고 고칠 수 있는) 지난 날 수 */
export const MEAL_BACK_DAYS = 30;
/** 서버에서 한 번에 읽는 기록 수 — 30일 × 하루 8끼 */
export const MEAL_READ_MAX = 240;
/** 앱을 켠 동안 들고 있는 기록 수. 읽은 것(240)보다 넉넉해야 한다 — 80건이던 때는 하나 적을 때마다 지난 날들이 '기록 없음'이 됐다 */
export const MEAL_KEEP_MAX = 400;
/** 기기에 저장해 두는 기록 수 — 다시 켰을 때 서버를 읽기 전까지 보이는 것 */
export const MEAL_SAVED_MAX = 120;

const newestFirst = (a: MealRecord, b: MealRecord) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

/** 기록 하나 넣기 — 같은 끼니(createdAt)는 갈아끼우고, 기록 시각 순으로 둔다(지난 날을 채워도 그 자리에) */
export function putMeal(list: readonly MealRecord[], m: MealRecord): MealRecord[] {
  return [m, ...list.filter((x) => x.createdAt !== m.createdAt)].sort(newestFirst).slice(0, MEAL_KEEP_MAX);
}

/** 저장본에 남길 기록과, 그 저장본으로 다시 켰을 때 쓸 '마지막 읽은 시각'(잘라 냈으면 0 — 바로 다시 읽는다) */
export function savedMeals(list: readonly MealRecord[], mealsAt: number | undefined): { meals: MealRecord[]; mealsAt: number } {
  if (list.length <= MEAL_SAVED_MAX) return { meals: list.slice(), mealsAt: mealsAt ?? 0 };
  return { meals: list.slice(0, MEAL_SAVED_MAX), mealsAt: 0 };
}

export interface MealMarks {
  /** 아직 서버에 못 올린 저장 · 고침 — createdAt → 그 기록 */
  saves: Map<string, MealRecord>;
  /** 아직 서버에 못 올린 지우기 — createdAt */
  dels: Set<string>;
}

/**
 * 서버 답(fresh)에 기기 쪽 사정을 얹는다.
 *  · 지우기 대기 → 서버에 아직 있어도 뺀다
 *  · 저장 · 고침 대기 → 서버에 옛 값이 있어도 기기 값이 이긴다(고친 것이 옛 값으로 되돌아가 보이던 것)
 *  · 읽는 사이 이 기기에서 새로 적거나 고친 것(before 에 없거나 다른 객체인 것) → 남긴다, 지운 것 → 뺀다
 *  · 나머지는 서버가 맞다 — 다른 기기에서 지운 끼니가 이 기기에만 남지 않는다
 * before = 읽기 시작할 때의 기기 기록, now = 답이 온 지금의 기기 기록.
 */
export function mergeMeals(
  userId: string, fresh: readonly MealRecord[], before: readonly MealRecord[], now: readonly MealRecord[], marks: MealMarks,
): MealRecord[] {
  const had = new Map(before.filter((m) => m.userId === userId).map((m) => [m.createdAt, m]));
  const cur = new Map(now.filter((m) => m.userId === userId).map((m) => [m.createdAt, m]));
  const out = new Map(fresh.map((m) => [m.createdAt, m]));
  for (const [at, m] of cur) if (had.get(at) !== m) out.set(at, m);
  for (const at of had.keys()) if (!cur.has(at)) out.delete(at);
  for (const [at, m] of marks.saves) if (m.userId === userId) out.set(at, m);
  for (const at of marks.dels) out.delete(at);
  return [...out.values()].sort(newestFirst);
}

/**
 * from(createdAt) 뒤의 기록만 읽은 서버 답을 얹는다(12/28) — 그 구간은 위와 같은 규칙으로 서버와 맞추고, 그 앞 날들은 기기 것을 그대로 둔다.
 * 오늘 것만 읽어 오늘 · 코치 탭의 '먹은 양'을 맞출 때 쓴다(services/mealService.ts syncMealsToday).
 */
export function mergeMealsSince(
  userId: string, from: string, fresh: readonly MealRecord[], before: readonly MealRecord[], now: readonly MealRecord[], marks: MealMarks,
): MealRecord[] {
  const near = (m: MealRecord) => m.createdAt >= from;
  const day = mergeMeals(userId, fresh.filter(near), before.filter(near), now.filter(near), {
    saves: new Map([...marks.saves].filter(([, m]) => near(m))), dels: marks.dels,
  });
  return [...day, ...now.filter((m) => m.userId === userId && !near(m))];
}
