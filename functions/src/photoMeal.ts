/**
 * 사진으로 기록(맥스, 2026-12-15) — 음식 사진에서 음식 이름 · 양만 AI 가 고르고, 숫자는 서버 표가 정한다.
 *
 * 코치 식단 카드와 같은 원칙: AI 는 "무엇이 얼마나" 만. kcal · 단백질은 음식표(foodDb.ts — 식약처 식품영양성분 DB 로 만든
 * 일반 이름 2만여 개 + 브랜드 메뉴 · 상품 20만여 개, 12/19) → 식품표(coachMeal FOODS) 순으로 찾아 계산하고,
 * 어디에도 없는 음식만 AI 가 적은 100g 당 어림값을 쓰고 approx 표시.
 * 사진만 보고 양을 어림하므로 합계는 범위(lo ~ hi)로 함께 준다 — 화면은 '추정' 배지를 단다.
 * 사진은 저장하지 않는다(요청 안에서만 쓰고 버린다).
 */
import { isFoodsExact, lookupFoodTail as lookupFood } from './coachMeal';
import { findFood, hasFoodKey, isGenericKey, isRawKey, seenAsFoodTail, type DbFood } from './foodDb';
import {
  BAKED, BASIC_FOOD, BRAND_DISH, BUNDLE_UNITS, DISH_HEAD, EGG, JOIN_INNER, JOIN_TAILS, MEAL_DISH, NOT_APART, PLAIN_TAILS, PRODUCT_HEAD, SMALL_GRAIN, TOPPING_WORD, aliasFirst, aliasOf, cleanLine, fixBrand, fixTypo,
  isDigitToken, isJoinWord, isNumToken, isQtyToken, isRoughToken, isServeDish, isStopWord, isUnitToken, isWholeChicken, own, parseQty, serveOf, smallDefault, stripHead, stripSoft,
  UNIT_TABLE, unitRow,
  type Qty, type QtyCand,
} from './mealQty';
import { foreignLine, foreignOne } from './mealForeign';
import { foodNut, nutPerUnit, type NutKey, type NutVals } from './foodNut';
import { moreFind, moreUnits, type MoreFood } from './engine/moreFoods';

const PIECE_UNITS = ['개', '조각', '줄', '장', '스쿱', '큰술'];
export const PHOTO_UNITS = ['g', 'ml', ...PIECE_UNITS] as const;
/** 식품표(coachMeal)가 맡는 단위 — 보충제 스쿱 · 땅콩버터 큰술 · 빵 장은 그 표의 1 단위 값 그대로 */
const FOOD_TABLE_UNITS = ['스쿱', '큰술', '장'];

export interface PhotoItem {
  n: string;
  q: number;
  u: string;
  kcal: number;
  p: number;
  /** 단위 1 당 kcal · 단백질 — 앱이 양을 고치면 이것으로 다시 곱한다 */
  k1: number;
  p1: number;
  /** 표에 없어 AI 어림값을 쓴 항목 */
  approx?: boolean;
  /** 이름을 고쳤는데 표에 없어 앱이 보낸 옛 값(k1 · p1)을 그대로 둔 항목 — 새 음식의 값이 아니다(12/21, 앱이 '칼로리를 알 수 없어요'로) */
  kept?: boolean;
  /** 이름이 음식표 · 식품표 어디에도 없어 0kcal 로 돌려준 줄(12/24) — 앱이 '식품표에 없는 음식'으로 띄운다. 표에 있는 진짜 0kcal 음식(제로콜라 · 물)에는 없다 */
  miss?: boolean;
  /** 단위 1 당 나머지 성분(탄수화물 c · 지방 f · 당류 su · 나트륨 na …) — 공식 자료에 있는 것만. 없는 성분은 열쇠가 없다(12/23) */
  x?: NutVals;
  /** x 중 공식 값이 아니라 어림한 성분들(프랜차이즈 메뉴의 탄수화물 · 지방, 브랜드 메뉴 · 상품의 무기질 · 비타민) */
  xe?: NutKey[];
  /** 사진에서 얼마나 분명히 보였는지 */
  sure: 'high' | 'mid' | 'low';
  /** 이 음식을 셀 수 있는 단위마다의 무게(g · ml, 12/25) — 앱이 조각 ↔ 마리 ↔ g 로 바꿔 적게 한다. 단위가 하나뿐이면 없다 */
  us?: Record<string, number>;
  /** 화면에 먼저 보일 단위 — 적은 말("밥 2공기" → 공기)이나 그 음식을 세는 말(치킨 → 마리). u 는 옛 앱도 아는 단위 그대로 둔다 */
  ud?: string;
}

export interface PhotoMeal {
  food: boolean;
  items: PhotoItem[];
  kcal: number;
  p: number;
  /** 양을 사진으로 어림한 만큼의 범위 */
  lo: number;
  hi: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 항목에 싣는 나머지 성분 — 표에서 온 값일 때만(AI 어림 · 옛 값에는 붙이지 않는다) */
const nutOut = (per: Per) => (per.x1 && (!per.approx || per.more) ? { x: per.x1, ...(per.xe ? { xe: per.xe } : {}) } : {});

// ───────────────────────── 음식표에 없는 음식(12/25) ─────────────────────────
/**
 * 믹스커피 · 박카스 · 하이볼 · 군대리아 · 전투식량처럼 음식표에 없는 음식(engine/moreFoods — 앱과 같은 표).
 * 이름이 그대로면 음식표보다 먼저 본다(음식표의 '마그네슘'은 음료, '오메가3'는 젤리의 값이다). 앞 · 뒤에 말이 붙어 맞은 것은
 * 음식표에 그 이름이 그대로 있거나 더 길게 맞는 음식이 있으면 쓰지 않는다.
 */
function moreOf(name: string): MoreFood | undefined {
  const m = moreFind(name);
  if (!m) return undefined;
  if (m.how === 'exact') return m.food;
  const d = findFood(name);
  return d?.exact || isFoodsExact(name) || (d && d.key.length >= m.key.length) ? undefined : m.food;
}
/** 단위 1(무게 g1)의 값 — 추정치면 approx 와 어림한 성분 표시 */
function morePer(m: MoreFood, g1: number): Per {
  const { kcal, p, ...rest } = m.v;
  const x1: NutVals = {};
  for (const [k, v] of Object.entries(rest) as [NutKey, number][]) x1[k] = r1((v * g1 * 1000) / 100) / 1000;
  const keys = Object.keys(x1) as NutKey[];
  return { k1: (kcal * g1) / 100, p1: (p * g1) / 100, more: true, ...(m.why ? { approx: true } : {}), ...(keys.length ? { x1, ...(m.why ? { xe: keys } : {}) } : {}) };
}

/** 단위 1 당 값 — 표에서 찾고, 없으면 AI 의 100g 당 어림값(fallback). 못 정하면 null */
/** 음식표에서 찾되, 이 단위로 쓰면 안 되는 줄은 버린다 — 마른 면을 g 로(라면 500g × 마른 면 값),
 *  이름 끝만 맞은 마실 것을 g 로(첵스초코 40g → 초코 라떼) */
function dbFor(n: string, u: string) {
  const d = findFood(n);
  if (!d) return undefined;
  // 이름이 식품표 열쇠와 딱 같으면 식품표가 낫다 — 피넛버터 g → 땅콩버터(식품표), 음식표 이름 끝 '버터' 아님
  if (!d.exact && isFoodsExact(n)) return undefined;
  // 마른 면 상품을 g 로(삶은 그릇 무게) — 이름 끝 일반 이름(신라면 → 라면, 불닭볶음면 → 볶음면: 삶은 값)으로
  if (d.dry && (u === 'g' || u === 'ml')) return findFood(n, { tailOnly: true });
  if (!d.exact && d.ml && u === 'g') return undefined;
  // 가루를 g 로 적었는데 표의 줄이 마실 것(미숫가루 30g → 미숫가루 라떼 76/100ml = 23kcal, 12/21) — 가루 값은 표에 없다
  if (d.ml && u === 'g' && POWDER.test(n.replace(/\s+/g, ''))) return undefined;
  // 마실 것으로 적었는데(ml) 표의 줄이 기름진 먹을 것이면 이름만 같은 다른 것(말차그린 음료 ↔ 초콜릿 과자 '말차그린')
  if (u === 'ml' && !d.ml && d.kcal > 250 && !/(유|오일|기름|소스|시럽|꿀|드레싱|청|잼|버터|마요|케첩|크림)$/.test(n.replace(/\s+/g, ''))) return undefined;
  return d;
}

/** 오트밀 · 귀리 큰 그릇 — 식품표는 마른 귀리(1g 3.8kcal)라 익힌 한 그릇(250g)에 쓰면 3~5배가 된다. 120g 넘으면 AI 어림으로 */
const COOKED_GRAIN = /(오트밀|귀리|오트|oatmeal|oats|porridge)(?!.*(가루|분말|바|쿠키|우유|밀크|음료|라떼|bar|cookie|milk|powder))/i;
/** 가루 · 분말 — 마실 것 줄(ml)로 바꾸지 않는다(12/21) */
const POWDER = /(가루|분말|파우더)$/;
/** 컵라면 · 사발면 — 이름 끝 '라면'(끓인 그릇 값)으로 맞으면 AI 의 g 어림이 마른 면(65~115g)인지 끓인 그릇인지 몰라 4배까지 틀린다(12/21) */
const CUP_NOODLE = /(컵|사발)/;

/** more — 음식표에 없는 음식 표(moreFoods)의 값. 추정치라도 나머지 성분을 싣는다 */
type Per = { k1: number; p1: number; approx?: boolean; x1?: NutVals; xe?: NutKey[]; more?: true };

/** 음식표 줄의 나머지 성분을 단위 1 의 무게(g1)만큼 */
function withNut(d: DbFood, g1: number, k1: number, p1: number): Per {
  const nut = foodNut(d);
  const x1 = nutPerUnit(nut, g1);
  return { k1, p1, ...(x1 ? { x1, ...(nut?.est ? { xe: nut.est } : {}) } : {}) };
}

/** 식품표(1개 값)로 정한 항목 — 음식표에 이름 그대로 있으면 그 100g 값을 같은 열량만큼 늘려 나머지 성분을 붙인다 */
function nutByKcal(n: string, per: Per): Per {
  const d = findFood(n);
  if (!d?.exact || d.kcal < 10 || per.k1 <= 0) return per;
  return withNut(d, (per.k1 * 100) / d.kcal, per.k1, per.p1);
}

function perUnit(n: string, u: string, fallback?: { kcal100: number; p100: number }, q = 0): Per | null {
  const m = moreOf(n);
  if (m) {
    const g1 = own(moreUnits(m), u);
    return g1 ? morePer(m, g1) : null;
  }
  if (u === 'g' && q > 120 && fallback && COOKED_GRAIN.test(n.replace(/\s+/g, '')) && !findFood(n)?.exact) {
    return { k1: clamp(fallback.kcal100, 0, 900) / 100, p1: clamp(fallback.p100, 0, 90) / 100, approx: true };
  }
  const f = lookupFood(n, u);
  if (f && f.unit === u && FOOD_TABLE_UNITS.includes(u)) return nutByKcal(n, { k1: f.kcal, p1: f.p });
  const d = dbFor(n, u);
  if (d) {
    if (u === 'g' || u === 'ml') return withNut(d, 1, d.kcal / 100, d.p / 100);
    if (d.exact && d.piece && d.piece.u === u) return withNut(d, d.piece.g, (d.kcal * d.piece.g) / 100, (d.p * d.piece.g) / 100);
    // 음식표의 100g 값 × 식품표의 1개 무게(계란 · 바나나 · 사과)
    if (f && f.unit === u && f.grams) return withNut(d, f.grams, (d.kcal * f.grams) / 100, (d.p * f.grams) / 100);
    // 앱이 단위를 바꿔 보낸 줄(치킨 0.5마리 · 밥 1공기) — 그 단위의 무게만큼
    const g1 = own(unitsFor(n), u);
    if (g1) return withNut(d, g1, (d.kcal * g1) / 100, (d.p * g1) / 100);
  }
  if (f) {
    if (u === f.unit) return nutByKcal(n, { k1: f.kcal, p1: f.p });
    if (f.grams && (u === 'g' || u === 'ml')) return nutByKcal(n, { k1: f.kcal / f.grams, p1: f.p / f.grams });
    if ((f.unit === 'g' || f.unit === 'ml') && (u === 'g' || u === 'ml')) return nutByKcal(n, { k1: f.kcal, p1: f.p });
  }
  // 표에 없는 음식 — AI 의 100g 당 어림값. 개 · 조각 단위면 무게를 모르니 g 로만 받는다(normalizePhotoItem 이 맞춤)
  if (fallback && (u === 'g' || u === 'ml')) {
    return { k1: clamp(fallback.kcal100, 0, 900) / 100, p1: clamp(fallback.p100, 0, 90) / 100, approx: true };
  }
  return null;
}

/** 이 이름 · 단위에 맞는 단위 — 조각 단위가 표에 없으면 g 로 */
function unitFor(n: string, u0: string, gEstimate: number): { u: string; q?: number; aiOnly?: boolean } {
  const m = moreOf(n);
  // 이 표의 음식 — 아는 단위면 그대로, 무게로 적었는데 무게를 모르면(전투식량 500g) 이름만 적었을 때의 양
  if (m) return own(moreUnits(m), u0) ? { u: u0 } : u0 === 'g' || u0 === 'ml' ? { u: m.u, q: m.q ?? 1 } : { u: m.u };
  const known = (PHOTO_UNITS as readonly string[]).includes(u0);
  const u = known ? u0 : 'g';
  if (u === 'g' || u === 'ml') {
    const d = findFood(n);
    // 모르는 단위(인분 · 그릇)를 g 로 바꿀 때는 개수(1) 대신 AI 의 g 어림을 쓴다(12/21)
    const q = !known && Number.isFinite(gEstimate) ? gEstimate : undefined;
    return { u: d?.exact && d.ml && !POWDER.test(n.replace(/\s+/g, '')) ? 'ml' : u, ...(q !== undefined ? { q } : {}) };
  }
  const f = lookupFood(n, u);
  if (f && f.unit === u && FOOD_TABLE_UNITS.includes(u)) return { u };
  const d = findFood(n);
  // 표의 조각 단위는 AI 단위와 같을 때만 — 다르면(김밥 8조각 ↔ 표 '줄', 토스트 2조각 ↔ 표 '개') 개수를 그대로 옮기면 몇 배가 된다
  if (d?.exact && d.piece && d.piece.u === u) return { u };
  if (f && f.unit === u) return { u };
  // 마실 것을 '1개'로 적었으면 AI 의 무게 어림을 ml 로(메가커피 아이스아메리카노 1개)
  // 단, g 어림이 40 아래면 스틱 · 가루(카누 라떼 1개 13g → 13ml 10kcal, 12/21) — 표 값을 쓰지 않는다
  if (d?.ml && Number.isFinite(gEstimate)) return gEstimate >= 40 ? { u: 'ml', q: gEstimate } : { u: 'g', q: gEstimate, aiOnly: true };
  // 1개 무게를 모르는 라면 상품 — AI 의 g 어림이 마른 면(110g)인지 끓인 그릇(500g)인지 몰라 표 값을 쓰지 않는다
  if (d?.dry || (d && !d.exact && d.key.endsWith('라면') && CUP_NOODLE.test(n))) return { u: 'g', q: gEstimate, aiOnly: true };
  // 개수 단위를 모르는 음식 — AI 가 같이 적은 g 어림으로
  return { u: 'g', q: gEstimate };
}

export function normalizePhotoItem(raw: unknown): PhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = String(r.n ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const q0 = Number(r.q);
  const g = Number(r.g);
  if (!n || !Number.isFinite(q0) || q0 <= 0) return null;
  const { u, q: qOverride, aiOnly } = unitFor(n, String(r.u ?? '').trim(), Number.isFinite(g) && g > 0 ? g : NaN);
  const qRaw = qOverride ?? q0;
  if (!Number.isFinite(qRaw) || qRaw <= 0) return null;
  const q = u === 'g' || u === 'ml' ? clamp(Math.round(qRaw / 5) * 5 || 5, 5, 3000) : clamp(Math.round(qRaw * 2) / 2 || 0.5, 0.5, 40);
  const kcal100 = Number(r.kcal100);
  const p100 = Number(r.p100);
  const fb = Number.isFinite(kcal100) ? { kcal100, p100: Number.isFinite(p100) ? p100 : 0 } : undefined;
  const per = aiOnly
    ? fb && { k1: clamp(fb.kcal100, 0, 900) / 100, p1: clamp(fb.p100, 0, 90) / 100, approx: true as const }
    : perUnit(n, u, fb, q);
  if (!per) return null;
  const sure = r.sure === 'high' || r.sure === 'low' ? r.sure : 'mid';
  const item: PhotoItem = {
    n, q, u, k1: r1(per.k1 * 1000) / 1000, p1: r1(per.p1 * 1000) / 1000,
    kcal: Math.round(q * per.k1), p: Math.round(q * per.p1),
    ...(per.approx ? { approx: true } : {}), ...nutOut(per), sure,
  };
  // AI 어림값(표에 없는 음식)에는 단위 표를 붙이지 않는다. 사진에서 g 로 어림한 양은 g 로 보인다
  return per.approx && !per.more ? item : withUnits(item, n, { num: q, unit: u });
}

/** 사진에서 양을 어림한 만큼 — 분명할수록 좁게 */
const SPREAD = { high: 0.15, mid: 0.25, low: 0.35 } as const;

export function sumPhoto(items: PhotoItem[]): Omit<PhotoMeal, 'food' | 'items'> {
  const kcal = items.reduce((a, b) => a + b.kcal, 0);
  const p = items.reduce((a, b) => a + b.p, 0);
  const w = items.reduce((a, b) => a + b.kcal * SPREAD[b.sure] * (b.approx ? 1.3 : 1), 0);
  const lo = Math.max(0, Math.round((kcal - w) / 10) * 10);
  const hi = Math.round((kcal + w) / 10) * 10;
  return { kcal, p, lo, hi };
}

export function normalizePhoto(raw: unknown): PhotoMeal {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : []).slice(0, 10).map(normalizePhotoItem).filter((x): x is PhotoItem => !!x);
  const food = r.food !== false && items.length > 0;
  return { food, items: food ? items : [], ...sumPhoto(food ? items : []) };
}

/**
 * 이름 · 양 · 단위가 정해진 한 줄을 표로 계산(AI 없음) — 12/21 의 relookupItem 몸통 그대로.
 * 표에 없는 이름이면 앱이 보낸 단위 1 당 값(k1 · p1, 원래 AI 어림)을 그대로 쓰고 approx · kept.
 */
function tableItem(raw: unknown): PhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = String(r.n ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const q0 = Number(r.q);
  if (!n || !Number.isFinite(q0) || q0 <= 0) return null;
  const uIn = String(r.u ?? '').trim();
  let { u } = unitFor(n, uIn, NaN);
  // 개 · 조각 · 줄 · 장으로 적은 음식을 새 이름의 표에 그 단위가 없어 g 로 바꾸면 개수가 g 가 된다(김밥 1줄 → 참치김밥 1g, 12/21 S1-1).
  // 원래 단위를 그대로 두고 — 표에서 그 단위 값이 나오면 그것, 아니면 앱이 보낸 옛 값
  // 마리 · 판 · 공기 · 인분 — 앱이 단위를 바꿔 적은 줄(12/25). 이 음식이 그 단위를 알면 그대로
  const extra = !(PHOTO_UNITS as readonly string[]).includes(uIn) && !!own(unitsFor(n), uIn);
  // 표에 없는 이름이면 단위가 무엇이든 그대로 둔다(앱이 보낸 옛 값을 지킨다)
  const unknown = !!uIn && !moreOf(n) && !findFood(n) && !lookupFood(n, uIn);
  if (u !== uIn && ((PIECE_UNITS as readonly string[]).includes(uIn) || extra || unknown)) u = uIn.slice(0, 6);
  const q = u === 'g' || u === 'ml' ? clamp(Math.round(q0), 1, 3000) : extra ? clamp(Math.round(q0 * 1000) / 1000, 0.01, 40) : clamp(Math.round(q0 * 2) / 2 || 0.5, 0.5, 40);
  const k1 = Number(r.k1);
  const p1 = Number(r.p1);
  const old = Number.isFinite(k1) && (u === uIn || unknown) ? { k1: clamp(k1, 0, 6000), p1: clamp(Number.isFinite(p1) ? p1 : 0, 0, 600) } : null;
  // 익힌 오트밀 큰 그릇 방어(COOKED_GRAIN)도 같이 돌게 앱의 g 당 값을 어림값으로 넘긴다(오트밀 250g → 귀리 950kcal, 12/21 S1-4)
  const grain = old && (u === 'g' || u === 'ml') ? perUnit(n, u, { kcal100: old.k1 * 100, p100: old.p1 * 100 }, q) : null;
  const tab = grain?.approx ? null : perUnit(n, u);
  const per = tab ?? (old ? { ...old, approx: true } : null);
  if (!per) return null;
  const sure = r.sure === 'high' || r.sure === 'low' ? r.sure : 'mid';
  return {
    n, q, u, k1: r1(per.k1 * 1000) / 1000, p1: r1(per.p1 * 1000) / 1000,
    kcal: Math.round(q * per.k1), p: Math.round(q * per.p1),
    ...(per.approx ? { approx: true } : {}), ...(!tab && old ? { kept: true } : {}), ...(tab ? nutOut(per) : {}), sure,
  };
}

// ───────────────────────── 글로 기록(12/23) · 양 읽기와 여러 음식(12/24) ─────────────────────────
//
// 한 줄('김치찌개', '계란 2개', '밥 한 공기', '김치찌개랑 밥')을 표로 계산한다(AI 없음).
//  1) 줄을 다듬고(mealQty.cleanLine) 양 말을 읽는다(mealQty.parseQty)
//  2) 이름을 표에서 찾는다 — 그대로 → 줄임말 · 오타 · 영어(mealQty 의 작은 표, 표에 있는 음식으로만 잇는다) → 이름 끝
//  3) 한 줄에 음식이 여럿이면 나눈다 — 표에 있는 이름일 때만(사과 · 수정과 · 와플은 조사로 보지 않는다)
//  4) 양: 적은 무게 그대로 → 표가 아는 단위(계란 1개 · 김밥 1줄) → 작은 단위 표(소주 1잔 · 치킨 1마리) → 그 음식의 기본 양 × N
//  어림한 양은 sure 'low' — 앱 확인 카드가 '양은 어림한 기본값'을 띄운다. 표에 없는 이름은 0kcal 줄 + miss.

const noSp = (s: string) => s.replace(/\s+/g, '');

/** 단백질 가루 1스쿱 줄은 이름이 보충제일 때만 — 서브웨이(…웨이) · 쉐이크 · 밀크쉐이크가 가루 1스쿱으로 붙지 않게(12/24) */
const SUPPLEMENT = /프로틴|단백질|whey|protein|プロテイン|蛋白/i;
function foodsFor(name: string, u?: string) {
  if (/케밥$/.test(noSp(name))) return undefined; // '밥'으로 끝나지만 밥이 아니다(12/25)
  const f = lookupFood(name, u);
  if (f && f.unit === '스쿱' && u !== '스쿱' && !SUPPLEMENT.test(name) && noSp(name) !== '웨이') return undefined;
  return f;
}

/** 이름이 표에 있나 — 2 이름 그대로, 1 이름 끝으로, 0 없음. strict 는 크기 · 세트 말도 떼지 않고 통째로 */
function tableLevel(name: string, strict?: boolean): 0 | 1 | 2 {
  if (moreFind(name)?.how === 'exact') return 2;
  const d = findFood(name);
  if (strict ? hasFoodKey(name) : d?.exact) return 2;
  if (isFoodsExact(name)) return 2;
  const f = foodsFor(name);
  if (f && !/[가-힣]/.test(name)) return 2;
  return d || f || moreOf(name) ? 1 : 0;
}

interface Named { find: string; show: string; lvl: 1 | 2 }

/** 이름 → 표에서 찾을 이름과 화면에 보일 이름. 줄임말 · 오타 · 영어는 표에 있는 음식으로만 잇는다 */
function resolveName(name: string, strict?: boolean): Named | null {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) return null;
  const first = aliasFirst(n);
  if (first && tableLevel(first[0])) return { find: first[0], show: n, lvl: 2 };
  const lv = tableLevel(n, strict);
  if (lv === 2) return { find: n, show: n, lvl: 2 };
  const a = aliasOf(n);
  if (a && tableLevel(a[0])) return { find: a[0], show: a[1] === '=' ? n : a[1] ?? a[0], lvl: 2 };
  for (const fixed of [fixTypo(n), fixBrand(n), fixBrand(fixTypo(n))]) {
    if (fixed === n) continue;
    const l2 = tableLevel(fixed, strict);
    if (l2 === 2 || (l2 === 1 && lv === 0)) return { find: fixed, show: fixed, lvl: l2 };
  }
  return lv ? { find: n, show: n, lvl: 1 } : null;
}
/** 외국어로 적은 음식 — 표에서 찾을 이름(줄임말 표까지 지난 것: 꿀 → 자연아카시아꿀), 화면에는 적은 말 그대로 */
const abroadName = (x: { find: string; show: string }): Named => ({ find: resolveName(x.find)?.find ?? x.find, show: x.show, lvl: 2 });
const levelOf = (name: string): 0 | 1 | 2 => resolveName(name)?.lvl ?? 0;

function defaultGrams(n: string): number {
  const k = noSp(n);
  // 사탕 · 그라탕 · 맛탕 · 설탕은 탕이 아니다(12/24)
  if (/(찌개|국밥|(?<!사|그라|맛|설)탕|전골|국수|라면|우동|짬뽕|짜장면|냉면|칼국수|파스타|스파게티|쌀국수|라멘|수제비)$/.test(k)) return 500;
  if (/(국|스프|수프|죽)$/.test(k)) return 300;
  if (/(덮밥|볶음밥|비빔밥|김밥|오므라이스|카레|리조또|도시락|백반|정식|버거|햄버거|샌드위치|피자|돈까스|돈가스)$/.test(k)) return 350;
  if (/(밥|공기밥)$/.test(k)) return 210;
  if (/(샐러드|떡볶이|불고기|제육볶음|닭갈비|찜|볶음|구이|스테이크|치킨|탕수육)$/.test(k)) return 200;
  if (/(김치|나물|무침|조림|반찬|장아찌|젓갈)$/.test(k)) return 50;
  if (/(빵|케이크|쿠키|과자|도넛|머핀|떡|초콜릿|아이스크림)$/.test(k)) return 80;
  return 150;
}

type Sure = 'mid' | 'low';
interface Amount {
  q: number; u: string; sure: Sure;
  /** 낱개 무게를 몰라 기본 양을 곱한 양일 때 — 곱한 값이 한 끼를 넘으면 대신 쓸 1인분 */
  once?: { q: number; u: string };
}
/** 어림으로 곱한 양의 상한 — 넘으면 1인분 한 번으로. 12/25: 기본 양이 앱 표의 1인분이 되어(국밥 700g · 돈가스 210g) 두 그릇까지는 들어오게 넓혔다 */
const EST_MAX_KCAL = 2000;
const EST_MAX_G = 2500;
interface FoodCtx {
  k: string;
  f: ReturnType<typeof foodsFor>;
  d: DbFood | undefined;
  /** 이름이 표와 그대로 같을 때의 조각 단위(이름 끝만 맞으면 쓰지 않는다 — 컵라면 ≠ 라면 1개 500g) */
  piece: { u: string; g: number } | undefined;
  base: { q: number; u: string };
  /** 한 마리로 세는 치킨 — 이름만 적으면 반 마리 */
  whole?: boolean;
}

/** 양을 안 적은 음식의 한 번 먹는 양 — 요리는 앱 표의 1인분(mealQty SERVE), 마실 것 250ml, 나머지는 종류별 기본 무게 */
function plainServe(name: string, k: string, d: DbFood | undefined): { q: number; u: string } {
  const q = serveOf(k, d && !d.exact ? d.key : undefined);
  if (q) return { q, u: d?.ml ? 'ml' : 'g' };
  if (d?.ml) return { q: 250, u: 'ml' };
  const g = defaultGrams(name);
  // 과자 이름(포카칩 · 홈런볼 · 빼빼로)은 종류를 몰라 150g(두 봉지쯤)이 됐다 — 과자만큼 진한 음식이면 '과자'와 같은 80g(12/25). 고기는 그대로
  return { q: g === 150 && d && d.kcal >= 400 && !MEATY.test(k) ? defaultGrams('과자') : g, u: 'g' };
}
/** 진해도 한 번에 150g 쯤 먹는 것 — 고기 */
const MEATY = /(고기|살|겹|차돌|박이|곱창|대창|막창|갈비|등심|안심|항정|닭|오리|육|스테이크)/;

/** 양을 안 적었을 때 — 표의 기본 단위 1(계란 1개 · 식빵 1장) → 조각 무게를 아는 음식 1개 → 작은 기본 양(김 · 견과) → 음식 종류별 기본 무게 */
function foodCtx(name: string): FoodCtx {
  const k = noSp(name);
  const f = foodsFor(name);
  const d = findFood(name);
  const piece = d?.exact ? d.piece : undefined;
  let base: { q: number; u: string };
  if (f && !(f.unit === 'g' || f.unit === 'ml')) base = { q: 1, u: f.unit };
  else if (piece) base = { q: 1, u: piece.u };
  else {
    // 규격이 정해진 낱개(햇반 1개 210g)는 이름만 적어도 그 1개
    const firm1 = unitRow(k, '개');
    base = (firm1?.firm || firm1?.one) && firm1.u !== '개' ? { q: firm1.q, u: firm1.u }
      : smallDefault(k, d && !d.exact ? d.key : undefined) ?? plainServe(name, k, d);
  }
  return { k, f, d, piece, base, ...(isWholeChicken(k, d) && (!piece || piece.u === '조각') ? { whole: true } : {}) };
}

/** 반 마리 — 치킨을 이름만 적었을 때 · '치킨 1인분'(12/25 대표 결정) */
const HALF_CHICKEN = 440;

/**
 * 이 음식을 셀 수 있는 단위마다의 무게(g · ml) — 표가 아는 낱개 무게, 작은 단위 표(마리 · 판 · 공기 · 병 …), 요리의 1인분.
 * 앱이 이 비율로 단위를 바꾼다(열량은 그대로). 무게를 모르는 단위는 넣지 않는다.
 */
function unitsFor(name: string): Record<string, number> {
  const m = moreOf(name);
  if (m) return moreUnits(m);
  const c = foodCtx(name);
  // 마른 면 상품(신라면) — 표의 무게는 마른 면이라 g 로 바꿔 적으면 끓인 그릇 무게와 헷갈린다
  if (c.d?.dry) return {};
  const mass = c.d?.ml || c.f?.unit === 'ml' ? 'ml' : 'g';
  const out: Record<string, number> = {};
  if (c.f && c.f.unit !== 'g' && c.f.unit !== 'ml') {
    // 식품표의 1개 · 1스쿱 — 무게를 모르면 이 음식은 단위를 바꿀 수 없다
    if (!c.f.grams) return {};
    out[c.f.unit] = c.f.grams;
  }
  if (c.piece) out[c.piece.u] = c.piece.g;
  const rowKey = c.whole ? '치킨' : c.k;
  for (const r of UNIT_TABLE) {
    if (r.unit === '큰술' || r.unit === '작은술' || own(out, r.unit) || !r.re.test(rowKey)) continue;
    // 치킨의 1인분은 반 마리와 같은 말이라 따로 두지 않는다. 한 마리로 안 파는 치킨(탄두리 · 텐더)은 조각만
    if (/(치킨|통닭|후라이드)$/.test(rowKey) && (r.unit === '인분' || (!c.whole && r.unit === '마리'))) continue;
    // '공기'는 밥만 — 김밥 · 초밥 · 비빔밥도 '밥'으로 끝난다
    if (r.unit === '공기' && c.base.q !== r.q) continue;
    const w = r.u === '개' ? (own(out, '개') ?? 0) * r.q : r.unit === '줄' ? rollOf(c) ?? r.q : r.q;
    if (w > 0) out[r.unit] = w;
  }
  if (!Object.keys(out).length) {
    const tail = c.d && !c.d.exact ? c.d.key : undefined;
    if (c.base.q === 15 && c.base.u === 'g') out['큰술'] = 15;
    else if (c.base.u !== mass) return {};
    else if (mass === 'g' && ((c.base.q >= 200 && (isServeDish(c.k, tail) || [500, 300, 350, 200].includes(defaultGrams(name)))) || (c.base.q >= 100 && MEATY.test(c.k)))) out['인분'] = c.base.q;
    else if (mass === 'ml') out['잔'] = 200;
  }
  if (Object.keys(out).length) out[mass] = 1;
  return out;
}

/** 김밥 한 줄 — 1인분 표에 이 김밥의 무게가 있으면 그것(참치김밥 300g). '참치김밥'은 300g 인데 '참치김밥 1줄'은 230g 이었다(12/25) */
const rollOf = (c: FoodCtx): number | undefined => (/김밥$/.test(c.k) && c.base.u === 'g' && c.base.q >= 200 && isServeDish(c.k) ? c.base.q : undefined);

/** 이름만 적은 음식을 먼저 보일 단위 — 앞에서부터 딱 떨어지는 것 */
const SHOW_FIRST = ['공기', '인분', '큰술', '줌', '캔', '병', '줄', '개', '조각', '모'];
/** 1개로 세는 말들 — 표는 '개'로만 알지만 적은 말 그대로 보인다(라면 한 봉지 · 아메리카노 한 잔) */
const ONE_WORDS = ['잔', '컵', '캔', '병', '팩', '봉지', '그릇', '인분', '접시', '알', '마리', '덩이'];

/** 단위 표와 먼저 보일 단위를 붙인다 — u · q 는 그대로 둔다(옛 앱이 아는 단위) */
function withUnits(item: PhotoItem, find: string, qty: Qty | null): PhotoItem {
  if (item.miss || item.kept) return item;
  const us = { ...unitsFor(find) };
  const cur = own(us, item.u);
  if (!cur || Object.keys(us).length < 2) return item;
  const mass = item.u === 'g' || item.u === 'ml';
  const g = item.q * cur;
  /** 이 단위로 적으면 딱 떨어지나 — 반 단위까지 */
  const fits = (u: string) => { const w = own(us, u); return !!w && g / w >= 0.45 && Math.abs((g / w) * 2 - Math.round((g / w) * 2)) < 0.02; };
  let ud: string | undefined;
  const said = qty?.unit;
  if (said && said !== 'g' && said !== 'ml') {
    // 적은 말 그대로 — 그릇 · 접시는 1인분, 컵은 잔과 같은 양이라 이름만 바꾼다
    const same = ['그릇', '접시', '공기'].includes(said) ? '인분' : said === '컵' ? '잔' : undefined;
    if (!own(us, said) && same && own(us, same)) { us[said] = us[same]; delete us[same]; }
    else if (!own(us, said) && mass && (own(SAME_UNIT, said) ?? []).some((u) => { const w = own(us, u); if (!w || Math.abs(g / w - (qty?.num ?? 1) * (qty?.mult ?? 1)) > 0.01) return false; us[said] = w; delete us[u]; return true; })) { /* 마늘 5쪽 — 표의 '개'를 적은 말로 */ }
    else if (!own(us, said) && item.u === '개' && ONE_WORDS.includes(said) && item.q === (qty?.num ?? 1) * (qty?.mult ?? 1)) us[said] = cur;
    if (fits(said)) ud = said;
    else if (said === '인분' && isWholeChicken(noSp(find), findFood(find)) && fits('마리')) ud = '마리';
  } else if (!said && item.u === 'g' && isWholeChicken(noSp(find), findFood(find)) && fits('마리')) ud = '마리';
  else if (!said && mass && qty?.num === undefined && !/닭가슴살$/.test(noSp(find))) ud = SHOW_FIRST.find((u) => fits(u) && (g / us[u] <= 2 || Number.isInteger(Math.round((g / us[u]) * 100) / 100))); // 7.5개로는 보이지 않는다. 닭가슴살은 g 로 재 먹는 사람이 많다
  // 1개와 같은 무게인 다른 말이 있으면(소주 1개 = 1병) 그 말로 보인다
  else if (!said && item.u === '개') ud = ['병', '캔', '팩'].find((u) => own(us, u) === cur);
  return { ...item, us, ...(ud && ud !== item.u ? { ud } : {}) };
}

/** 인분 · 그릇 · 접시 = 이름만 적었을 때의 양. 낱개가 작은 음식(만두 1개 · 치킨 1조각)은 종류별 기본 무게로 */
function servingOf(name: string, c: FoodCtx): { q: number; u: string } {
  if (c.base.u === 'g' || c.base.u === 'ml') return c.base;
  if (c.f && c.f.unit === c.base.u) return c.base;
  if (c.piece && c.piece.u !== '조각' && c.piece.g >= 100) return c.base;
  const small = smallDefault(c.k, c.d && !c.d.exact ? c.d.key : undefined);
  if (small) return small;
  const q = serveOf(c.k, c.d && !c.d.exact ? c.d.key : undefined);
  return { q: q ?? defaultGrams(name), u: c.d?.ml ? 'ml' : 'g' };
}

/** 1인분 — 작은 단위 표에 인분 줄이 있으면 그것(만두 150g · 초밥 300g), 없으면 servingOf */
function serving1(name: string, c: FoodCtx): { q: number; u: string } {
  const row = unitRow(c.k, '인분');
  return row && row.u !== '개' ? { q: row.q, u: row.u } : servingOf(name, c);
}

const SERVING_UNITS = ['인분', '그릇', '접시', '공기'];
/** 무게를 모르면 개수만큼 곱하지 않는 단위 — 한 알 · 한 점은 음식마다 너무 다르다 */
const SMALL_UNITS = ['알', '점', '입', '쪽', '토막', '꼬치', '줌', '장', '피스', '조각', '줄'];
/** 뜻이 같은 단위 — 표가 아는 쪽으로 */
const SAME_UNIT: Record<string, string[]> = {
  알: ['개'], 덩이: ['개'], 마리: ['개'], 캔: ['개'], 병: ['개'], 컵: ['개'], 잔: ['개'],
  피스: ['조각', '개'], 쪽: ['조각', '개'], 개: ['조각', '장', '마리', '알'], 토막: ['조각'],
};
/** 통째로 세는 말 — 낱알이 작은 음식(딸기 · 멸치)에는 개수를 곱하지 않는다 */
const WHOLE_UNITS = ['개', '마리', '알', '덩이'];

/**
 * 단위 1 의 양.
 *  once — 개수를 곱하지 않는다(q 가 0 이면 그 음식의 기본 양): 한 알 · 한 점처럼 음식마다 너무 다른 단위, 크기를 모르는 묶음(봉지 · 팩 · 통)
 *  cap  — 낱개 무게를 모르는 음식을 통째로 셌다: 3개가 안 되면 곱하고 3개부터는 1인분 한 번
 */
interface UnitOne { q: number; u: string; firm?: boolean; once?: boolean; cap?: boolean }
function unitOne(name: string, unit: string, c: FoodCtx): UnitOne {
  const has = (u: string) => !!((c.f && c.f.unit === u) || (c.piece && c.piece.u === u));
  if (has(unit)) return { q: 1, u: unit, firm: true };
  const row = unitRow(c.k, unit);
  if (row && (row.u !== '개' || has('개'))) return { q: (unit === '줄' ? rollOf(c) : undefined) ?? row.q, u: row.u, firm: row.firm };
  // 뜻이 같은 단위의 무게를 안다(마늘 5쪽 = 5개 · 호두 5개 = 5알 · 전복 3개 = 3마리)
  if (!BUNDLE_UNITS.includes(unit)) {
    for (const u of own(SAME_UNIT, unit) ?? []) {
      if (has(u)) break;
      const r2 = unitRow(c.k, u);
      if (r2 && r2.u !== '개') return { q: r2.q, u: r2.u, firm: r2.firm };
    }
  }
  // 단백질 가루 — 한 잔 · 한 개는 1스쿱
  if (c.f && c.f.unit === '스쿱' && ['잔', '컵', '개', '병', '팩', '통', ...SERVING_UNITS].includes(unit)) return { q: 1, u: '스쿱' };
  const one = c.piece?.u === '개' ? c.piece.g : undefined;
  if (c.d?.ml) {
    // 마실 것의 그릇 — 표의 1개 부피가 그 그릇다우면 그것, 아니면 앱 표의 1회 부피(우유 200ml · 콜라 355ml · 맥주 500ml)
    if (unit === '잔' || unit === '컵') return one && one >= 200 ? { q: 1, u: '개', firm: true } : { q: 200, u: 'ml' };
    if (unit === '캔') return one && one >= 150 && one <= 600 ? { q: 1, u: '개', firm: true } : { q: 355, u: 'ml' };
    if (unit === '병') return one && one >= 250 ? { q: 1, u: '개', firm: true } : { q: 500, u: 'ml' };
    if (unit === '팩') return one && one >= 100 && one <= 1000 ? { q: 1, u: '개', firm: true } : { q: 200, u: 'ml' };
  }
  // 크기를 모르는 묶음(봉지 · 팩 · 통 · 박스 · 판) — 몇 개 들었는지 모른다(만두 1봉지 ≠ 만두 1개, 12/24 2차).
  // 한 개가 한 끼 크기인 음식(라면 · 삼각김밥 · 햄버거)은 한 봉지 = 1개, 나머지는 1인분 한 번
  if (BUNDLE_UNITS.includes(unit)) {
    if (one && one >= 100) return { q: 1, u: '개', firm: unit === '봉지' && /면$/.test(c.k) };
    // 무게로 재는 음식(과자 · 젤리 · 시리얼)은 기본 양이 한 번 먹는 양이라 한 봉지쯤으로 본다 — 낱개 무게를 모르는 음식처럼 2봉지까지만 곱한다
    if ((c.base.u === 'g' || c.base.u === 'ml') && !unitRow(c.k, '인분')) return { ...c.base, cap: true };
    return { ...serving1(name, c), once: true };
  }
  for (const u of own(SAME_UNIT, unit) ?? []) if (has(u)) return { q: 1, u, firm: unit !== '개' };
  if (SERVING_UNITS.includes(unit)) return servingOf(name, c);
  // 조각으로 세는 구운 것(파전 · 떡 · 빵) — 조각 무게를 모르니 낱개 무게를 모르는 음식과 같이 센다(파전 10조각 ≠ 1,500g)
  if ((unit === '조각' || unit === '쪽' || unit === '피스') && BAKED.test(c.k)) return { ...c.base, cap: true };
  // 알류(반숙란 · 구운란 · 훈제란) — 표가 낱개 무게를 몰라도 계란 1개 무게로 센다. 열량은 그 음식 자신의 값
  if ((unit === '개' || unit === '알') && EGG.test(c.k)) {
    const egg = foodsFor('계란');
    if (egg?.grams) return { q: egg.grams, u: 'g' };
  }
  if (SMALL_UNITS.includes(unit) || (WHOLE_UNITS.includes(unit) && SMALL_GRAIN.test(c.k))) return { q: 0, u: '', once: true };
  // 통째로 세는 단위(개 · 덩이 · 마리 · 모 · 캔 …)인데 낱개 무게를 모른다 — 기본 양(1인분)을 개수만큼 곱하면
  // 물만두 10개가 1,500g 2,925kcal 이 된다(12/24 2차). 2개까지만 곱하고 3개부터는 1인분 한 번
  return { ...c.base, cap: true };
}

/** 음식표에 없는 음식(moreFoods)의 양 — 아는 단위면 그 단위로, 모르는 세는 말(개 · 병 · 컵 …)은 그 음식을 세는 단위로 본다 */
function moreAmount(m: MoreFood, qty: Qty | null): Amount {
  const us = moreUnits(m);
  const mult = qty?.mult && qty.mult > 0 ? qty.mult : 1;
  const base: Amount = { q: (m.q ?? 1) * mult, u: m.u, sure: 'low' };
  if (!qty || qty.num === undefined) return base;
  const n = qty.num * mult;
  const mass = m.ml ? 'ml' : 'g';
  if (qty.unit === 'g' || qty.unit === 'ml') {
    // 가루(믹스커피)를 ml 로 적었으면 탄 한 잔이다 · 무게를 모르는 음식(전투식량)은 하나로
    return own(us, mass) && (qty.unit === mass || m.ml) ? { q: n, u: mass, sure: 'mid' } : base;
  }
  if (!qty.unit) {
    if (n >= 30) return own(us, mass) ? { q: n, u: mass, sure: 'mid' } : base;
    return n <= 20 && m.u !== mass ? { q: n, u: m.u, sure: 'mid' } : base;
  }
  const u = qty.unit === '컵' && own(us, '잔') ? '잔' : qty.unit;
  if (own(us, u)) return { q: n, u, sure: 'mid' };
  if (u === '큰술' || u === '작은술') return own(us, mass) ? { q: n * (u === '큰술' ? 15 : 5), u: mass, sure: 'low' } : base;
  // 한 점 · 한 입처럼 작은 말은 곱하지 않는다
  if (['점', '입', '줌', '쪽', '토막'].includes(u)) return base;
  return m.u === mass ? { q: (m.q ?? 1) * n, u: m.u, sure: 'low' } : { q: n, u: m.u, sure: 'mid' };
}

/** 읽은 양 → 표에 넣을 양과 단위 */
function amountFor(name: string, qty: Qty | null): Amount {
  const m = moreOf(name);
  if (m) return moreAmount(m, qty);
  const c = foodCtx(name);
  const firmBase = c.base.u !== 'g' && c.base.u !== 'ml';
  const mult = qty?.mult && qty.mult > 0 ? qty.mult : 1;
  // 치킨을 이름만 적었다 · '치킨 1인분' — 반 마리(전에는 1조각 248kcal, 12/25)
  if (c.whole && !qty?.unit && qty?.num === undefined) return { q: qty?.mult && qty.mult !== 0.5 ? HALF_CHICKEN * qty.mult : HALF_CHICKEN, u: 'g', sure: 'low' };
  if (c.whole && qty?.unit === '인분' && qty.num) return { q: HALF_CHICKEN * qty.num * mult, u: 'g', sure: 'low' };
  if (!qty || (qty.num === undefined && !qty.mult)) {
    // 피자는 두 조각 — 이름에 말이 더 붙은 피자(불고기피자 240g)와 같게(전에는 '피자'만 1조각이었다, 12/25)
    if (c.base.u === '조각' && /피자$/.test(c.k)) return { q: 2, u: '조각', sure: 'low' };
    // 낱개로 세지만 한 개만 먹지 않는 음식 — 1인분을 낱개 수로(만두 150g = 5개, 초밥 300g = 10개. 전에는 만두 1개 57kcal 로 적혔다, 12/25)
    const dish = c.piece && c.base.u === c.piece.u && c.piece.g > 0 && c.piece.g <= 60 ? unitRow(c.k, '인분') : undefined;
    if (dish && dish.u === 'g') return { q: Math.max(1, Math.round(dish.q / c.piece!.g)), u: c.base.u, sure: 'low' };
    return { ...c.base, sure: 'low' };
  }
  if (qty.num === undefined) {
    // 단위 없는 "반" — 조각으로 세는 음식(치킨 · 피자)은 반 조각이 아니라 한 마리 · 한 판의 절반(12/24 2차)
    if (mult === 0.5 && c.base.u === '조각') {
      const whole = unitRow(c.k, '마리') ?? unitRow(c.k, '판');
      if (whole && whole.u !== '개') return { q: whole.q / 2, u: whole.u, sure: 'low' };
    }
    return { q: c.base.q * mult, u: c.base.u, sure: firmBase ? 'mid' : 'low' };
  }
  const n = qty.num;
  if (qty.unit === 'g' || qty.unit === 'ml') return { q: n * mult, u: qty.unit, sure: 'mid' };
  // 낱개 무게를 모르는 음식 × 개수 — 3개가 안 되면 기본 양을 곱하고, 3개부터는 1인분 한 번
  const capped = (): Amount => {
    const once = serving1(name, c);
    return n >= 3 ? { ...once, sure: 'low' } : { q: c.base.q * n * mult, u: c.base.u, sure: 'low', ...(n > 1 ? { once } : {}) };
  };
  if (!qty.unit) {
    // 숫자만 — 30 이상은 무게(마실 것은 ml), 20 이하는 개수. 그 사이는 알 수 없어 기본 양
    if (n >= 30 && n <= 2000) return { q: n * mult, u: c.d?.ml ? 'ml' : 'g', sure: 'mid' };
    if (!(n <= 20 && Number.isInteger(n * 2))) return { ...c.base, sure: 'low' };
    if (firmBase) return { q: c.base.q * n * mult, u: c.base.u, sure: 'mid' };
    // 낱개 무게를 아는 음식('붕어빵 3' · '딸기 5')
    const each = ['개', '알', '마리'].map((u) => unitRow(c.k, u)).find((x) => x && x.u !== '개');
    if (each) return { q: each.q * n * mult, u: each.u, sure: 'low' };
    // 기본 양이 무게인 음식 — 낱개 무게를 모른다(알류는 계란 무게, 낱알이 작은 음식은 곱하지 않는다)
    const egg = EGG.test(c.k) ? foodsFor('계란')?.grams : undefined;
    if (egg) return { q: egg * n * mult, u: 'g', sure: 'low' };
    if (SMALL_GRAIN.test(c.k)) return { ...c.base, sure: 'low' };
    return capped();
  }
  const one = unitOne(name, qty.unit, c);
  if (one.once) return one.q > 0 ? { q: one.q, u: one.u, sure: 'low' } : { ...c.base, sure: 'low' };
  if (one.cap) return capped();
  return { q: one.q * n * mult, u: one.u, sure: one.firm ? 'mid' : 'low' };
}

/**
 * 무게 · 부피를 직접 적었는데 표가 그 단위로는 계산하지 못한다(미숫가루 30g — 표의 줄은 타 놓은 음료, 프로틴 40g — 표의 줄은 1스쿱).
 * 적은 양을 지킨다 — 기본 양(1개 · 1스쿱)으로 바꿔치지 않는다(12/24 2차).
 *  가루 1스쿱의 무게를 표가 알면 비례 계산, 모르면 그 양 그대로 0kcal + miss(앱이 '식품표에 없는 음식'으로 띄운다).
 *  null 은 '한 잔 분량으로 어림'(프로틴 300ml — 물에 탄 한 잔이라 가루 양을 모른다).
 */
function typedWeight(named: Named, a: Amount): PhotoItem | null {
  const q = clamp(Math.round(a.q), 1, 3000);
  const n = named.show.slice(0, 40);
  const f = foodsFor(named.find);
  if (f && f.unit === '스쿱') {
    if (a.u !== 'g' || q > 100 || !f.grams) return null;
    const k1 = f.kcal / f.grams;
    const p1 = f.p / f.grams;
    return { n, q, u: 'g', k1: r1(k1 * 1000) / 1000, p1: r1(p1 * 1000) / 1000, kcal: Math.round(q * k1), p: Math.round(q * p1), sure: 'mid' };
  }
  return { n, q, u: a.u, k1: 0, p1: 0, kcal: 0, p: 0, approx: true, sure: 'low', miss: true };
}

/** 표에 있는 이름 + 읽은 양 → 한 줄 */
function buildItem(named: Named, qty: Qty | null): PhotoItem | null {
  const a = amountFor(named.find, qty);
  let hit = a.q > 0 ? tableItem({ n: named.find, q: a.q, u: a.u, sure: a.sure }) : null;
  // 낱개 무게를 몰라 기본 양을 곱했는데 한 끼를 넘는다 — 기본 양이 이미 1인분이라 곱하지 않는다
  if (hit && !hit.kept && a.once && (hit.kcal > EST_MAX_KCAL || ((hit.u === 'g' || hit.u === 'ml') && hit.q > EST_MAX_G))) {
    hit = tableItem({ n: named.find, q: a.once.q, u: a.once.u, sure: 'low' });
  }
  if ((!hit || hit.kept) && qty) {
    const typed = qty.num !== undefined && (qty.unit === 'g' || qty.unit === 'ml' || (!qty.unit && qty.num >= 30));
    if (typed && (a.u === 'g' || a.u === 'ml')) {
      const kept = typedWeight(named, a);
      if (kept) return kept;
    }
    const b = amountFor(named.find, null);
    hit = tableItem({ n: named.find, q: b.q, u: b.u, sure: 'low' });
  }
  if (!hit || hit.kept) return null;
  return withUnits({ ...hit, n: named.show.slice(0, 40) }, named.find, qty);
}

/** 표에 없는 음식 — 0kcal 줄. 앱에서 칼로리를 직접 넣는다 */
function missItem(s: string, cands: QtyCand[]): PhotoItem {
  const c = cands.find((x) => !x.glued && x.qty.num !== undefined);
  const typed = c && (c.qty.unit === 'g' || c.qty.unit === 'ml') ? c.qty : undefined;
  const name = (stripSoft(c ? c.name : s) || s).slice(0, 40);
  return {
    n: name, q: typed ? clamp(Math.round((typed.num ?? 100) * (typed.mult ?? 1)), 1, 3000) : 100, u: typed?.unit === 'ml' ? 'ml' : 'g',
    k1: 0, p1: 0, kcal: 0, p: 0, approx: true, sure: 'low', miss: true,
  };
}

interface One { named: Named | null; qty: Qty | null }

/** 낱말 끝에 붙는 조사 — [조사, 다음 음식으로 넘어가는 말인가] */
const TAILS = [...JOIN_TAILS.map((t) => [t, true] as const), ...PLAIN_TAILS.map((t) => [t, false] as const)].sort((a, b) => b[0].length - a[0].length);

/** 이름이 표에 맞는 정도 — 3 일반 음식 이름 그대로(김치 · 순대), 2 표에 그대로(상품 · 메뉴 이름), 1 이름 끝으로, 0 없음 */
function rankOf(name: string): 0 | 1 | 2 | 3 {
  const nm = resolveName(name);
  if (!nm) return 0;
  if (nm.lvl === 1) return 1;
  return isGenericKey(nm.find) || isFoodsExact(nm.find) || moreFind(nm.find)?.how === 'exact' ? 3 : 2;
}

/**
 * 낱말 끝의 조사(랑 · 에 · 만 · 도 …)를 뗀 이름이 안 뗀 이름보다 잘 맞으면 그 이름.
 * 가장 잘 맞는 것, 같으면 긴 이름을 쓴다 — "파이랑" 은 파 + 이랑 이 아니라 파이 + 랑, "쌀떡볶이랑" 은 쌀떡볶이 + 랑.
 * 안 뗀 이름이 상품 표에만 있고("김치만" · "순대에") 뗀 이름이 일반 음식 이름이면 뗀다(12/24 2차).
 * 앞말까지 붙인 이름이 표에 없으면("김치찌개 백반이랑") 앞말을 하나씩 떼고 다시 본다 - 뗀 이름이 일반 음식 이름일 때만(12/30).
 */
function bestStem(prefix: string[], w: string): Stem | null {
  const whole = stemOf(prefix, w);
  if (whole || rankOf([...prefix, w].join(' ')) > 1) return whole;
  for (let i = Math.max(1, prefix.length - 2); i <= prefix.length; i++) {
    const b = stemOf(prefix.slice(i), w);
    if (b && b.join && b.rank === 3) return b;
  }
  return null;
}
interface Stem { stem: string; join: boolean; rank: number }
function stemOf(prefix: string[], w: string): Stem | null {
  let full = -1;
  let best: Stem | null = null;
  for (const [t, join] of TAILS) {
    if (w.length <= t.length || !w.endsWith(t)) continue;
    if (full < 0) full = rankOf([...prefix, w].join(' '));
    if (full === 3) return null;
    const stem = w.slice(0, -t.length);
    const rank = rankOf([...prefix, stem].join(' '));
    if (rank < 1 || rank <= full) continue;
    if (!best || rank > best.rank || (rank === best.rank && stem.length > best.stem.length)) best = { stem, join, rank };
  }
  return best;
}

/** 한 음식의 이름 찾기 — 끝에 조사가 붙었고 뗀 이름이 일반 음식 이름 그대로면 그 음식("김치만" → 김치) */
function pickName(name: string, strict?: boolean): Named | null {
  const nm = resolveName(name, strict);
  const toks = name.trim().split(' ');
  const b = bestStem(toks.slice(0, -1), toks[toks.length - 1]);
  if (b && b.rank === 3) return resolveName([...toks.slice(0, -1), b.stem].join(' ')) ?? nm;
  return nm;
}

/** 한 음식으로 읽기 — sureOnly 면 이름이 표에 그대로 있을 때만 */
function readOne(s: string, cands: QtyCand[], sureOnly: boolean): One | null {
  if (sureOnly) {
    // 줄이 통째로 표의 이름(메뉴 이름 안의 수량 — 맥너겟 4조각 · 신라면 120g)
    const whole = pickName(s, true);
    if (whole?.lvl === 2) return { named: whole, qty: null };
    for (const c of cands) {
      const nm = pickName(c.name);
      if (nm?.lvl === 2) return { named: nm, qty: c.qty };
    }
    return null;
  }
  for (const c of cands) {
    if (c.glued) continue;
    const nm = pickName(c.name);
    if (nm) return { named: nm, qty: c.qty };
  }
  const whole = pickName(s);
  return whole ? { named: whole, qty: null } : null;
}

const CUT = '\u0001';
/** 음식 사이를 가르는 문장부호 — 숫자 사이(1/2)는 아니다. 쉼표 · + · 가운뎃점은 앱이 보내기 전에 나눈다. & 는 상품 이름에 흔해(쿠키&크림) 가르지 않는다 */
const PUNCT_CUT = /(?<!\d)\s*[/;|]\s*(?!\d)/g;
/** 줄 가운데의 목록 번호("1. 김치찌개 2. 밥") · 한글 뒤 마침표(B.E.L.T. 같은 줄임말은 아니다) · 줄표 */
const LIST_CUT = /\s\d{1,2}[.)]\s+|(?<=[가-힣])\.\s+|\s+-\s+/g;

/**
 * 분명한 경계로 나누기 — 랑 · 와 · 하고 · 에, 양 말 뒤, '넣고 · 먹고', 끼니 말, / & ;
 * 조사는 '뗀 이름이 표에 있고 안 뗀 이름보다 잘 맞을 때'만 뗀다(사과 · 포도 · 수정과 · 아보카도는 그대로).
 * hard: 조사 · 이음말 · 문장부호로 나눈 횟수, soft: 양 말 뒤에서 나눈 횟수, dropped: 버린 낱말이 있다
 */
function splitStrong(s: string): { segs: string[]; hard: number; soft: number } | null {
  let glued = false;
  const toks = s.replace(LIST_CUT, ` ${CUT} `).replace(PUNCT_CUT, ` ${CUT} `).split(' ').filter(Boolean)
    .flatMap((w) => {
      // 이름과 양을 붙여 쓴 낱말("닭가슴살100g" · "계란2개") — 이름이 표에 그대로 있을 때만 둘로 가른다
      if (isQtyToken(w)) return [w];
      // 단위 없이 붙인 개수("계란2" · "공깃밥1", 12/30) - 앞 음식이 말없이 사라졌다. 숫자까지가 이름인 상품(비타500)은 그대로
      const bare = /^(.*[가-힣])(\d{1,2})$/.exec(w);
      if (bare && Number(bare[2]) >= 1 && Number(bare[2]) <= 20 && !hasFoodKey(w) && rankOf(bare[1]) >= 2) { glued = true; return [bare[1], bare[2]]; }
      // 한글 수 · 곱빼기로 붙인 양("김밥한줄 라면") - 일반 음식 이름일 때만
      if (!/\d/.test(w)) {
        if (hasFoodKey(w)) return [w];
        const k = parseQty(w).find((x) => (x.glued ? x.qty.unit !== 'g' && x.qty.unit !== 'ml' : /곱[빼배]기$/.test(w)) && w.startsWith(x.name) && (rankOf(x.name) === 3 || isMeal(x.name)));
        return k ? [k.name, w.slice(k.name.length)] : [w];
      }
      const c = parseQty(w).find((x) => x.qty.digits && x.qty.unit && w.startsWith(x.name) && (levelOf(x.name) === 2 || x.qty.unit === '인분') && !hasFoodKey(w));
      return c ? [c.name, w.slice(c.name.length)] : [w];
    });
  const segs: string[] = [];
  let lead: string[] = [];
  let cur: string[] = [];
  let qty: string[] = [];
  let hard = 0;
  let soft = 0;
  let dropped = false;
  const flush = () => {
    if (cur.length) segs.push([...lead, ...cur, ...qty].join(' '));
    else if (lead.length || qty.length) dropped = true;
    lead = []; cur = []; qty = [];
  };
  const addQty = (w: string) => { if (cur.length) qty.push(w); else lead.push(w); };
  outer: for (let i = 0; i < toks.length; i++) {
    const w = toks[i];
    if (w === CUT) { flush(); hard++; continue; }
    // 버리는 말이라도 표에 그대로 있는 요리 이름이면 음식이다("섞어찌개" 는 '섞어…' 가 아니다, 12/24 2차)
    if (isStopWord(w) && !(DISH_HEAD.test(w) && levelOf(w) === 2)) { flush(); dropped = true; continue; }
    if (isJoinWord(w)) { flush(); hard++; continue; }
    if (isQtyToken(w)) { addQty(w); continue; }
    if (isNumToken(w) && i + 1 < toks.length && isUnitToken(toks[i + 1])) { addQty(`${w}${toks[++i]}`); continue; }
    if (isDigitToken(w) && cur.length && !qty.length) { qty.push(w); continue; }
    if (isRoughToken(w)) { if (qty.length) qty.push(w); else dropped = true; continue; }
    // 양 말에 조사가 붙었다("2개랑" · "한공기를")
    for (const [t, join] of TAILS) {
      if (w.length > t.length && w.endsWith(t) && isQtyToken(w.slice(0, -t.length)) && (cur.length || lead.length)) {
        addQty(w.slice(0, -t.length));
        if (join) { flush(); hard++; }
        continue outer;
      }
    }
    // 여기부터 이름 낱말 — 앞 음식의 양 말이 끝났으면 새 음식
    if (qty.length) { flush(); soft++; }
    const st = bestStem(cur, w);
    if (st) {
      cur.push(st.stem);
      if (st.join) { flush(); hard++; } else dropped = true;
      continue;
    }
    // 붙여 쓴 "김치찌개와밥" — 양쪽이 다 표에 그대로 있을 때만
    if (!cur.length && levelOf(w) < 2) {
      for (const t of JOIN_INNER) {
        for (let at = w.indexOf(t, 1); at > 0 && at + t.length < w.length; at = w.indexOf(t, at + 1)) {
          const l = w.slice(0, at);
          const r = w.slice(at + t.length);
          if (levelOf(l) === 2 && levelOf(r) === 2) {
            cur.push(l); flush(); hard++; cur.push(r);
            continue outer;
          }
        }
      }
    }
    cur.push(w);
  }
  flush();
  if (!segs.length || (!hard && !soft && !dropped && !glued)) return null;
  return { segs, hard, soft };
}

const TOPPING_HEAD = /(샐러드|샌드위치|버거|피자|볶음밥|덮밥|비빔밥|파스타|스파게티|토스트|김밥|롤|랩|부리또|타코|포케|볼)$/;
/** 밥과 따로 적는 집 요리 이름의 끝말 — 일반 음식 이름 그대로면 띄어 쓴 줄에서 음식 하나로 친다("섞어찌개 밥") */
const HOME_DISH = /(찌개|전골|탕|국|국밥|찜|조림|볶음|구이|무침)$/;
/** 한 끼 요리 이름 하나인가(제육덮밥 · 순대국밥 · 싸이버거 · 빅맥) - 띄어 쓴 버거 이름(와퍼 주니어)도 */
const isMeal = (span: string, next = '') => {
  if (noSp(span).length < 2 || span === '버거' || (BRAND_DISH.test(span.split(' ')[0]) && !SET_DRINK.test(next) && !/소주|막걸리/.test(next))) return false;
  const real = noSp(resolveName(span)?.find ?? span);
  return levelOf(span) === 2 && !TOPPING_WORD.test(real) && sane(real) && ((real.length >= 3 && MEAL_DISH.test(real)) || /^(규|텐|가츠|사케)동$/.test(real) || BURGER.test(real.replace('버거킹', '')));
};
/** 브랜드 상품은 1개 무게를 알거나 밥 · 면 한 그릇다운 값일 때만 - 봉지 상품 값에 한 그릇 무게를 곱하지 않게(불짬뽕 3,248kcal) */
const sane = (real: string) => { const d = findFood(real); return isGenericKey(real) || !!d?.piece || (!!d && (d.kcal <= 200 || !/(탕|찌개|국밥|짬뽕|우동|국수|면)$/.test(real))); };
/** 한 끼 요리의 맛이 될 수 없는 것 - 뒤에 오면 곁들여 먹은 국 · 튀김이다 */
const MEAL_SIDE = /(국|탕|찌개|김밥|튀김)$/;
const WITH_DRINK = /^(?:제로)?(?:콜라|사이다)$|^(?:소주|맥주|생맥주|막걸리)$/;
const isQtyish = (w: string) => isQtyToken(w) || isNumToken(w) || isUnitToken(w) || isRoughToken(w);

/**
 * 띄어쓰기만으로 나누기("밥 계란 김치") — 낱말이 저마다 표에 그대로 있는 음식일 때만.
 * 이어 붙인 이름이 표에 있거나(바나나 우유 · 고구마 피자 · 치킨 마요) 재료 + 요리 이름(소고기 미역국)이면 한 음식으로 둔다.
 */
function splitSpaces(s: string): string[] | null {
  const toks = s.split(' ').filter(Boolean);
  let end = toks.length;
  while (end > 0 && isQtyish(toks[end - 1])) end--;
  const names = toks.slice(0, end);
  const tail = toks.slice(end).join(' ');
  if (names.length < 2 || names.length > 6 || names.some(isQtyish)) return null;
  // 재료를 늘어놓고 끝에 요리 이름이 오는 메뉴(치킨 베이컨 샐러드 · 스팸 계란 볶음밥)는 한 음식 — 나누지 않는다
  // 한 끼 요리가 앞에 있으면(라면 떡볶이 김밥) 재료를 늘어놓은 것이 아니다
  if (names.length >= 3 && TOPPING_HEAD.test(names[names.length - 1]) && !names.slice(0, -1).some((w, i) => isMeal(w, names[i + 1]))) return null;
  const out: string[] = [];
  let meal = false; // 앞에 한 끼 요리가 있었다
  let odd: string[] = []; // 모르는 낱말 - 뒤 음식의 꾸밈말로 붙인다
  for (let i = 0; i < names.length;) {
    let took = false;
    for (let j = names.length - 1; j >= i && !took; j--) {
      const span = names.slice(i, j + 1).join(' ');
      const joined = noSp(span);
      if (joined === '밥국' || joined === '시리얼우유') continue; // "밥 국 김치" — 밥국(국밥 이름)이 아니라 밥과 국
      // "밥 제육볶음" · "비빔밥 된장국" — 도시락 이름의 끝에 그렇게 이어 적혔을 뿐, 그 이름의 음식이 표에 없으면 따로다(12/30)
      if (j > i && !hasFoodKey(joined) && (names[i] === '밥' || (isMeal(names[i]) && MEAL_SIDE.test(names[j])))) continue;
      const lv = levelOf(span);
      const real = j === i ? resolveName(span)?.find ?? span : span; // 줄임말(제육 · 아아 · 감튀)은 잇는 음식으로 본다
      // 낱말 하나는 늘 먹는 기본 음식 · 원재료일 때만 — 상품 이름 표에만 있는 낱말('삶은' · '샌드' · '메종')이나
      // 메뉴 이름의 한 토막(와플 치킨 · 인절미 치즈볼)을 음식 하나로 치지 않는다
      const one = j === i ? (lv === 2 && (real.length >= 2 || real === '간') && moreFind(real)?.how === 'exact') || lv === 2 && (isGenericKey(real) || isFoodsExact(real)) && (BASIC_FOOD.test(noSp(real)) || isRawKey(real) || (real.length >= 3 && (HOME_DISH.test(real) || (meal && !NOT_APART.test(real)))))
          || isMeal(span, names[j + 1])
          // 바로 뒤가 술 · 탄산이면 안주다(닭발 소주 · 도시락 콜라) - 과일 · 채소는 그 맛의 술일 수 있어 뺀다(자몽 맥주)
          || (lv === 2 && real.length >= 2 && WITH_DRINK.test(names[j + 1] ?? '') && isGenericKey(real) && !isRawKey(real) && !findFood(real)?.ml)
        : lv > 0 && (isGenericKey(joined) || (seenAsFoodTail(joined) && (DISH_HEAD.test(joined) || PRODUCT_HEAD.test(joined)))) || (hasFoodKey(joined) && isMeal(span));
      if (one) { out.push([...odd, span].join(' ')); odd = []; meal ||= !s.includes('&') && isMeal(span, names[j + 1]); i = j + 1; took = true; }
    }
    // 모르는 낱말은 앞이 한 끼 요리일 때만 건너뛴다(부대찌개 라면사리 공깃밥) - 그 밖에는 메뉴 이름일 수 있어 나누지 않는다
    if (!took) { if (!meal) return null; odd.push(names[i++]); }
  }
  if (odd.length) return null;
  if (out.length < 2) return null;
  // 재료 · 맛 말 + 요리 · 상품 이름(소고기 미역국 · 돈까스 카레 · 붕어 아이스크림)은 한 음식일 수 있다 — 나누지 않는다
  for (let i = 0; i + 1 < out.length;) {
    const next = noSp(out[i + 1]);
    const head = DISH_HEAD.test(next) || /라이스$/.test(next) || (PRODUCT_HEAD.test(next) && !/(우유|두유)$/.test(next));
    const now = resolveName(out[i])?.find ?? out[i]; // 돈카츠 → 돈가스
    const kind = isMeal(out[i]) ? findFood(out[i], { tailOnly: true })?.key : undefined; // 우삼겹짬뽕 파스타 - 짬뽕파스타라는 음식이 있다
    if ((head && (isRawKey(out[i]) || TOPPING_WORD.test(noSp(now)) || TOPPING_WORD.test(noSp(out[i])))) || (kind && hasFoodKey(kind + next))) out.splice(i, 2, `${out[i]} ${out[i + 1]}`);
    else i++;
  }
  if (out.length < 2) return null;
  if (tail) out[out.length - 1] += ` ${tail}`;
  return out;
}

interface Read {
  item: PhotoItem;
  lvl: 0 | 1 | 2;
  /** 버거 세트에 딸려 온 줄 — s 감자튀김, d 콜라. 그것을 따로 적었으면 뺀다(textMeal) */
  set?: 's' | 'd';
}

/**
 * "후라이드 반 양념 반" — 반 조각씩이 아니라 두 맛의 반 마리씩(12/24 2차).
 * 맛 이름은 표에 그대로 있는 치킨일 때만(후라이드치킨 · 양념치킨 · 간장치킨). 한쪽을 못 찾으면 치킨 한 마리로 어림한다.
 * 치킨 얘기가 아닌 줄("밥 반 김치 반")은 건드리지 않는다.
 */
const RE_HALF_HALF = /^(\S{2,}?)\s*반\s*(\S{2,}?)\s*반(?:\s*(치킨|통닭))?$/;
function halfHalf(s: string): Read[] | null {
  const m = RE_HALF_HALF.exec(s);
  if (!m) return null;
  const whole = (n: string) => {
    const row = unitRow(noSp(n), '마리');
    return row && row.u !== '개' ? row : undefined;
  };
  const flavor = (x: string): Named | undefined => {
    for (const n of [`${x}치킨`, x]) {
      const nm = resolveName(n);
      if (nm?.lvl === 2 && whole(nm.find)) return nm;
    }
    return undefined;
  };
  const part = (find: string, show: string, share: number): Read | null => {
    const row = whole(find);
    const it = row ? tableItem({ n: find, q: row.q * share, u: row.u, sure: 'low' }) : null;
    return it && !it.kept ? { item: { ...it, n: show.slice(0, 40) }, lvl: 2 } : null;
  };
  const a = flavor(m[1]);
  const b = flavor(m[2]);
  if (a && b) {
    const ra = part(a.find, a.show, 0.5);
    const rb = part(b.find, b.show, 0.5);
    if (ra && rb) return [ra, rb];
  }
  const other = a ? m[2] : b ? m[1] : '';
  if (!(a || b || m[3]) || BASIC_FOOD.test(other)) return null;
  const one = part('치킨', s, 1);
  return one ? [one] : null;
}

/**
 * 버거 세트(12/25) — 표에는 버거 값만 있어 '빅맥 세트'가 버거 하나(582kcal)로 적혔다. 감자튀김 · 콜라를 줄로 더한다(보통 크기 하나씩, 어림).
 * 세트 값이 표에 따로 있으면 그 값을 쓴다. 버거가 아닌 세트(초밥 · 김밥 · 치킨)는 무엇이 딸려 오는지 몰라 그대로 둔다.
 */
const RE_SET = /^(.*?\S)\s*(?:세트|셋트)(?:\s*메뉴)?$/;
const BURGER = /버거|와퍼|빅맥|상하이|징거|맥치킨|쿼터파운더/;
function burgerSet(s: string, cands: QtyCand[]): Read[] | null {
  const tries: { name: string; qty: Qty | null }[] = [{ name: s, qty: null }, ...cands];
  for (const { name, qty } of tries) {
    const base = RE_SET.exec(name.trim())?.[1];
    if (!base || !BURGER.test(noSp(base)) || hasFoodKey(name)) continue;
    const bare = stripSoft(base) || base; // '점심에 싸이버거'
    const named = (readOne(base, [], true) ?? readOne(bare, [], true) ?? readOne(bare, [], false))?.named;
    const main = named ? buildItem(named, qty) : null;
    if (!main || main.miss) continue;
    const n = (qty?.num !== undefined && qty.unit !== 'g' && qty.unit !== 'ml' ? qty.num : 1) * (qty?.mult ?? 1);
    const side = (find: string, set: 's' | 'd'): Read[] => {
      const item = buildItem({ find, show: find, lvl: 2 }, n === 1 ? null : { mult: n });
      return item ? [{ item: { ...item, sure: 'low' }, lvl: 2, set }] : [];
    };
    return [{ item: main, lvl: 2 }, ...side('감자튀김', 's'), ...side('콜라', 'd')];
  }
  return null;
}

/** 한 줄 글자 수 — 쉼표 없이 하루 먹은 것을 죽 적으면 80자를 넘는다(뒤가 말없이 잘렸다, 12/25) */
const LINE_MAX = 200;

function readLine(text: string, depth: number): Read[] {
  const s = cleanLine(text).slice(0, LINE_MAX);
  if (!s) return [];
  // 영어 · 일본어 · 중국어로 적은 줄 — 표의 한국어 음식으로 잇고 양 말도 읽는다(mealForeign.ts). 브랜드 메뉴 이름(Big Mac)은 사전에 없어 아래로 간다
  if (depth === 0 && !/[가-힣]/.test(s)) {
    const f = foreignLine(text);
    const reads = f?.flatMap((x): Read[] => {
      if ('missing' in x) return readLine(x.missing, 1);
      const item = buildItem(abroadName(x), x.qty);
      return item ? [{ item, lvl: item.miss ? 0 : 2 }] : [];
    });
    if (reads?.length) return reads;
  }
  const cands = parseQty(s);
  const done = (o: One | null): Read[] | null => {
    if (!o?.named) return null;
    const item = buildItem(o.named, o.qty);
    return item ? [{ item, lvl: item.miss ? 0 : o.named.lvl }] : null;
  };
  // 줄이 통째로 표의 메뉴 이름이면(브랜드의 '갈릭반핫양념반') 그 메뉴 값을 쓴다
  if (depth === 0 && !hasFoodKey(s)) {
    const hh = halfHalf(s);
    if (hh) return hh;
  }
  const set = burgerSet(s, cands);
  if (set) return set;
  // ⓪ / ; 로 가른 줄("밥/계란/김치") — 조각이 다 표에 그대로 있을 때. 줄이 통째로 표의 이름이기도 하면(사딸비 사과/딸기/비트 · 김치찌개밥)
  //    조각이 전부 늘 먹는 기본 음식일 때만 나눈다(김치찌개/밥)
  if (depth < 2 && /[/;|]|[가-힣]\.\s|\s-\s|\s\d{1,2}[.)]\s/.test(s)) {
    const st = splitStrong(s);
    if (st && st.segs.length > 1) {
      const reads = st.segs.flatMap((g) => readLine(g, depth + 1));
      const basic = reads.every((r) => BASIC_FOOD.test(noSp(r.item.n)) || isRawKey(r.item.n));
      if (reads.length > 1 && reads.every((r) => r.lvl === 2) && (basic || !hasFoodKey(s))) return reads;
    }
  }
  // ① 이름이 표에 그대로 있다
  const sure = done(readOne(s, cands, true));
  if (sure) return sure;
  // 괄호 속 말("밥 (집밥)" · "떡볶이(매운맛)") — 괄호까지 붙인 이름이 표에 없으면 괄호 속을 빼고 읽는다. 숫자가 든 괄호((200g))는 양이라 둔다
  const paren = depth === 0 && /[()[\]]/.test(text.normalize('NFKC'));
  if (paren) {
    const bare = cleanLine(text.normalize('NFKC').replace(/[([]([^()[\]]*)[)\]]/g, (m0, inner: string, at: number, all: string) =>
      // '도시락 1개 (닭가슴살 150g 이상)' — 앞에 양이 이미 있으면 괄호는 설명이다. 이어 읽어 0kcal 줄이 됐다(12/31)
      (/\d/.test(inner) && !(/[가-힣a-z]/i.test(inner.replace(/\d[\d.,]*\s*(?:g|ml|kg|l|개|장|쪽|컵|공기|인분|봉지?|팩|캔|병|잔|스쿱|kcal)?/gi, '').trim()) && /\d\s*(?:개|팩|봉지?|인분|그릇|공기|판|줄|세트)\s*$/.test(all.slice(0, at)) && m0) ? ` ${inner} ` : ' ')));
    if (bare && bare !== s) {
      const again = readLine(bare, 1);
      if (again.length && again.some((r) => r.lvl > 0)) return again;
    }
  }
  // ①-2 머리 말('편의점 삼각김밥' · '점심에 삼각김밥')만 떼면 표에 그대로 있는 이름 — 이름 끝 맞춤(③)보다 먼저.
  //      붙은 채로는 세는 단위(1개)를 놓쳐 삼각김밥 하나가 350g 588kcal 로 적혔다(12/26)
  const bareHead = stripHead(s);
  // 도시락은 뗀 이름의 한 개(표의 낱개 무게)보다 편의점 도시락 한 판이 커서 예전처럼 둔다('편의점 도시락' 350g)
  if (bareHead && bareHead !== s && !/도시락/.test(bareHead)) {
    const hit = done(readOne(bareHead, parseQty(bareHead), true));
    if (hit) return hit;
  }
  // ② 한 줄에 음식이 여럿
  if (depth < 2 && !paren) {
    const st = splitStrong(s);
    if (st && (st.segs.length > 1 || st.segs[0] !== s)) {
      const reads = st.segs.flatMap((g) => readLine(g, depth + 1));
      const ok = reads.filter((r) => r.lvl > 0).length;
      // 조사 · 이음말로 나눴으면 못 찾은 음식은 0kcal 줄로 남긴다. 양 말 뒤에서만 나눴으면 전부 찾았을 때만
      // 못 찾은 조각에 양이 적혀 있으면("모르는음식 2개 우유 1잔") 따로 먹은 음식이 분명하다 - 0kcal 줄로 남긴다(12/30)
      // 상품 이름 속의 수(유어스 1400 라떼 · 한입 소스 닭가슴살)와 섞이지 않게, 조각마다 양이 있거나 '인분 · 그릇'으로 적었을 때만
      const has = (g: string, re: RegExp) => parseQty(g).some((c) => c.qty.num !== undefined && re.test(c.qty.unit ?? ''));
      const apart = () => st.segs.every((g) => has(g, /./)) || st.segs.every((g) => has(g, /^(인분|그릇|접시|공기)$/) || readLine(g, depth + 1).every((r) => r.lvl > 0));
      if (reads.length && ok > 0 && (ok === reads.length || (st.hard > 0 && !st.soft) || apart())) return reads;
    }
    const sp = splitSpaces(s) ?? (bareHead && bareHead !== s ? splitSpaces(bareHead) : null);
    if (sp) {
      const reads = sp.flatMap((g) => readLine(g, 2));
      if (reads.length > 1 && reads.every((r) => r.lvl > 0)) return reads;
    }
  }
  // ③ 이름 끝으로 맞는 음식
  const loose = done(readOne(s, cands, false));
  if (loose) return loose;
  // ④ 꼬리 · 머리 말("김치찌개요" · "점심에 김치찌개")을 떼고 다시
  const soft = stripSoft(s);
  if (soft && soft !== s) {
    const again = readLine(soft, depth + 1);
    if (again.length && again.some((r) => r.lvl > 0)) return again;
  }
  return [{ item: missItem(s, cands), lvl: 0 }];
}

/** 글로 적은 한 줄 → 항목들(한 줄에 음식이 여럿이면 여러 개). 앱은 돌아온 항목 수를 그대로 쓴다 */
export function textItems(raw: unknown): PhotoItem[] {
  return textMeal([raw]).slice(0, 12);
}

const SET_DRINK = /콜라|사이다|스프라이트|환타|커피|아메리카노|라떼|주스|아이스티|에이드|쉐이크|음료|생수|맥주/;
const SET_SIDE = /감자|프라이|후라이|너겟|치즈스틱|치즈볼|코울슬로|어니언링|콘샐러드|텐더/;
/** 한 끼에 적은 줄들 → 항목들. 버거 세트에 딸린 감자튀김 · 콜라는 사이드 · 음료를 따로 적었으면 뺀다("빅맥 세트, 제로콜라") */
/**
 * '닭가슴살 150g 구이' — 양 뒤에 온 조리법은 음식이 아니다. 앱이 짜 준 식단이 이 꼴이라 '구이 1인분 458kcal' 가 끼니마다 붙었다(12/31).
 * 표에 '재료+조리법' 이 그대로 있으면(고등어구이 · 계란프라이) 그 이름으로, 없으면 재료만 읽는다.
 */
const COOK_AFTER = /([가-힣A-Za-z][가-힣A-Za-z ]*?)\s*(\d+(?:\.\d+)?\s?(?:g|그램|ml|개|마리|토막|장|모|팩|덩이|쪽|조각|알))\s+((?:소금|양념|버터|간장)?구이|조림|찜|부침|무침|볶음|튀김|프라이|후라이|(?:삶은|구운|찐|데친|익힌)(?:\s?것|\s?거)?)(?=\s*(?:[,+·/]|$))/g;
const cookAfter = (s: string): string => s.replace(COOK_AFTER, (_m, food: string, qty: string, cook: string) => {
  const made = `${food.trim()}${cook}`.replace(/\s+/g, '');
  return /[은운찐친힌것거]$/.test(cook) || tableLevel(made) !== 2 ? `${food} ${qty}` : `${made} ${qty}`;
});

export function textMeal(lines: readonly unknown[]): PhotoItem[] {
  const reads = lines.flatMap((raw) => {
    const s = cookAfter(String(raw ?? '').slice(0, 2000).trim().replace(/\s+/g, ' ')).slice(0, LINE_MAX);
    return s ? readLine(s, 0) : [];
  });
  const typed = reads.filter((r) => !r.set).map((r) => noSp(r.item.n));
  const has = (re: RegExp) => typed.some((n) => re.test(n) && !BURGER.test(n));
  return reads.filter((r) => !(r.set === 's' && has(SET_SIDE)) && !(r.set === 'd' && has(SET_DRINK))).map((r) => r.item);
}

/** 한 줄 → 한 항목(여럿이면 첫 항목) — 옛 호출 자리용 */
export function textItem(raw: unknown): PhotoItem | null {
  return textItems(raw)[0] ?? null;
}

/**
 * 이름 · 양을 고친 항목을 표로 다시 계산(AI 없음) — 확인 카드에서 이름을 바꾸거나 [음식 더하기]로 이름을 넣으면 앱이 부른다.
 * 12/24: 이름에 양을 같이 적으면 그 양("닭가슴살 200g"), 빈 줄(0kcal · 100g)이면 그 음식의 기본 양,
 * 단위가 새 이름에 안 맞으면 같은 뜻의 양으로(김밥 1줄 → 샐러드). 줄임말 · 오타도 글로 기록과 같이 읽는다.
 * 표에 없는 이름이면 앱이 보낸 단위 1 당 값(k1 · p1)을 그대로 쓰고 kept, 그 값이 0이면 miss.
 */
export function relookupItem(raw: unknown): PhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // 다듬기 전에 자른다 — 2만 자 이름을 통째로 다듬으면 몇 초가 걸린다(12/24 2차)
  const typed = cleanLine(String(r.n ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)).slice(0, 80);
  if (!typed) return tableItem(raw);
  const cands = parseQty(typed);
  const abroad = foreignOne(typed);
  let o: One | null = abroad ? { named: abroadName(abroad), qty: abroad.qty }
    : readOne(typed, cands, true) ?? readOne(typed, cands, false);
  if (!o) {
    const soft = stripSoft(typed);
    if (soft && soft !== typed) {
      const c2 = parseQty(soft);
      o = readOne(soft, c2, true) ?? readOne(soft, c2, false);
    }
  }
  if (!o?.named) {
    const kept = tableItem(raw);
    return kept && kept.k1 === 0 && kept.kcal === 0 ? { ...kept, miss: true } : kept;
  }
  const named = o.named;
  const show = named.show.slice(0, 40);
  const q0 = Number(r.q);
  const u0 = String(r.u ?? '').trim();
  // 빈 줄 — [음식 더하기]와 표에 없던 줄. 앱은 n · q · u · k1 · p1 · sure 만 보낸다(approx 는 안 온다, 12/24 2차)
  const blank = Number(r.k1) === 0 && !Number(r.p1) && !Number(r.kcal) && q0 === 100 && u0 === 'g';
  if (o.qty || blank) {
    const item = buildItem(named, o.qty);
    if (item) return item;
  }
  const hit = tableItem({ ...r, n: named.find });
  // 단위가 마리 · 판 · 공기인데 새 음식이 그 단위를 모르면(치킨 0.5마리 → 김밥) g 로 바뀐 1g 이 온다 — 아래에서 같은 뜻의 양으로
  const lost = !!hit && u0 !== hit.u && !(PHOTO_UNITS as readonly string[]).includes(u0);
  if (hit && !hit.kept && !lost) return withUnits({ ...hit, n: show }, named.find, u0 === 'g' || u0 === 'ml' ? { num: q0, unit: u0 } : null);
  if (Number.isFinite(q0) && q0 > 0 && u0 && u0 !== 'g' && u0 !== 'ml') {
    // 공기 · 그릇은 새 음식의 1인분으로 읽는다(밥 1공기 → 김치찌개 1인분)
    const conv = buildItem(named, { num: q0, unit: ['공기', '그릇', '접시'].includes(u0) ? '인분' : u0 });
    if (conv) return conv;
  }
  return hit ? { ...hit, n: show } : null;
}

/** 모델 답 스키마 — 이름 · 양 · 얼마나 분명한지 · (표에 없을 때 쓸) 100g 당 어림값 */
export const PHOTO_SCHEMA = {
  type: 'object',
  properties: {
    food: { type: 'boolean' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'string' },
          q: { type: 'number' },
          u: { type: 'string', enum: [...PHOTO_UNITS] },
          g: { type: 'number' },
          sure: { type: 'string', enum: ['high', 'mid', 'low'] },
          kcal100: { type: 'number' },
          p100: { type: 'number' },
        },
        required: ['n', 'q', 'u', 'g', 'sure', 'kcal100', 'p100'],
        additionalProperties: false,
      },
    },
  },
  required: ['food', 'items'],
  additionalProperties: false,
} as const;

export const PHOTO_SYSTEM = `너는 음식 사진을 보고 "무엇이 얼마나 있는지"만 적는다. JSON 만 낸다.

규칙
- food: 사진에 먹을 것(음식 · 음료)이 보이면 true. 사람 · 풍경 · 글자만 있으면 false 에 items 는 [].
- items: 보이는 음식마다 하나(최대 8개). 한 그릇에 담긴 요리는 요리 하나로(김치찌개를 김치 · 두부 · 돼지고기로 나누지 않는다). 반찬은 따로.
- n: 한국어로, 흔히 부르는 이름. 포장지 · 간판에 브랜드나 메뉴 이름이 읽히면 그 이름(예: "맥도날드 빅맥"), 편의점 · 마트 상품은 포장지의 상품 이름 그대로. 짐작으로 브랜드를 지어내지 않는다.
- q · u: 사진에 보이는 양. u 는 g · ml(마실 것) · 개 · 조각 · 줄(김밥) · 장 · 스쿱 · 큰술. 셀 수 있으면 개수(치킨 3조각, 김밥 1줄, 계란 2개), 아니면 g.
  그릇 크기 · 수저 · 손을 기준으로 어림한다. 보통 1인분: 공기밥 210g, 찌개 · 국 1그릇 400g, 면 요리 1그릇 600g, 볶음 · 구이 반찬 1인분 200g.
- g: 그 양의 무게(g) 어림 — u 가 g 면 q 와 같게.
- sure: 이름과 양이 사진에서 얼마나 분명한지. 가려졌거나 소스 · 기름 양을 알 수 없으면 low.
- kcal100 · p100: 표준 조리 기준 100g(ml) 당 kcal · 단백질 g 어림값. 서버가 식품표에 없는 음식에만 쓴다.
- 먹다 남은 것이면 남은 양을 적는다. 같은 음식이 여러 접시면 합쳐서 하나로.`;

export const PHOTO_MAX_B64 = 1_600_000;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
