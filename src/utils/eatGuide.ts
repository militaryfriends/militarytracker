/**
 * 식사 가이드(12/21) — "지금 어디서 먹어요?"에 답하는 계산.
 *
 * 숫자는 전부 번들 데이터(src/data/eatGuide.json)에서 온다:
 *  · 브랜드 메뉴 = 식약처 식품영양성분 DB(외식 프랜차이즈) 또는 브랜드 공식 영양성분표
 *  · 일반 식당 메뉴 = 식약처 DB 외식 1인분(100g 당 × 식품중량)
 *  · 집밥 · 자취 · 편의점 재료 = 앱 음식표(사진 기록과 같은 값)
 *  · 편의점 도시락 · 닭가슴살처럼 포장해 파는 것(분류 pack) = 식약처 가공식품 표에 실린 포장 표시값
 *  · 영양성분을 공개하지 않는 브랜드(본죽 · 이삭토스트 …) = 같은 종류 음식의 식약처 값 × 보통 1인분 무게로 추정(ke — 화면 · 기록에 '추정치')
 * 여기서 정하는 것은 "이번 끼니에 얼마까지"와 "그 안에서 무엇이 단백질이 많은가"뿐이다.
 * 추천 문장에 들어가는 숫자(더하면 +N kcal, 3/4 만 먹으면 N kcal)도 전부 그 데이터로 계산한다.
 *
 * 순수 함수만 둔다(React Native 를 import 하지 않는다) — npm test 로 돈다.
 */
import type { MealEntryItem } from '../types';
import { NUT_KEYS, nutFields, type MealNut, type NutKey } from './mealNut';
import { unitFields } from './mealUnit';

// ─── 데이터 모양 ─────────────────────────────────────────────────────────────
/** [이름, kcal, 단백질(g, 모르면 null), 양(g · ml), 종류, 깃발] */
/** 7번째 칸(12/24): 그 줄 기준량의 [탄수화물, 지방, 당류, 포화지방, 나트륨, 탄 · 지 어림(1)] — 없는 값은 null. scripts/food-db/eatguide/extend.py */
/** [탄수화물, 지방, 당류, 포화지방, 나트륨, 어림(0 공식 · 1 탄 · 지만 어림 · 2 다섯 모두 추정 · 3 열량까지 추정), 추정 단백질?] */
export type RawNut = [number | null, number | null, number | null, number | null, number | null, number, (number | null)?];
/** 식당 메뉴 · 재료(12/25): NUT_KEYS 순서의 20칸 + 어림 비트(i 번째 비트 = i 번째 성분이 어림) — scripts/food-db/eatguide/micro.py */
export type RawFull = (number | null)[];
/** 8번째 칸(12/25): micro.t 의 줄 번호 — 같은 종류 음식의 100kcal 당 무기질 · 비타민(전부 어림) */
export type RawItem = [string, number, number | null, number, string, string?, (RawNut | RawFull | null)?, number?];
/** [이름, kcal, 단백질, 양(g · ml), 양 표기, 묶음, 깃발, 성분 20칸] */
export type RawStaple = [string, number, number, number, string, string, string?, RawFull?];
/** 종류별 100kcal 당 값 — k 성분 목록, t 줄마다 값, n 종류 이름(사람이 보는 용) */
export interface RawMicro { k: string[]; t: (number | null)[][]; n: string[] }
export type RawSet = [string, 'm' | 'l', [string, number, number?][]];
/** s: m 식약처 표 · o 공식 영양성분표 · e 영양성분을 공개하지 않아 전부 추정(메뉴 이름만 공식 메뉴판) */
export interface RawBrand { n: string; c: BrandCat; s: 'm' | 'o' | 'e'; r?: string; i: RawItem[] }
export interface EatData {
  v: string;
  brands: RawBrand[];
  dishes: RawItem[];
  staples: Record<string, RawStaple>;
  sets: Record<'home' | 'solo' | 'cvs', RawSet[]>;
  micro: RawMicro;
}
/** 둘째 표(src/data/eatMore.json, 12/26) — 더한 브랜드만 있다. mt · mn 은 첫째 표의 종류 목록 뒤에 이어지는 줄, mb 는 그 이어지는 번호(첫째 표의 줄 수) */
export interface EatMore { v: string; mb: number; mt: (number | null)[][]; mn: string[]; brands: RawBrand[] }
/** 두 표를 한 벌로 잇는다 — 첫째 표의 브랜드 · 줄 · 번호는 그대로다 */
export const joinTables = (a: EatData, b: EatMore): EatData => ({
  ...a, brands: [...a.brands, ...b.brands], micro: { ...a.micro, t: [...a.micro.t, ...b.mt], n: [...a.micro.n, ...b.mn] },
});
/** 업종 하나 — [이름, 그 업종의 브랜드들(매장이 많은 곳부터)]. src/data/eatKinds.json */
export type BrandKind = [string, string[]];

/** 화면에는 안 보이는 분류 — pack 은 포장해 파는 것(편의점 · 닭가슴살), korean 은 그 밖의 식당 전부 */
export type BrandCat = 'burger' | 'sandwich' | 'salad' | 'chicken' | 'pizza' | 'cafe' | 'bakery' | 'dosirak' | 'korean' | 'pack';
/** m 메인 · s 사이드 · d 음료 · t 디저트 · a 소스 · b 빵(바꿔 고르는 것) · c 치즈 · x 추가 토핑 · e 세트 */
export type Kind = 'm' | 's' | 'd' | 't' | 'a' | 'b' | 'c' | 'x' | 'e';

export interface EatItem {
  n: string;
  kcal: number;
  /** 단백질(g) — 공식 표에 없으면 null */
  p: number | null;
  /** 이 값의 기준량(g · ml) — 0 이면 모름 */
  g: number;
  k: string;
  /** 1회 제공량을 몰라 100g(ml) 당 값 */
  per100: boolean;
  /** 한 판 · 한 마리 — 나눠 먹는 양 */
  whole: boolean;
  ml: boolean;
  /** 공식 표 브랜드인데 이 줄만 식약처 DB 에서 온 것 */
  mfds: boolean;
  /** 이 줄 기준량(kcal 과 같은 기준)의 나머지 성분 — 자료에 있는 것만 */
  x?: MealNut;
  /** x 중 열량에서 어림한 성분 */
  xe?: NutKey[];
  /** 추정 단백질(g) — 브랜드가 단백질을 공개하지 않아 비슷한 상품의 비율로 추정한 값(12/25). p 는 null 그대로 — 추천 계산은 공식 값만 쓴다 */
  pe?: number;
  /** 무기질 · 비타민을 어림할 종류(micro.t 의 줄) — 기록할 때 열량을 곱해 붙인다(withMicro) */
  mi?: number;
  /** 열량까지 추정 — 브랜드가 영양성분을 아예 공개하지 않아 같은 종류 음식의 값으로 구했다(12/25) */
  ke?: true;
  /** 세는 말 — 없으면 '개'. 부대 식단은 '인분'(12/25) */
  u?: '인분';
  /** 음식표에 없는 음식 표(moreFoods)에서 온 줄 — '내 음식'과 가른다 */
  more?: true;
}

const RAW_NUT: NutKey[] = ['c', 'f', 'su', 'sf', 'na'];
const FULL = NUT_KEYS.length + 1;
function rawNut(raw: RawNut | RawFull | null | undefined): { x?: MealNut; xe?: NutKey[]; pe?: number; ke?: true } {
  if (!raw) return {};
  if (raw.length === FULL) {
    const x: MealNut = {};
    const bits = raw[FULL - 1] ?? 0;
    NUT_KEYS.forEach((k, i) => { const v = raw[i]; if (typeof v === 'number' && v >= 0) x[k] = v; });
    const xe = NUT_KEYS.filter((k, i) => x[k] != null && (bits >> i) & 1);
    return Object.keys(x).length ? { x, ...(xe.length ? { xe } : {}) } : {};
  }
  const n = raw as RawNut;
  const pe = { ...(typeof n[6] === 'number' && n[6] >= 0 ? { pe: n[6] } : {}), ...(n[5] === 3 ? { ke: true as const } : {}) };
  const x: MealNut = {};
  RAW_NUT.forEach((k, i) => { const v = n[i]; if (typeof v === 'number' && v >= 0) x[k] = v; });
  if (!Object.keys(x).length) return pe;
  const xe = n[5] >= 2 ? RAW_NUT.filter((k) => x[k] != null) : n[5] ? (['c', 'f'] as NutKey[]).filter((k) => x[k] != null) : [];
  return { x, ...(xe.length ? { xe } : {}), ...pe };
}

/**
 * 브랜드 메뉴에 같은 종류 음식의 무기질 · 비타민 · 식이섬유 · 콜레스테롤을 붙인다(12/25) — 100kcal 당 값 × 이 메뉴의 열량, 전부 어림.
 * 브랜드가 표시하는 다섯 가지는 건드리지 않는다. 맞는 종류가 없으면(소스 · 에이드 …) 그대로 — '정보 없음'으로 센다.
 */
export function withMicro(it: EatItem, micro: RawMicro | undefined): EatItem {
  const row = it.mi != null ? micro?.t[it.mi] : undefined;
  if (!micro || !row || !(it.kcal > 0)) return it;
  const x: MealNut = { ...it.x };
  const xe: NutKey[] = [...(it.xe ?? [])];
  micro.k.forEach((key, i) => {
    const k = key as NutKey;
    const v = row[i];
    if (v == null || x[k] != null) return;
    x[k] = k === 'fb' && x.c != null ? Math.min(x.c, (v * it.kcal) / 100) : (v * it.kcal) / 100;
    xe.push(k);
  });
  return { ...it, x, xe };
}

/** 기준량 값 → 기록 단위 1 당 값(mul 배) — 유효 숫자 4자리 */
function scaleNut(it: Pick<EatItem, 'x' | 'xe'>, mul: number): { x?: MealNut; xe?: NutKey[] } {
  if (!it.x || !(mul > 0)) return {};
  const x: MealNut = {};
  for (const [k, v] of Object.entries(it.x) as [NutKey, number][]) x[k] = Number((v * mul).toPrecision(4));
  return { x, ...(it.xe?.length ? { xe: it.xe } : {}) };
}

export const toItem = (r: RawItem): EatItem => {
  const f = r[5] ?? '';
  return { n: r[0], kcal: r[1], p: r[2], g: r[3], k: r[4], per100: f.includes('h'), whole: f.includes('w'), ml: f.includes('l'), mfds: f.includes('g'), ...rawNut(r[6]), ...(r[7] != null ? { mi: r[7] } : {}) };
};

// ─── 이번 끼니 기준 ───────────────────────────────────────────────────────────
export type Goal = 'cut' | 'keep' | 'gain';
export type Slot = '아침' | '점심' | '저녁' | '간식';

/** 하루 기준에서 끼니가 차지하는 몫 — 세 끼 + 간식 하나로 나눈 단순한 배분(합 1) */
export const SLOT_SHARE: Record<Slot, number> = { 아침: 0.25, 점심: 0.35, 저녁: 0.3, 간식: 0.1 };

export interface Budget {
  slot: Slot;
  /** 이번 끼니 kcal 기준 */
  kcal: number;
  /** 이번 끼니 단백질 기준(g) */
  p: number;
  /** 하루 남은 kcal 이 끼니 몫보다 적어 남은 만큼으로 줄였다 */
  capped: boolean;
  /** 오늘 기준을 이미 다 채웠다(남은 kcal ≤ 0) — 기준은 끼니 몫의 절반으로 둔다 */
  full: boolean;
}

/** 하루 목표 대비 방향 — 엔진이 준 목표 kcal 과 유지 kcal(TDEE)로 가른다 */
export function goalOf(dayKcal: number, tdee: number): Goal {
  if (!(dayKcal > 0) || !(tdee > 0)) return 'keep';
  if (dayKcal <= tdee - 100) return 'cut';
  if (dayKcal >= tdee + 100) return 'gain';
  return 'keep';
}

const round10 = (n: number) => Math.round(n / 10) * 10;

/**
 * 이번 끼니 기준 — 하루 목표 × 끼니 몫. 오늘 이미 먹은 것이 있어 남은 양이 그보다 적으면 남은 만큼으로 줄인다.
 * (증량 중에는 줄이지 않는다 — 더 먹어도 되는 방향이라 '남은 양'이 상한이 아니다.)
 */
export function mealBudget(dayKcal: number, dayProtein: number, slot: Slot, eatenKcal = 0, goal: Goal = 'keep'): Budget {
  const share = SLOT_SHARE[slot];
  const base = round10(Math.max(0, dayKcal) * share);
  const p = Math.round(Math.max(0, dayProtein) * share);
  const left = dayKcal - eatenKcal;
  if (goal === 'gain' || !(eatenKcal > 0) || left >= base) return { slot, kcal: base, p, capped: false, full: false };
  if (left <= 0) return { slot, kcal: round10(base / 2), p, capped: true, full: true };
  return { slot, kcal: Math.max(round10(left), round10(base / 2)), p, capped: true, full: false };
}

/** 기준을 얼마나 넘어도 '맞는다'고 볼지 — 감량은 넘기지 않고, 증량은 넉넉히 */
const TOL: Record<Goal, number> = { cut: 1, keep: 1.08, gain: 1.25 };

/** 100kcal 당 단백질(g) — 단백질을 모르면 0 */
export const density = (it: { kcal: number; p: number | null }): number => (it.p != null && it.kcal > 0 ? (it.p / it.kcal) * 100 : 0);

// ─── 조합 ────────────────────────────────────────────────────────────────────
export interface Part {
  it: EatItem;
  /** 배수(1 = 표의 기준량) */
  q: number;
}
export interface Combo {
  /** 왜 골랐나 — 화면이 문구로 바꾼다 */
  tag: 'dense' | 'protein' | 'light' | 'fit' | 'set';
  title?: string;
  parts: Part[];
  kcal: number;
  /** 단백질 합 — 하나라도 모르면 null */
  p: number | null;
  /** p 를 모를 때, 추정 단백질까지 더한 합 — 보여 주기만 하고 순위에는 쓰지 않는다 */
  pe?: number;
  /** 기준 대비 넘친 kcal(안 넘으면 0) */
  over: number;
}

export function sumParts(parts: Part[]): { kcal: number; p: number | null; pe?: number } {
  let kcal = 0;
  let p: number | null = 0;
  let pe: number | null = 0;
  for (const { it, q } of parts) {
    kcal += it.kcal * q;
    p = p == null || it.p == null ? null : p + it.p * q;
    const any = it.p ?? it.pe;
    pe = pe == null || any == null ? null : pe + any * q;
  }
  return { kcal: Math.round(kcal), p: p == null ? null : Math.round(p * 10) / 10, ...(p == null && pe != null ? { pe: Math.round(pe * 10) / 10 } : {}) };
}

const combo = (tag: Combo['tag'], parts: Part[], b: Budget, title?: string): Combo => {
  const s = sumParts(parts);
  return { tag, parts, kcal: s.kcal, p: s.p, ...(s.pe != null ? { pe: s.pe } : {}), over: Math.max(0, s.kcal - b.kcal), ...(title ? { title } : {}) };
};

const isMeal = (it: EatItem) => it.k === 'm' && !it.per100 && !it.whole;

/** 메인 줄 세우기 — 기준 안에 드는 것 먼저, 그 안에서 100kcal 당 단백질이 많은 순(증량은 단백질 합이 많은 순) */
export function rankMains(items: EatItem[], b: Budget, goal: Goal): EatItem[] {
  const cap = b.kcal * TOL[goal];
  const mains = items.filter(isMeal).filter((it) => it.kcal > 0);
  const fit = (it: EatItem) => (it.kcal <= cap ? 0 : 1);
  return mains.slice().sort((x, y) => {
    if (fit(x) !== fit(y)) return fit(x) - fit(y);
    if (fit(x) === 1) return x.kcal - y.kcal; // 다 넘으면 덜 넘는 것부터
    if (goal === 'gain') return (y.p ?? 0) - (x.p ?? 0) || y.kcal - x.kcal;
    return density(y) - density(x) || x.kcal - y.kcal;
  });
}

const lightest = (items: EatItem[], k: string, minG = 0) =>
  items.filter((it) => it.k === k && !it.per100 && it.g >= minG).sort((a, c) => a.kcal - c.kcal)[0];

const uniqByName = <T extends { n: string }>(xs: (T | undefined)[]): T[] => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const x of xs) if (x && !seen.has(x.n)) { seen.add(x.n); out.push(x); }
  return out;
};

export interface BrandGuide {
  /** 추천 조합(최대 3) */
  picks: Combo[];
  /** 가벼운 메인 · 무거운 메인(각 3) */
  light: EatItem[];
  heavy: EatItem[];
  /** 소스 — 가벼운 순 3 · 무거운 순 3(있을 때) */
  sauceLight: EatItem[];
  sauceHeavy: EatItem[];
  /** 빵을 바꾸면 기준 빵 대비 kcal 차이(서브웨이) */
  breads: { it: EatItem; delta: number }[];
  /** 사이드(+ 단 음료)를 더하면(버거) — 표에 음료가 없는 브랜드는 사이드만 */
  addOn: { side: EatItem; drink: EatItem | null; kcal: number } | null;
  /** 단 음료를 0kcal 음료로 바꾸면 줄어드는 kcal */
  zeroSwap: { from: EatItem; to: EatItem; save: number } | null;
  /** 나눠 먹는 메뉴(한 판 · 한 마리 · 100g 값) — 이번 끼니 기준이면 몇 g 인가 */
  shares: { it: EatItem; grams: number; kcal: number; p: number | null; pe?: number; eighths: number | null; over?: number }[];
  /** 단백질 값이 없는 브랜드(열량만 공개) */
  noProtein: boolean;
  /** 종류별(사이드 · 음료 · 디저트) 가벼운 3 · 무거운 3 — 그 종류가 6개 이상일 때만 */
  extremes: { k: 's' | 'd' | 't'; light: EatItem[]; heavy: EatItem[] }[];
}

const FRIES = /감자튀김|후렌치\s*후라이|프라이|포테이토|포테이트/;
const REGULAR = /미디엄|\(R\)|레귤러|\bR\b/i;
const SUGAR_COLA = /콜라/;
const ZERO = /제로|zero/i;
const MORNING = /모닝|머핀|크루아상위치|핫케익|에그번|에그 ?& ?치즈/;

/** 여러 크기 가운데 '보통' 하나 — 이름에 미디엄 · R 이 있으면 그것, 없으면 kcal 가운데 것 */
function regularOf(xs: EatItem[]): EatItem | undefined {
  if (!xs.length) return undefined;
  const named = xs.find((x) => REGULAR.test(x.n));
  if (named) return named;
  const s = xs.slice().sort((a, c) => a.kcal - c.kcal);
  return s[Math.floor((s.length - 1) / 2)];
}

/** 나눠 먹는 메뉴에서 이번 끼니 기준에 맞는 양 */
export function shareOf(it: EatItem, b: Budget): BrandGuide['shares'][number] | null {
  if (!(it.kcal > 0) || !(it.g > 0)) return null;
  const per1 = it.kcal / it.g; // g 당 kcal
  const est = (grams: number) => (it.p == null && it.pe != null ? { pe: Math.round((it.pe / it.g) * grams) } : {});
  if (it.whole) {
    const eighths = Math.max(1, Math.min(8, Math.floor((b.kcal / it.kcal) * 8)));
    const grams = Math.round((it.g * eighths) / 8);
    return { it, grams, kcal: Math.round(per1 * grams), p: it.p == null ? null : Math.round((it.p * eighths) / 8), ...est(grams), eighths };
  }
  const grams = Math.max(50, Math.floor(b.kcal / per1 / 50) * 50);
  return { it, grams, kcal: Math.round(per1 * grams), p: it.p == null ? null : Math.round((it.p / it.g) * grams), ...est(grams), eighths: null };
}

/** 브랜드 하나에서 "뭘 어떻게" */
export function guideBrand(brand: { c: BrandCat; items: EatItem[] }, b: Budget, goal: Goal): BrandGuide {
  const { items, c } = brand;
  const cap = b.kcal * TOL[goal];
  const mains = items.filter(isMeal).filter((it) => it.kcal > 0);
  // 추천 후보 — 한 끼가 되는 크기(기준의 30% 이상)만. 미니 샐러드 · 스낵이 '단백질 대비 가벼움' 1등이 되지 않게.
  // 아침 메뉴(모닝 · 머핀)는 아침에만 고른다.
  const morning = (it: EatItem) => MORNING.test(it.n);
  const sized = mains.filter((it) => it.kcal >= b.kcal * 0.3 && (b.slot === '아침' || !morning(it)));
  const ranked = rankMains(sized.length >= 3 ? sized : mains, b, goal);
  const inCap = ranked.filter((it) => it.kcal <= cap);
  const noProtein = mains.length > 0 && mains.every((it) => it.p == null);

  // 같이 고르는 것 — 서브웨이는 치즈 · 소스(메인 값에 빠져 있다), 버거는 0kcal 음료
  const cheese = c === 'sandwich' ? lightest(items, 'c') : undefined;
  const sauces = items.filter((it) => it.k === 'a' && it.kcal >= 0);
  const realSauces = sauces.filter((it) => it.g >= 15 || it.g === 0);
  const sauceLight = realSauces.slice().sort((a, d) => a.kcal - d.kcal).slice(0, 3);
  const sauceHeavy = realSauces.slice().sort((a, d) => d.kcal - a.kcal).slice(0, 3);
  const drinks = items.filter((it) => it.k === 'd' && !it.per100);
  const zeroDrink = drinks.filter((d) => d.kcal <= 5).sort((a, d) => (ZERO.test(d.n) ? 0 : 1) - (ZERO.test(a.n) ? 0 : 1) || a.g - d.g)[0];

  const withExtras = (main: EatItem): Part[] => {
    const parts: Part[] = [{ it: main, q: 1 }];
    if (c === 'sandwich' && main.k === 'm' && !/샐러드|랩/.test(main.n)) {
      if (cheese && goal !== 'cut') parts.push({ it: cheese, q: 1 });
      const sc = goal === 'gain' ? sauceLight[sauceLight.length - 1] : sauceLight[0];
      if (sc) parts.push({ it: sc, q: 1 });
    }
    if (c === 'burger' && zeroDrink) parts.push({ it: zeroDrink, q: 1 });
    return parts;
  };

  // 서브웨이: 샌드위치를 먼저 보이고, 샐러드는 세 번째 자리에 따로(같은 재료의 샐러드가 늘 더 가벼워 1 · 2등을 다 차지한다)
  const salad = (it: EatItem) => c === 'sandwich' && /샐러드/.test(it.n);
  // 감량: 같이 고르는 것(소스 · 음료)까지 더해 끼니 기준 안에 드는 것만 권한다. 하나도 없으면 가장 가벼운 하나만
  // ('기준보다 n kcal 많아요' 안내와 함께) — 기준을 넘는 메뉴를 2 · 3번째 칸에 채우던 것(12/21 전수 테스트: 아침 300kcal 에 505kcal)
  const cutFit = goal === 'cut' ? ranked.filter((it) => sumParts(withExtras(it)).kcal <= b.kcal) : [];
  const cutClosest = goal === 'cut' && !cutFit.length
    ? mains.slice().sort((x, y) => sumParts(withExtras(x)).kcal - sumParts(withExtras(y)).kcal).slice(0, 1) : [];
  const capPool = goal === 'cut' ? (cutFit.length ? cutFit : cutClosest) : inCap.length ? inCap : ranked;
  const firstPool = capPool.filter((it) => !salad(it));
  const pool = firstPool.length ? firstPool : capPool;
  const best = pool[0];
  const mostP = pool.slice().sort((x, y) => (y.p ?? 0) - (x.p ?? 0))[0];
  const byKcalSized = (sized.length >= 3 ? sized : mains).slice().sort((x, y) => x.kcal - y.kcal);
  const lightAny = c === 'sandwich'
    ? (inCap.length ? inCap : ranked).find(salad) ?? byKcalSized[0]
    : byKcalSized.find((it) => density(it) >= 3) ?? byKcalSized[0];
  // 감량에서 '가볍게' 칸도 기준 안의 것으로(기준 안 후보 중 가장 가벼운 것)
  const lightOne = goal === 'cut' && lightAny && !capPool.includes(lightAny)
    ? capPool.slice().sort((x, y) => x.kcal - y.kcal)[0]
    : lightAny;
  const tags: Combo['tag'][] = noProtein ? ['fit', 'fit', 'light'] : goal === 'gain' ? ['protein', 'dense', 'light'] : ['dense', 'protein', 'light'];
  const order = goal === 'gain' ? [mostP, best, lightOne] : [best, mostP, lightOne];
  const picks: Combo[] = [];
  const seen = new Set<string>();
  order.forEach((m, i) => {
    if (!m || seen.has(m.n)) return;
    seen.add(m.n);
    picks.push(combo(tags[i], withExtras(m), b));
  });
  // 겹쳐서 3개가 안 되면 순위대로 채운다
  for (const m of goal === 'cut' ? pool : [...pool, ...ranked]) {
    if (picks.length >= 3) break;
    if (seen.has(m.n)) continue;
    seen.add(m.n);
    picks.push(combo(noProtein ? 'fit' : 'dense', withExtras(m), b));
  }
  // '가장 가볍게'는 셋 중 실제로 가장 가벼울 때만 붙인다 — 아니면 사실인 꼬리표로(지정환피자: 712kcal 에 '가장 가볍게'가 붙었다, 12/21)
  const minKcal = Math.min(...picks.map((x) => x.kcal));
  const maxP = Math.max(...picks.map((x) => x.p ?? 0));
  for (const x of picks) {
    if (x.tag !== 'light' || x.kcal <= minKcal) continue;
    x.tag = noProtein ? 'fit' : (x.p ?? 0) >= maxP && !picks.some((y) => y.tag === 'protein') ? 'protein' : 'dense';
  }
  // '열량 대비 단백질 많음'은 셋 중(가장 가볍게 칸 빼고) 실제로 그 비율이 가장 높을 때만 — 채워 넣은 칸 · 바꿔 붙인 칸에
  // 기본값으로 붙던 것을 사실인 꼬리표('기준 안')로, 기준도 넘으면 꼬리표 없이(12/21 7회차 B2, 검증 보고 5번)
  const topDense = Math.max(0, ...picks.filter((x) => x.tag !== 'light').map((x) => density(x)));
  for (const x of picks) {
    if (x.tag === 'dense' && density(x) < topDense - 1e-9) x.tag = x.kcal <= cap ? 'fit' : 'set';
    // '기준보다 n kcal 많아요'가 붙는 카드에는 '기준 안'이라고 적지 않는다 — 단백질이 추정인 브랜드에 기준에 드는 메뉴가 없으면 둘이 같이 나왔다
    if (x.tag === 'fit' && x.over > 0) x.tag = 'set';
  }

  const byKcal = mains.slice().sort((x, y) => x.kcal - y.kcal);
  const light = byKcal.slice(0, 3);
  const heavy = byKcal.slice(-3).reverse();

  // 빵 — 메인 값은 '위트' 기준(서브웨이 공식 각주)
  const baseBread = items.find((it) => it.k === 'b' && it.n === '위트'); // i18n-skip
  const breads = c === 'sandwich' && baseBread
    ? items.filter((it) => it.k === 'b' && it.n !== '위트' && !/랩|꼬마/.test(it.n)) // i18n-skip
       .map((it) => ({ it, delta: it.kcal - baseBread.kcal })).sort((x, y) => x.delta - y.delta)
    : [];

  // 버거: 감자튀김 + 콜라를 더하면 / 콜라를 제로로 바꾸면
  let addOn: BrandGuide['addOn'] = null;
  let zeroSwap: BrandGuide['zeroSwap'] = null;
  if (c === 'burger') {
    const fries = regularOf(items.filter((it) => it.k === 's' && FRIES.test(it.n) && !/치즈|양념|쉐이킹|트러플|페퍼/.test(it.n)));
    const cola = regularOf(drinks.filter((d) => SUGAR_COLA.test(d.n) && !ZERO.test(d.n)));
    if (fries) addOn = { side: fries, drink: cola ?? null, kcal: fries.kcal + (cola?.kcal ?? 0) };
    const zero = cola ? drinks.find((d) => ZERO.test(d.n) && SUGAR_COLA.test(d.n) && d.g === cola.g) ?? drinks.find((d) => ZERO.test(d.n) && SUGAR_COLA.test(d.n)) : undefined;
    if (cola && zero && cola.kcal > zero.kcal) zeroSwap = { from: cola, to: zero, save: cola.kcal - zero.kcal };
  }

  // 나눠 먹는 메뉴(치킨 · 피자) — g 당 단백질이 많은 순으로 5
  const shared = items.filter((it) => it.k === 'm' && (it.per100 || it.whole) && it.kcal > 0 && it.g > 0);
  const shareAll = uniqByName(shared.slice().sort((x, y) => density(y) - density(x) || x.kcal / x.g - y.kcal / y.g))
    .slice(0, 5).map((it) => shareOf(it, b)).filter((x): x is NonNullable<typeof x> => !!x);
  // 가장 작은 양(한 조각 · 50g)도 끼니 기준을 35% 넘게 넘는 메뉴는 '이번 끼니 양'에서 뺀다(피자 1/8 조각 505kcal 에 기준 300kcal, 12/21).
  // 다 빠지고 권할 것도 없으면 가장 가벼운 하나만 남긴다 — 화면이 '기준보다 n kcal 많아요'를 붙인다(over).
  // 감량 목표에서만 — 증량 · 유지는 예전 그대로(독립 검수 7C S2-1)
  const shareOk = goal === 'cut' ? shareAll.filter((x) => !(b.kcal > 0 && x.kcal > b.kcal * 1.35)) : shareAll;
  const shares = (shareOk.length || picks.length || !shareAll.length ? shareOk : [shareAll.slice().sort((x, y) => x.kcal - y.kcal)[0]])
    .map((x) => ({ ...x, over: goal === 'cut' ? Math.max(0, x.kcal - b.kcal) : 0 }));

  const extremes = (['s', 'd', 't'] as const).flatMap((k) => {
    const xs = uniqByName(items.filter((it) => it.k === k && !it.per100 && !it.whole)).sort((x, y) => x.kcal - y.kcal);
    if (xs.length < 6 || xs[xs.length - 1].kcal <= xs[0].kcal) return [];
    return [{ k, light: xs.slice(0, 3), heavy: xs.slice(-3).reverse() }];
  });

  // 소스가 하나뿐이면 '가벼운 · 무거운' 비교가 안 된다 — 보여 주지 않는다(버거킹: 같은 소스가 양쪽에 나왔다)
  const sauceShown = realSauces.length >= 2;
  const heavyNames = new Set(sauceLight.map((x) => x.n));
  return {
    picks, light, heavy,
    sauceLight: sauceShown ? sauceLight : [],
    sauceHeavy: sauceShown ? sauceHeavy.filter((x) => !heavyNames.has(x.n)) : [],
    breads, addOn, zeroSwap, shares, noProtein, extremes,
  };
}

// ─── 집밥 · 자취 · 편의점 ────────────────────────────────────────────────────
export interface Staple extends EatItem { key: string; label: string; grp: string }

export const toStaple = (key: string, r: RawStaple): Staple => ({
  key, n: r[0], kcal: r[1], p: r[2], g: r[3], label: r[4], grp: r[5], k: 'm', per100: false, whole: false, ml: (r[6] ?? '').includes('l'), mfds: false, ...rawNut(r[7]),
});

/** 양으로 맞추는 재료의 배수 후보 — 1 = 덜 수 있는 것(밥 · 고구마), 2 = 통째로만(삼각김밥), 3 = 반 단위(즉석밥 · 식빵) */
const FLEX: Record<number, number[]> = { 1: [0.5, 0.75, 1, 1.25, 1.5, 2], 2: [1, 2], 3: [0.5, 1, 1.5, 2] };

/**
 * 조합 하나를 이번 끼니 기준에 맞춘다 — 늘이고 줄일 재료(밥 · 고구마 · 빵)의 양만 바꾼다.
 * 기준을 넘지 않는 가장 큰 양을 고르고, 반으로 줄여도 넘으면 반으로 두고 넘친 만큼을 알려 준다.
 */
export function fitSet(set: RawSet, staples: Record<string, RawStaple>, b: Budget, goal: Goal): Combo | null {
  const [title, , its] = set;
  const parts: (Part & { flex: number })[] = [];
  for (const [key, q, flex] of its) {
    const r = staples[key];
    if (!r) return null;
    parts.push({ it: toStaple(key, r), q, flex: flex ?? 0 });
  }
  const cap = b.kcal * TOL[goal];
  const fixed = sumParts(parts.filter((x) => !x.flex)).kcal;
  const flexParts = parts.filter((x) => x.flex);
  if (flexParts.length) {
    const per = sumParts(flexParts).kcal;
    const steps = FLEX[flexParts[0].flex] ?? FLEX[1];
    let f = steps[0];
    for (const c of steps) if (fixed + per * c <= cap) f = c;
    for (const x of flexParts) x.q = x.q * f;
  }
  return combo('set', parts.map(({ it, q }) => ({ it, q })), b, title);
}

/** 상황(집밥 · 자취 · 편의점)의 조합들 — 끼니에 맞는 것 먼저, 기준 안에 드는 것 먼저, 단백질 많은 순 */
export function guideSets(sets: RawSet[], staples: Record<string, RawStaple>, b: Budget, goal: Goal): Combo[] {
  const want = b.slot === '간식' || b.slot === '아침' ? 'l' : 'm';
  const cap = b.kcal * TOL[goal];
  const rows = sets
    .map((s) => ({ s, c: fitSet(s, staples, b, goal) }))
    .filter((x): x is { s: RawSet; c: Combo } => !!x.c);
  // 간식 기준(작음)에는 밥 끼니 조합이 맞지 않는다 — 가벼운 조합만. 아침은 둘 다(가벼운 것 먼저)
  const slotPool = b.slot === '간식' ? rows.filter((x) => x.s[1] === 'l') : rows;
  // 감량: 양을 반까지 줄여도 기준을 10% 넘게 넘는 조합(닭가슴살 현미밥 430kcal / 아침 300kcal, 12/21)은 빼고,
  // 다 빠지면 가장 덜 넘는 하나만 — 카드가 '기준보다 n kcal 많아요'를 붙인다
  // (간식처럼 기준이 작은 끼니(250kcal 미만)는 빼지 않는다 — 넘쳐도 수십 kcal 이고, 빼면 고를 것이 1~2개만 남는다)
  const tooBig = (x: { c: Combo }) => goal === 'cut' && b.kcal >= 250 && x.c.over > b.kcal * 0.1;
  const okRows = slotPool.filter((x) => !tooBig(x));
  const pool = goal !== 'cut' || okRows.length || !slotPool.length ? okRows : [slotPool.slice().sort((x, y) => x.c.over - y.c.over)[0]];
  return pool
    .sort((x, y) => {
      const fx = x.c.kcal <= cap ? 0 : 1;
      const fy = y.c.kcal <= cap ? 0 : 1;
      if (fx !== fy) return fx - fy;
      const kx = x.s[1] === want ? 0 : 1;
      const ky = y.s[1] === want ? 0 : 1;
      if (kx !== ky) return kx - ky;
      return (y.c.p ?? 0) - (x.c.p ?? 0);
    })
    .map((x) => x.c);
}

// ─── 일반 식당 ────────────────────────────────────────────────────────────────
export interface DishRow {
  it: EatItem;
  /** 기준 안에 드나 */
  fits: boolean;
  /** 넘치면 — 4등분 가운데 몇을 먹으면 기준 안인가(1~3), 그때 kcal · 단백질 */
  quarters: number | null;
  kcal: number;
  p: number | null;
}

/** 식당 메뉴 — 기준 안이면 그대로, 넘치면 "4분의 몇"만 먹으면 되는지 */
export function dishRow(it: EatItem, b: Budget, goal: Goal): DishRow {
  const cap = b.kcal * TOL[goal];
  if (it.per100 || it.whole || it.kcal <= cap || !(it.kcal > 0)) return { it, fits: it.kcal <= cap, quarters: null, kcal: it.kcal, p: it.p };
  const quarters = Math.max(1, Math.min(3, Math.floor((cap / it.kcal) * 4)));
  return { it, fits: false, quarters, kcal: Math.round((it.kcal * quarters) / 4), p: it.p == null ? null : Math.round((it.p * quarters) / 4) };
}

/** 묶음 안에서 줄 세우기 — 기준 안에 드는 것 먼저, 100kcal 당 단백질이 많은 순 */
export function rankDishes(items: EatItem[], b: Budget, goal: Goal): DishRow[] {
  return items.map((it) => dishRow(it, b, goal)).sort((x, y) => {
    if (x.fits !== y.fits) return x.fits ? -1 : 1;
    return density(y.it) - density(x.it) || x.it.kcal - y.it.kcal;
  });
}

// ─── 기록으로 ────────────────────────────────────────────────────────────────
/** 브랜드가 공개하지 않아 추정한 값으로 적은 기록인가 — 나트륨까지 추정인 것은 식사 가이드의 추정 줄뿐이다(사진 · 글의 AI 어림값과 가른다) */
export const isBrandEstimate = (i: Pick<MealEntryItem, 'approx' | 'xe'>): boolean => i.approx === true && !!i.xe?.includes('na');

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * 지난 기록에서 다시 담는 항목(12/21 '최근' 탭) — 기록에 적힌 이름 · 양 · 단위 · 단위당 값(k1 · p1) · 추정 표시를 그대로 들고 다닌다.
 * 만드는 곳은 mealReuse.ts. kcal · p 는 기록의 양(rec.q) 기준이고, 담은 배수(Part.q)가 1 이면 기록과 같은 양이다.
 */
export interface Reused extends EatItem { rec: MealEntryItem }

/** 다시 담은 항목의 양 = 기록의 양 × 배수 — 무게(g · ml)는 1 단위, 세는 단위(개 · 조각 · 줄 …)는 반 단위(기록 화면과 같은 규칙) */
export function reusedQty(rec: Pick<MealEntryItem, 'q' | 'u'>, mult: number): number {
  const raw = rec.q * mult;
  return rec.u === 'g' || rec.u === 'ml' ? Math.max(1, Math.round(raw)) : Math.max(0.5, Math.round(raw * 2) / 2);
}

/** 한 마리로 안 파는 치킨집 메뉴 · 치킨이 든 다른 음식 */
const CUP_BIRD = /(콜팝|너겟|텐더|버거|밥|윙|톡|볼|스틱|컵|강정|슈림프|샌드|피자|떡|탄두리|케이준|샐러드|감자|무$)/; // i18n-skip — 메뉴 이름에서 찾는 말
/** 한 마리로 파는 치킨인가 — 치킨 브랜드의 메인이거나 이름이 치킨으로 끝난다. 이름만 고르면 반 마리부터 담는다 */
export const wholeBird = (it: Pick<EatItem, 'n' | 'k'>, brand = false): boolean =>
  !CUP_BIRD.test(it.n) && (brand ? it.k === 'm' : /(치킨|통닭)$/.test(it.n)); // i18n-skip — 메뉴 이름에서 찾는 말

/** 무게로 적는 줄을 세는 말로도 고칠 수 있게(12/25) — 재료는 표기의 말(공기 · 개), 한 판 · 한 마리는 그 말 */
function countUnits(it: EatItem): { us?: Record<string, number> } {
  const mass = it.ml ? 'ml' : 'g';
  if (it.per100 && wholeBird(it)) return unitFields({ u: mass, us: { 조각: 90, 마리: 880, g: 1 } }); // i18n-skip — 단위 이름
  const m = /^(\d+)([^\d\s]+)$/.exec((it as Partial<Staple>).label ?? '');
  const unit = m && !/^(g|ml)$/i.test(m[2]) ? m[2] : it.whole ? (/피자/.test(it.n) ? '판' : /(치킨|통닭|후라이드|콤보|닭)/.test(it.n) ? '마리' : '') : ''; // i18n-skip — 메뉴 이름에서 찾는 말
  return unit && it.g > 0 ? unitFields({ u: mass, us: { [unit]: m ? it.g / Number(m[1]) : it.g, [mass]: 1 } }) : {};
}

/**
 * 조합 → 식사 기록 항목(최대 12개). 무게로 재는 것(g · ml)은 무게로, 메뉴 하나는 '개'로 적는다.
 * prefix = 브랜드 이름(메뉴 이름 앞에 붙여 나중에 알아보게). micro = 표의 micro(브랜드 메뉴의 무기질 · 비타민 어림). 지난 기록에서 다시 담은 것(Reused)은 기록에 적힌 대로 옮긴다.
 */
export function toMealItems(parts: Part[], prefix = '', micro?: RawMicro): MealEntryItem[] {
  const out: MealEntryItem[] = [];
  for (const { it: raw, q } of parts.slice(0, 12)) {
    const it = withMicro(raw, micro);
    const rec = (raw as Partial<Reused>).rec;
    if (rec) {
      // 지난 기록에서 다시 담은 것 — 이름에 브랜드가 이미 들어 있어 prefix 를 또 붙이지 않고, 표에서 다시 찾지 않는다.
      // 양을 안 바꿨으면 기록 그대로, 바꿨으면 기록의 단위당 값으로 다시 곱한다(mealService.withQty 와 같은 식). 추정 표시도 기록대로
      const qq = q === 1 ? rec.q : reusedQty(rec, q);
      const same = qq === rec.q;
      out.push({
        n: rec.n, q: qq, u: rec.u,
        kcal: same ? rec.kcal : Math.round(qq * rec.k1), p: same ? rec.p : Math.round(qq * rec.p1),
        k1: rec.k1, p1: rec.p1, ...(rec.approx ? { approx: true } : {}), ...(rec.sure ? { sure: rec.sure } : {}), ...nutFields(rec), ...unitFields(rec),
      });
      continue;
    }
    const name = `${prefix ? `${prefix} ` : ''}${it.n}`.slice(0, 40);
    const p = it.p ?? it.pe ?? 0; // 공식 단백질이 없으면 추정 단백질로 적는다
    // 반 개 단위가 아닌 양(식당 메뉴의 3/4 등)은 무게로 적는다 — '0.75개'는 기록 화면이 다루지 않는다
    const odd = Math.abs(q * 2 - Math.round(q * 2)) > 1e-6;
    // 열량까지 추정한 줄은 기록에도 어림 표시를 남긴다(식단 탭 고치기 화면이 '추정한 값'이라고 알린다)
    const how = it.ke ? { approx: true, sure: 'mid' as const } : { sure: 'high' as const };
    const byWeight = it.per100 || it.whole || (it as Partial<Staple>).key != null || odd;
    if (byWeight && it.g > 0) {
      const grams = Math.max(1, Math.round(it.g * q));
      const k1 = it.kcal / it.g;
      const p1 = p / it.g;
      out.push({ n: name, q: grams, u: it.ml ? 'ml' : 'g', kcal: Math.round(grams * k1), p: Math.round(grams * p1), k1: r3(k1), p1: r3(p1), ...how, ...scaleNut(it, 1 / it.g), ...countUnits(it) });
    } else {
      const qq = Math.max(0.5, Math.round(q * 2) / 2);
      out.push({ n: name, q: qq, u: it.u ?? '개', kcal: Math.round(it.kcal * qq), p: Math.round(p * qq), k1: it.kcal, p1: r3(p), ...how, ...scaleNut(it, 1), ...(it.g > 0 ? unitFields({ u: it.u ?? '개', us: { [it.u ?? '개']: it.g, [it.ml ? 'ml' : 'g']: 1 } }) : {}) });
    }
  }
  return out;
}

/** 골라 담기를 열 때 처음 펼칠 것 — 주소로 받는다('/eat?tab=recent' 최근 먹은 것 · 나머지는 추천 칸) */
export const EAT_TABS = ['recent', 'mine', 'home', 'solo', 'cvs', 'dish', 'staple'] as const;
export type EatTab = (typeof EAT_TABS)[number];

/** 주소의 tab 값 → 처음 펼칠 것. 값이 없거나 모르는 값이면 아무것도 펼치지 않는다(null). 같은 열쇠가 두 번 오면 배열로 온다 — 첫 값을 쓴다 */
export function eatTabOf(raw: unknown): EatTab | null {
  const v: unknown = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === 'string' && (EAT_TABS as readonly string[]).includes(v) ? (v as EatTab) : null;
}

/** 이름 찾기 — 띄어쓰기 · 대소문자를 무시한 포함 검색 */
export function searchItems<T extends { n: string }>(items: T[], query: string, limit = 60): T[] {
  const q = query.replace(/\s+/g, '').toLowerCase();
  if (!q) return items.slice(0, limit);
  return items.filter((it) => it.n.replace(/\s+/g, '').toLowerCase().includes(q)).slice(0, limit);
}
