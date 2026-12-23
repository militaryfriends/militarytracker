/**
 * 기록 항목의 나머지 영양 성분(12/23) — 탄수화물 · 지방 · 당류 · 나트륨 · 무기질 · 비타민.
 *
 * 값은 서버 음식표가 공식 자료(식약처 식품영양성분 DB)에서 준 것만 싣는다. 항목마다 '단위 1 당'으로 들고 있어
 * 양을 고치면 같이 움직인다. 공식 자료에 없는 성분은 열쇠가 없다 — 0 이 아니라 '정보 없음'이다.
 * 그래서 하루 합계는 '값이 있는 음식 몇 개 기준'인지 같이 센다(없는 음식을 0 으로 더하면 적게 먹은 것처럼 보인다).
 */
import type { MealEntryItem } from '../types';

export const NUT_KEYS = ['c', 'f', 'su', 'fb', 'sf', 'tf', 'na', 'ch', 'ca', 'fe', 'ph', 'k', 'va', 'rt', 'bc', 'b1', 'b2', 'b3', 'vc', 'vd'] as const;
export type NutKey = (typeof NUT_KEYS)[number];
export type MealNut = Partial<Record<NutKey, number>>;

/** 화면에 쓰는 이름 · 단위 · 소수 자리 */
export const NUT_META: Record<NutKey, { name: string; unit: string; digits: number }> = {
  c: { name: '탄수화물', unit: 'g', digits: 0 },
  f: { name: '지방', unit: 'g', digits: 0 },
  su: { name: '당류', unit: 'g', digits: 0 },
  fb: { name: '식이섬유', unit: 'g', digits: 1 },
  sf: { name: '포화지방', unit: 'g', digits: 1 },
  tf: { name: '트랜스지방', unit: 'g', digits: 1 },
  na: { name: '나트륨', unit: 'mg', digits: 0 },
  ch: { name: '콜레스테롤', unit: 'mg', digits: 0 },
  ca: { name: '칼슘', unit: 'mg', digits: 0 },
  fe: { name: '철', unit: 'mg', digits: 1 },
  ph: { name: '인', unit: 'mg', digits: 0 },
  k: { name: '칼륨', unit: 'mg', digits: 0 },
  va: { name: '비타민 A', unit: 'μg', digits: 0 },
  rt: { name: '레티놀', unit: 'μg', digits: 0 },
  bc: { name: '베타카로틴', unit: 'μg', digits: 0 },
  b1: { name: '비타민 B1', unit: 'mg', digits: 2 },
  b2: { name: '비타민 B2', unit: 'mg', digits: 2 },
  b3: { name: '니아신', unit: 'mg', digits: 1 },
  vc: { name: '비타민 C', unit: 'mg', digits: 0 },
  vd: { name: '비타민 D', unit: 'μg', digits: 1 },
};

const KEY_SET = new Set<string>(NUT_KEYS);

/** 서버 · 옛 기록에서 온 묶음을 아는 열쇠 · 0 이상 숫자만 남긴다. 남는 게 없으면 undefined */
export function cleanNut(x: unknown): MealNut | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const out: MealNut = {};
  let any = false;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (!KEY_SET.has(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e6) continue;
    out[k as NutKey] = v;
    any = true;
  }
  return any ? out : undefined;
}

/** 항목에 싣는 꼴 — 값이 없으면 빈 객체(펼쳐 넣는다) */
export function nutFields(i: { x?: unknown; xe?: unknown }): { x?: MealNut; xe?: NutKey[] } {
  const x = cleanNut(i.x);
  if (!x) return {};
  const xe = Array.isArray(i.xe) ? NUT_KEYS.filter((k) => (i.xe as unknown[]).includes(k) && x[k] != null) : [];
  return { x, ...(xe.length ? { xe } : {}) };
}

/** 칼로리를 손으로 고친 항목 — 표의 값이 아니게 됐으니 나머지 성분을 뗀다 */
export function withoutNut<T extends { x?: MealNut; xe?: string[] }>(i: T): T {
  if (i.x === undefined && i.xe === undefined) return i;
  const { x: _x, xe: _xe, ...rest } = i;
  return rest as T;
}

export interface NutTotal {
  /** 값이 있는 항목들의 합 */
  v: number;
  /** 이 성분 값이 있는 항목 수 */
  have: number;
  /** 이 성분이 어림값인 항목 수 */
  est: number;
}

/** 여러 항목(하루 · 한 끼)의 성분 합계. of = 전체 항목 수 — have < of 면 일부 음식은 정보가 없다 */
export function sumNut(items: Pick<MealEntryItem, 'q' | 'x' | 'xe'>[]): { of: number; t: Partial<Record<NutKey, NutTotal>> } {
  const t: Partial<Record<NutKey, NutTotal>> = {};
  for (const i of items) {
    if (!i.x || !(i.q > 0)) continue;
    for (const k of NUT_KEYS) {
      const v = i.x[k];
      if (v == null) continue;
      const cur = t[k] ?? (t[k] = { v: 0, have: 0, est: 0 });
      cur.v += v * i.q;
      cur.have += 1;
      if (i.xe?.includes(k)) cur.est += 1;
    }
  }
  return { of: items.length, t };
}

/** 합계를 화면 숫자로 */
export function fmtNut(k: NutKey, v: number): string {
  const d = NUT_META[k].digits;
  const r = Number(v.toFixed(d));
  return r.toLocaleString(undefined, { maximumFractionDigits: d });
}
