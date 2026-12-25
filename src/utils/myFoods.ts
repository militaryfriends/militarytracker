/**
 * 내 음식 · 내 레시피(12/25) — 표에 없는 음식을 한 번 적어 두고 다음부터 찾아 담는다.
 *
 *  · 음식: 포장지의 영양정보를 보고 적거나(직접 · 영양성분표 사진) 기준량(100g)과 1개 무게로 1개 값을 낸다.
 *  · 레시피: 재료를 담아 합친 뒤 몇 인분인지로 나눈다. 재료 값은 앱의 다른 기록과 같은 서버 음식표 값이다.
 *  · 값은 '단위 1 당'으로 둔다(기록 한 줄 k1 · p1 · x 와 같은 꼴) — 그래서 골라 담기의 '다시 담기'와 같은 길로 담긴다.
 *  · 모르는 성분은 0 이 아니라 비운다. 레시피는 열량이 있는 재료 전부에 값이 있을 때만 그 성분을 더한다.
 *
 * 순수 함수만 둔다(React Native 를 import 하지 않는다) — npm test 로 돈다. 저장은 services/myFoods.ts.
 */
import { readNum } from './mealText';
import type { MealEntryItem } from '../types';
import { NUT_KEYS, cleanNut, nutFields, type MealNut, type NutKey } from './mealNut';
import { unitFields } from './mealUnit';

/** 한 계정이 둘 수 있는 수 · 레시피 한 개의 재료 수 — firestore.rules myFoods 와 문서 크기(1MB)를 보고 정했다 */
export const MY_FOOD_MAX = 100;
export const PARTS_MAX = 20;
/** 지운 표시를 남겨 두는 수 — 다른 기기의 옛 사본이 지운 음식을 되살리지 않게 */
const TOMB_MAX = 40;

export type MyFoodUnit = '개' | '인분';
export interface MyFood {
  id: string;
  n: string;
  u: MyFoodUnit;
  /** 1 단위의 열량 · 단백질 */
  kcal: number;
  p: number;
  /** 1 단위의 무게(g · ml) — 아는 것만 */
  g?: number;
  ml?: boolean;
  /** 1 단위의 나머지 성분 */
  x?: MealNut;
  xe?: NutKey[];
  /** 어디서 온 값인가 — 직접 적음 · 영양성분표 사진 · 재료 합계 */
  src: 'manual' | 'label' | 'recipe';
  /** 레시피의 재료(전체 양)와 인분 */
  parts?: MealEntryItem[];
  serv?: number;
  /** 마지막으로 고친 시각(ISO) — 기기끼리 합칠 때 새 것이 이긴다 */
  at: string;
  del?: true;
}

const fin = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const cleanName = (n: unknown): string => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
const keyOf = (n: string) => n.replace(/\s+/g, '').toLowerCase();

export const newFoodId = (now = Date.now(), rnd = Math.random()): string => `f${now.toString(36)}${Math.floor(rnd * 1296).toString(36).padStart(2, '0')}`;

function cleanPart(x: unknown): MealEntryItem | null {
  if (!x || typeof x !== 'object') return null;
  const i = x as Partial<MealEntryItem>;
  const n = cleanName(i.n);
  const q = fin(i.q), kcal = fin(i.kcal), p = fin(i.p), k1 = fin(i.k1), p1 = fin(i.p1);
  if (!n || typeof i.u !== 'string' || !i.u || q == null || q <= 0 || kcal == null || kcal < 0) return null;
  return { n, q, u: i.u.slice(0, 6), kcal, p: p ?? 0, k1: k1 ?? kcal / q, p1: p1 ?? (p ?? 0) / q, ...nutFields(i), ...unitFields(i) };
}

/** 저장소 · 서버에서 온 한 줄을 믿을 수 있는 꼴로 — 모양이 틀리면 null. 없는 칸은 열쇠를 만들지 않는다(Firestore 는 undefined 를 받지 않는다) */
export function cleanFood(raw: unknown): MyFood | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<MyFood>;
  if (typeof r.id !== 'string' || !/^f[0-9a-z]{4,20}$/.test(r.id) || typeof r.at !== 'string' || Number.isNaN(Date.parse(r.at))) return null;
  if (r.del === true) return { id: r.id, n: '', u: '개', kcal: 0, p: 0, src: 'manual', at: r.at, del: true };
  const n = cleanName(r.n);
  const kcal = fin(r.kcal), p = fin(r.p);
  if (!n || kcal == null || kcal < 0 || kcal >= 10_000 || p == null || p < 0 || p >= 1000) return null;
  const g = fin(r.g);
  const parts = Array.isArray(r.parts) ? r.parts.map(cleanPart).filter((x): x is MealEntryItem => !!x).slice(0, PARTS_MAX) : [];
  const serv = fin(r.serv);
  return {
    id: r.id, n, u: r.u === '인분' ? '인분' : '개', kcal: r1(kcal), p: r1(p),
    ...(g && g > 0 && g < 20_000 ? { g: r1(g), ...(r.ml === true ? { ml: true } : {}) } : {}),
    ...nutFields(r),
    src: r.src === 'recipe' && parts.length ? 'recipe' : r.src === 'label' ? 'label' : 'manual',
    ...(parts.length ? { parts, serv: serv && serv > 0 && serv <= 50 ? serv : 1 } : {}),
    at: r.at,
  };
}

/** 두 사본 합치기 — 같은 음식은 나중에 고친 것. 살아 있는 것은 최신 100개, 지운 표시는 최신 40개까지. 최신 순 */
export function mergeFoods(a: readonly unknown[], b: readonly unknown[]): MyFood[] {
  const by = new Map<string, MyFood>();
  for (const raw of [...a, ...b]) {
    const f = cleanFood(raw);
    if (!f) continue;
    const had = by.get(f.id);
    // 시각이 같으면 지운 쪽
    if (!had || f.at > had.at || (f.at === had.at && f.del && !had.del)) by.set(f.id, f);
  }
  const all = [...by.values()].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
  return [...all.filter((f) => !f.del).slice(0, MY_FOOD_MAX), ...all.filter((f) => f.del).slice(0, TOMB_MAX)];
}
export const liveFoods = (all: readonly MyFood[]): MyFood[] => all.filter((f) => !f.del);
export const sameFoods = (a: readonly MyFood[], b: readonly MyFood[]): boolean =>
  a.length === b.length && a.every((f, i) => f.id === b[i].id && f.at === b[i].at && !!f.del === !!b[i].del);

/** 내 음식 → 기록 한 줄 */
export function foodItem(f: MyFood, q = 1): MealEntryItem {
  return { n: f.n, q, u: f.u, kcal: Math.round(f.kcal * q), p: Math.round(f.p * q), k1: f.kcal, p1: f.p, sure: 'high', ...nutFields(f) };
}

/**
 * 글로 적은 한 줄이 내 음식인가 — '엄마 김치찌개' · '엄마 김치찌개 2인분' · '단백질바 반 개'.
 * 이름이 통째로 같을 때만(띄어쓰기 · 대소문자 무시). 같은 이름이 둘이면 나중에 고친 것.
 */
export function matchMyFood(text: string, foods: readonly MyFood[]): MealEntryItem | null {
  const s = keyOf(text);
  if (!s) return null;
  for (const f of foods) {
    if (f.del) continue;
    const k = keyOf(f.n);
    if (s === k) return foodItem(f);
    if (!s.startsWith(k)) continue;
    const m = /^(\d+(?:\.\d+)?|반|한|두|세)(개|인분|그릇|접시|컵|병|봉지|번)?$/.exec(s.slice(k.length)); // i18n-skip — 한국어로 적은 양
    if (!m) continue;
    const q = { 반: 0.5, 한: 1, 두: 2, 세: 3 }[m[1]] ?? Number(m[1]); // i18n-skip
    // 단위 없이 큰 숫자는 양이 아니라 이름의 일부다('프로틴 바 80')
    if (!(q > 0) || q > 30 || (!m[2] && q > 10)) continue;
    return foodItem(f, Math.max(0.5, Math.round(q * 2) / 2));
  }
  return null;
}

// ─── 음식: 표에 적힌 기준량 → 1개 값 ──────────────────────────────────────
export interface LabelInput {
  /** 숫자가 몇 g(ml)당인가 — 비우면 1개(한 봉지) 통째의 값 */
  basis?: number;
  /** 1개(한 번에 먹는 양) 무게 — 비우면 기준량과 같다 */
  unitG?: number;
  ml?: boolean;
  kcal: number;
  p: number;
  x?: MealNut;
}

/** 표의 숫자 → 1개 값. 기준량이 있고 1개 무게가 다르면 무게로 곱한다 */
export function perPiece(v: LabelInput): Pick<MyFood, 'kcal' | 'p' | 'g' | 'ml' | 'x'> {
  const basis = v.basis && v.basis > 0 ? v.basis : undefined;
  const unitG = v.unitG && v.unitG > 0 ? v.unitG : basis;
  const m = basis && unitG ? unitG / basis : 1;
  const x: MealNut = {};
  for (const k of NUT_KEYS) { const y = v.x?.[k]; if (y != null) x[k] = r3(y * m); }
  const cx = cleanNut(x);
  return { kcal: r1(v.kcal * m), p: r1(v.p * m), ...(unitG ? { g: r1(unitG), ...(v.ml ? { ml: true } : {}) } : {}), ...(cx ? { x: cx } : {}) };
}

export type LabelDoubt = 'energy' | 'sugar' | 'satfat' | 'huge';
/**
 * 옮겨 적은 숫자가 서로 맞는가 — 맞지 않으면 막지 않고 한 번 더 보라고만 한다.
 *  energy: 탄수화물 × 4 + 단백질 × 4 + 지방 × 9 가 열량과 크게 다르다(당알코올 · 식이섬유가 많으면 실제로 다를 수 있다)
 *  sugar · satfat: 당류가 탄수화물보다, 포화지방이 지방보다 많다   huge: 무게보다 성분이 무겁다
 */
export function labelDoubts(v: LabelInput): LabelDoubt[] {
  const out: LabelDoubt[] = [];
  const { c, f, su, sf, fb } = v.x ?? {};
  if (c != null && f != null) {
    const calc = 4 * c + 4 * v.p + 9 * f;
    // 식이섬유는 1g 당 2kcal 로 셀 수 있다 — 적은 쪽에 맞춰 여유를 준다
    const low = calc - 4 * (fb ?? 0);
    if (v.kcal < low * 0.75 - 15 || v.kcal > calc * 1.25 + 15) out.push('energy');
  }
  if (c != null && su != null && su > c + 0.5) out.push('sugar');
  if (f != null && sf != null && sf > f + 0.5) out.push('satfat');
  const w = v.basis && v.basis > 0 ? v.basis : v.unitG;
  if (w && w > 0 && !v.ml && (c ?? 0) + (f ?? 0) + v.p > w * 1.05) out.push('huge');
  return out;
}

// ─── 영양성분표 사진(서버 functions/src/labelPhoto.ts)이 옮겨 적은 것 ───────
export const LABEL_ROWS = ['na', 'c', 'su', 'fb', 'f', 'tf', 'sf', 'ch', 'p'] as const;
export type LabelRow = (typeof LABEL_ROWS)[number];
export interface LabelRead {
  found: boolean;
  name: string;
  basis?: number;
  unitG?: number;
  ml: boolean;
  kcal?: number;
  v: Partial<Record<LabelRow, number>>;
  /** 표의 % 와 맞지 않아 회원이 확인해야 하는 줄 */
  check: LabelRow[];
}
/** 서버 답을 믿을 수 있는 모양으로 — 열량이 없으면 못 읽은 것 */
export function cleanLabel(raw: unknown): LabelRead {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kcal = fin(r.kcal);
  if (r.found !== true || kcal == null || kcal < 0) return { found: false, name: '', ml: false, v: {}, check: [] };
  const src = (r.v && typeof r.v === 'object' ? r.v : {}) as Record<string, unknown>;
  const v: LabelRead['v'] = {};
  for (const k of LABEL_ROWS) { const x = fin(src[k]); if (x != null && x >= 0) v[k] = x; }
  const basis = fin(r.basis), unitG = fin(r.unitG);
  return {
    found: true, name: cleanName(r.name), ml: r.ml === true, kcal, v,
    ...(basis && basis > 0 ? { basis } : {}), ...(unitG && unitG > 0 ? { unitG } : {}),
    check: LABEL_ROWS.filter((k) => Array.isArray(r.check) && (r.check as unknown[]).includes(k)),
  };
}

/** 칸에 적은 글 → 숫자(쉼표가 소수점인 자판도 읽는다 — mealText.readNum). 비었으면 undefined, 숫자가 아니면 NaN */
export function numText(s: string): number | undefined {
  return /[^\d.,\s]/.test(s.normalize('NFKC')) ? NaN : readNum(s);
}

// ─── 레시피 ───────────────────────────────────────────────────────────────
/** 재료 합계 ÷ 인분. 열량이 있는 재료(10kcal 이상)가 모두 값을 가진 성분만 더한다 — 하나라도 모르면 비운다 */
export function recipePer(parts: readonly MealEntryItem[], serv: number): Pick<MyFood, 'kcal' | 'p' | 'x' | 'xe' | 'g'> {
  const s = serv > 0 ? serv : 1;
  const kcal = parts.reduce((a, b) => a + b.kcal, 0) / s;
  const p = parts.reduce((a, b) => a + b.p, 0) / s;
  const real = parts.filter((i) => i.kcal >= 10);
  const x: MealNut = {};
  const xe: NutKey[] = [];
  for (const k of NUT_KEYS) {
    if (!real.length || !real.every((i) => i.x?.[k] != null)) continue;
    x[k] = r3(parts.reduce((a, i) => a + (i.x?.[k] ?? 0) * i.q, 0) / s);
    if (parts.some((i) => i.xe?.includes(k))) xe.push(k);
  }
  // 무게는 모든 재료의 무게를 알 때만 — 무게로 적었거나, 세는 단위의 무게(us)를 안다(치킨 0.5마리 = 440g, 12/25)
  const gramsOf = (i: MealEntryItem) => (i.u === 'g' || i.u === 'ml' ? i.q : i.us?.g === 1 || i.us?.ml === 1 ? i.q * (i.us[i.u] ?? NaN) : NaN);
  const sum = parts.reduce((a, i) => a + gramsOf(i), 0);
  const g = parts.length > 0 && Number.isFinite(sum) ? sum / s : 0;
  return { kcal: r1(kcal), p: r1(p), ...(g > 0 ? { g: r1(g) } : {}), ...nutFields({ x, xe }) };
}

/** 저장할 레시피 — 재료가 없거나 합이 0kcal 이면 null */
export function makeRecipe(name: string, parts: readonly MealEntryItem[], serv: number, id: string, at: string): MyFood | null {
  const list = parts.map(cleanPart).filter((x): x is MealEntryItem => !!x).slice(0, PARTS_MAX);
  const per = recipePer(list, serv);
  if (!cleanName(name) || !list.length || !(per.kcal > 0)) return null;
  return cleanFood({ id, n: cleanName(name), u: '인분', ...per, src: 'recipe', parts: list, serv, at });
}
