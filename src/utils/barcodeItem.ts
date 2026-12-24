/**
 * 바코드로 담기(12/24) — 서버 답(functions/src/barcode.ts)을 기록 한 줄로 바꾸는 계산.
 * 숫자는 전부 서버 음식표 값이다. 여기서는 양을 곱하고 모양을 맞출 뿐이다(순수 함수 — npm test 로 돈다).
 */
import type { MealEntryItem } from '../types';
import { cleanNut, nutFields } from './mealNut';

export interface BarItem {
  n: string;
  u: string;
  /** 처음 보여 줄 양(1개 · 100g) */
  q: number;
  k1: number;
  p1: number;
  /** 단위 1 의 무게(g · ml) — 개 단위일 때만 */
  g1?: number;
  /** 마실 것(g1 이 ml) */
  ml?: boolean;
  x?: Partial<Record<string, number>>;
  xe?: string[];
}

export interface BarAnswer {
  /** 표에 있는 바코드인가 · 이름으로 찾았나 */
  found: boolean;
  name?: string;
  maker?: string;
  item?: BarItem;
  /** 이름으로 찾기에서 이름 그대로 맞았나 */
  exact?: boolean;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** 서버 답을 믿을 수 있는 모양으로 — 꺼져 있거나 모양이 틀리면 null */
export function parseBarAnswer(raw: unknown): BarAnswer | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (r.enabled !== true) return null;
  const out: BarAnswer = { found: r.found === true };
  if (typeof r.name === 'string' && r.name.trim()) out.name = r.name.trim().slice(0, 60);
  if (typeof r.maker === 'string' && r.maker.trim()) out.maker = r.maker.trim().slice(0, 60);
  if (typeof r.exact === 'boolean') out.exact = r.exact;
  const it = (r.item && typeof r.item === 'object' ? r.item : null) as Record<string, unknown> | null;
  const k1 = num(it?.k1), p1 = num(it?.p1), q = num(it?.q);
  if (it && typeof it.n === 'string' && it.n.trim() && typeof it.u === 'string' && it.u && k1 != null && p1 != null && q != null && q > 0) {
    const x = cleanNut(it.x);
    const g1 = num(it.g1);
    out.item = {
      n: it.n.trim().slice(0, 40), u: it.u.slice(0, 6), q, k1, p1,
      ...(g1 ? { g1 } : {}),
      ...(it.ml === true ? { ml: true } : {}),
      ...(x ? { x, ...(Array.isArray(it.xe) ? { xe: it.xe.filter((k): k is string => typeof k === 'string') } : {}) } : {}),
    };
  }
  return out;
}

/** 양 조절 한 칸 — 개는 반 개, 무게는 10g(ml) */
export const barStep = (u: string): number => (u === 'g' || u === 'ml' ? 10 : 0.5);
export const barMax = (u: string): number => (u === 'g' || u === 'ml' ? 3000 : 30);

/** 양을 한 칸 올리거나 내린다 — 0 아래 · 너무 큰 양으로는 가지 않는다 */
export function barQty(u: string, q: number, dir: 1 | -1): number {
  const step = barStep(u);
  const next = Math.round((q + dir * step) / step) * step;
  return Math.min(barMax(u), Math.max(step, Number(next.toFixed(1))));
}

/** 서버가 준 한 줄 × 양 → 기록 한 줄 */
export function barMealItem(it: BarItem, q: number): MealEntryItem {
  const qq = Math.min(barMax(it.u), Math.max(barStep(it.u), q));
  return {
    n: it.n.slice(0, 40), q: qq, u: it.u,
    kcal: Math.round(it.k1 * qq), p: Math.round(it.p1 * qq),
    k1: it.k1, p1: it.p1,
    ...nutFields(it),
  };
}

/** 포장지를 보고 직접 적은 한 줄(1개 기준) — 숫자가 말이 안 되면 null */
export function manualMealItem(name: string, kcalText: string, pText: string): MealEntryItem | null {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  const kcal = Number(kcalText.replace(/,/g, '').trim());
  const p = pText.trim() === '' ? 0 : Number(pText.replace(/,/g, '').trim());
  if (!n || !Number.isFinite(kcal) || kcal < 0 || kcal >= 5000 || !Number.isFinite(p) || p < 0 || p >= 500) return null;
  if (kcalText.trim() === '') return null;
  return { n, q: 1, u: '개', kcal: Math.round(kcal), p: Math.round(p), k1: Math.round(kcal), p1: Math.round(p * 10) / 10 };
}
