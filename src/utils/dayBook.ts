/**
 * 내 기록(달력) — 운동 · 식단 · 체중을 날짜로 모은다(2027-01-01 대표 "운동 기록, 식단 기록 한눈에, 깔끔하게").
 * 순수 함수만 둔다(시험 dayBook0101.test.ts). 날짜는 기록에 적힌 YYYY-MM-DD 그대로 쓴다.
 */
import type { MealRecord, WeightRecord, WorkoutLog } from '../types';
import { trained } from './pt';

const pad = (n: number) => String(n).padStart(2, '0');
/** 'YYYY-MM' 에서 n 달 뒤(앞) */
export function addYm(ym: string, n: number): string {
  const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
}
/** 그달의 마지막 날짜 */
export const lastDay = (ym: string): number => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();

/** 달력 줄 — 월요일부터, 그달이 아닌 칸은 null */
export function monthWeeks(ym: string): (string | null)[][] {
  const lead = (new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getDay() + 6) % 7;
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: lastDay(ym) }, (_, i) => `${ym}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** 처음 여는 화면 — 이번 주까지 n 주. 달이 막 시작된 날에도 비어 보이지 않게 달로 자르지 않는다 */
export function recentWeeks(today: string, n = 5): string[][] {
  const [y, m, d] = today.split('-').map(Number);
  const mon = d - ((new Date(y, m - 1, d).getDay() + 6) % 7) - (n - 1) * 7;
  const at = (i: number) => { const x = new Date(y, m - 1, mon + i); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, i) => at(w * 7 + i)));
}

/** 달력에 보이는 것 — null 은 최근 5주, 아니면 그달. 최근 5주가 이번 달을 다 담고 있으면 그 앞은 지난달이다 */
export type View = string | null;
const covered = (today: string) => recentWeeks(today)[0][0] <= `${today.slice(0, 7)}-01`;
export function prevView(v: View, today: string): string {
  return v ? addYm(v, -1) : covered(today) ? addYm(today.slice(0, 7), -1) : today.slice(0, 7);
}
export function nextView(v: View, today: string): View {
  if (!v) return null;
  const to = addYm(v, 1);
  return to > today.slice(0, 7) || (to === today.slice(0, 7) && covered(today)) ? null : to;
}

export interface DayBook { work: ReadonlySet<string>; meal: ReadonlySet<string> }
/** 어느 날에 무엇을 적었나 */
export function dayBook(logs: readonly WorkoutLog[], meals: readonly MealRecord[]): DayBook {
  return { work: new Set(logs.filter((l) => trained(l) || l.durationSec > 0).map((l) => l.date)), meal: new Set(meals.map((m) => m.date)) };
}
/** 이 날짜들 가운데 적은 날 수 */
export const countIn = (set: ReadonlySet<string>, days: readonly (string | null)[]): number => days.filter((d) => d && set.has(d)).length;

/** 하루 식단을 끼니 순서로 묶는다 — 같은 끼니를 두 번 적었으면 한 줄로 */
const ORDER = ['아침', '점심', '저녁', '간식']; // i18n-skip — 저장된 값
export interface MealRow { t: string; names: string[]; kcal: number; p: number }
export function mealRows(meals: readonly MealRecord[]): MealRow[] {
  const by = new Map<string, MealRow>();
  for (const m of [...meals].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
    const r = by.get(m.t) ?? { t: m.t, names: [], kcal: 0, p: 0 };
    by.set(m.t, { ...r, names: [...r.names, ...m.items.map((i) => i.n)], kcal: r.kcal + m.kcal, p: r.p + m.p });
  }
  const at = (t: string) => (ORDER.includes(t) ? ORDER.indexOf(t) : ORDER.length);
  return [...by.values()].sort((a, b) => at(a.t) - at(b.t));
}

/** 그날의 체중 — 하루에 여러 번 쟀으면 마지막 것 */
export function weightOn(weights: readonly WeightRecord[], date: string): number | null {
  const xs = weights.filter((w) => w.date === date);
  return xs.length ? xs.reduce((a, b) => ((a.createdAt ?? '') >= (b.createdAt ?? '') ? a : b)).kg : null;
}

/** 기기에 있는 것만으로 이날(from)부터 다 보여 줄 수 있나 — 가장 오래된 기록이 그날보다 뒤면 더 읽어야 한다 */
export const needsOlder = (from: string, oldest: string | undefined, full: boolean): boolean => full && (!oldest || oldest >= from);
