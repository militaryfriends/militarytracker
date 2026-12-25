/**
 * 음식표에 없는 음식(moreFoods — 믹스커피 · 박카스 · 하이볼 · 군대리아 …)을 골라 담기의 한 줄로(12/25).
 * 값과 까닭은 moreFoods.ts 한 곳에 있다 — 글로 적기(서버)와 같은 표라 어디서 담아도 숫자가 같다.
 */
import type { MealEntryItem } from '../types';
import { MORE_FOODS, moreUnits, moreWhy, type MoreFood } from './moreFoods';
import { toReused } from './mealReuse';
import type { Reused } from './eatGuide';
import { findKey } from './foodFind';
import { tr } from '../i18n';
import { NUT_KEYS, type MealNut, type NutKey } from './mealNut';

/** 이름만 적었을 때의 양 그대로 기록 한 줄 */
export function moreEntry(f: MoreFood): MealEntryItem {
  const { kcal, p, ...rest } = f.v;
  const q = f.q ?? 1;
  const x: MealNut = {};
  for (const k of NUT_KEYS) { const v = (rest as Partial<Record<NutKey, number>>)[k]; if (v != null) x[k] = Number(((v * f.g) / 100).toPrecision(4)); }
  const keys = Object.keys(x) as NutKey[];
  const us = moreUnits(f);
  return {
    n: f.n, q, u: f.u, k1: (kcal * f.g) / 100, p1: (p * f.g) / 100,
    kcal: Math.round((q * kcal * f.g) / 100), p: Math.round((q * p * f.g) / 100),
    ...(f.why ? { approx: true, sure: 'low' as const } : { sure: 'mid' as const }),
    ...(keys.length ? { x, ...(f.why ? { xe: keys } : {}) } : {}),
    ...(Object.keys(us).length > 1 ? { us } : {}),
  };
}

export interface MoreRow { prefix: ''; it: Reused; nk: string; name: string; alt?: string }

/** 추정치로 적힌 기록이면 그 까닭(고른 언어로) — 아니면 undefined. 칼로리를 직접 고친 기록(성분이 떼어진 것)은 회원의 값이라 아니다 */
export function whyText(rec: MealEntryItem): string | undefined {
  const why = rec.approx && rec.xe?.length ? moreWhy(rec.n) : null;
  return why ? tr(why) : undefined;
}

/** 찾기 표에 넣을 줄들 — 다른 이름(맥심 · 짬밥)으로도 찾아진다. skip: 이미 표에 있는 이름 */
export function moreRows(skip: ReadonlySet<string>): MoreRow[] {
  return MORE_FOODS.filter((f) => !skip.has(findKey(f.n))).map((f) => {
    const name = findKey(f.n);
    const keys = [...new Set([name, findKey(tr(f.n))])];
    const rec = moreEntry(f);
    return { prefix: '', it: { ...toReused(rec), more: true, ...(f.why ? { ke: true as const, pe: rec.p } : {}) }, nk: keys.join('|'), name, ...(f.a ? { alt: f.a.split('|').map(findKey).join('|') } : {}) };
  });
}
