/**
 * 부대 식단(12/25) — 서버 답(functions/src/mess.ts)을 골라 담기의 줄로 바꾸는 계산. 순수 함수만(npm test 로 돈다).
 * 열량은 국방부 공개 식단표 값 그대로, 단백질과 나머지 성분은 같은 이름 음식의 비율로 추정한 값이다(pe · xe).
 */
import type { EatItem, Slot } from './eatGuide';
import { cleanNut, NUT_KEYS, type NutKey } from './mealNut';

/** b 아침 · l 점심 · d 저녁 · x 증식 · 특식 */
export type MessSlot = 'b' | 'l' | 'd' | 'x';
export const MESS_SLOT: Record<Slot, MessSlot> = { 아침: 'b', 점심: 'l', 저녁: 'd', 간식: 'x' };

export interface MessUnit { id: string; n: string }
export interface MessDay {
  units: MessUnit[];
  meals: Partial<Record<MessSlot, EatItem[]>>;
  /** 이 부대 식단이 있는 마지막 날 — 'YYYY-MM-DD' */
  until?: string;
}

const pos = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);

function item(raw: unknown): EatItem | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = typeof r.n === 'string' ? r.n.trim().slice(0, 40) : '';
  const kcal = pos(r.kcal, 3000);
  if (!n || !kcal) return null;
  const pe = pos(r.p, 300);
  const x = cleanNut(r.x);
  return {
    n, kcal, p: null, g: 0, k: 'm', per100: false, whole: false, ml: false, mfds: false, u: '인분',
    ...(pe != null ? { pe } : {}),
    ...(x ? { x, xe: NUT_KEYS.filter((k): k is NutKey => x[k] != null) } : {}),
  };
}

/** 서버 답을 믿을 수 있는 모양으로 — 꺼져 있거나 모양이 틀리면 null */
export function parseMessAnswer(raw: unknown): MessDay | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (r.enabled !== true || !Array.isArray(r.units)) return null;
  const units = (r.units as unknown[]).flatMap((u) => (Array.isArray(u) && typeof u[0] === 'string' && typeof u[1] === 'string' ? [{ id: u[0], n: u[1] }] : []));
  if (!units.length) return null;
  const day = (r.day && typeof r.day === 'object' ? r.day : {}) as Record<string, unknown>;
  const meals: MessDay['meals'] = {};
  for (const k of ['b', 'l', 'd', 'x'] as const) {
    const list = Array.isArray(day[k]) ? (day[k] as unknown[]).map(item).filter((x): x is EatItem => !!x).slice(0, 20) : [];
    if (list.length) meals[k] = list;
  }
  return { units, meals, ...(typeof r.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.until) ? { until: r.until } : {}) };
}

/** 한 끼 합 — 단백질은 추정. 하나라도 모르면 miss 에 센다 */
export function messSum(items: EatItem[]): { kcal: number; p: number; miss: number } {
  return items.reduce((a, it) => ({ kcal: a.kcal + it.kcal, p: a.p + (it.pe ?? 0), miss: a.miss + (it.pe == null ? 1 : 0) }), { kcal: 0, p: 0, miss: 0 });
}
