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
import { findFood, type DbFood } from './foodDb';
import { foodNut, nutPerUnit, type NutKey, type NutVals } from './foodNut';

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
  /** 단위 1 당 나머지 성분(탄수화물 c · 지방 f · 당류 su · 나트륨 na …) — 공식 자료에 있는 것만. 없는 성분은 열쇠가 없다(12/23) */
  x?: NutVals;
  /** x 중 공식 값이 아니라 어림한 성분들(프랜차이즈 메뉴의 탄수화물 · 지방, 브랜드 메뉴 · 상품의 무기질 · 비타민) */
  xe?: NutKey[];
  /** 사진에서 얼마나 분명히 보였는지 */
  sure: 'high' | 'mid' | 'low';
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
const nutOut = (per: { approx?: boolean; x1?: NutVals; xe?: NutKey[] }) => (per.x1 && !per.approx ? { x: per.x1, ...(per.xe ? { xe: per.xe } : {}) } : {});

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

type Per = { k1: number; p1: number; approx?: boolean; x1?: NutVals; xe?: NutKey[] };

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
  return {
    n, q, u, k1: r1(per.k1 * 1000) / 1000, p1: r1(per.p1 * 1000) / 1000,
    kcal: Math.round(q * per.k1), p: Math.round(q * per.p1),
    ...(per.approx ? { approx: true } : {}), ...nutOut(per), sure,
  };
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
 * 이름 · 양을 고친 항목을 표로 다시 계산(AI 없음) — 확인 카드에서 이름을 바꾸면 앱이 부른다.
 * 표에 없는 이름이면 앱이 보낸 단위 1 당 값(k1 · p1, 원래 AI 어림)을 그대로 쓰고 approx.
 */
export function relookupItem(raw: unknown): PhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = String(r.n ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const q0 = Number(r.q);
  if (!n || !Number.isFinite(q0) || q0 <= 0) return null;
  const uIn = String(r.u ?? '').trim();
  let { u } = unitFor(n, uIn, NaN);
  // 개 · 조각 · 줄 · 장으로 적은 음식을 새 이름의 표에 그 단위가 없어 g 로 바꾸면 개수가 g 가 된다(김밥 1줄 → 참치김밥 1g, 12/21 S1-1).
  // 원래 단위를 그대로 두고 — 표에서 그 단위 값이 나오면 그것, 아니면 앱이 보낸 옛 값
  if (u !== uIn && (PIECE_UNITS as readonly string[]).includes(uIn)) u = uIn;
  const q = u === 'g' || u === 'ml' ? clamp(Math.round(q0), 1, 3000) : clamp(Math.round(q0 * 2) / 2 || 0.5, 0.5, 40);
  const k1 = Number(r.k1);
  const p1 = Number(r.p1);
  const old = Number.isFinite(k1) && u === uIn ? { k1: clamp(k1, 0, 2000), p1: clamp(Number.isFinite(p1) ? p1 : 0, 0, 200) } : null;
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

/**
 * 글로 기록(12/23) — 이름만 적은 한 줄('김치찌개', '계란 2개', '닭가슴살 150g')을 표로 계산한다(AI 없음).
 * 끝에 양이 있으면 그 양, 없으면 표의 기본 단위 1(계란 1개 · 식빵 1장) → 조각 무게를 아는 음식 1개 → 음식 종류별 기본 무게.
 * 기본 무게는 어림이라 sure 'low' — 앱 확인 카드에서 양을 고친다. 표에 없는 이름은 0kcal 줄로 돌려 앱에서 칼로리를 직접 넣게 한다.
 */
const TEXT_QTY = new RegExp(`^(.*?)\\s*(\\d+(?:\\.\\d+)?)\\s*(${[...PHOTO_UNITS].sort((a, b) => b.length - a.length).join('|')})$`);
function defaultGrams(n: string): number {
  const k = n.replace(/\s+/g, '');
  if (/(찌개|국밥|탕|전골|국수|라면|우동|짬뽕|짜장면|냉면|칼국수|파스타|스파게티|쌀국수|라멘|수제비)$/.test(k)) return 500;
  if (/(국|스프|수프|죽)$/.test(k)) return 300;
  if (/(덮밥|볶음밥|비빔밥|김밥|오므라이스|카레|리조또|도시락|백반|정식|버거|햄버거|샌드위치|피자|돈까스|돈가스)$/.test(k)) return 350;
  if (/(밥|공기밥)$/.test(k)) return 210;
  if (/(샐러드|떡볶이|불고기|제육볶음|닭갈비|찜|볶음|구이|스테이크|치킨|탕수육)$/.test(k)) return 200;
  if (/(김치|나물|무침|조림|반찬|장아찌|젓갈)$/.test(k)) return 50;
  if (/(빵|케이크|쿠키|과자|도넛|머핀|떡|초콜릿|아이스크림)$/.test(k)) return 80;
  return 150;
}
export function textItem(raw: unknown): PhotoItem | null {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!s) return null;
  const m = TEXT_QTY.exec(s);
  const name = (m ? m[1] : s).trim();
  if (!name) return null;
  let q: number;
  let u: string;
  if (m) {
    q = Number(m[2]);
    u = m[3];
  } else {
    const f = lookupFood(name);
    const d = findFood(name);
    if (f && !(f.unit === 'g' || f.unit === 'ml')) { q = 1; u = f.unit; }
    else if (d?.exact && d.piece) { q = 1; u = d.piece.u; }
    else if (d?.ml) { q = 250; u = 'ml'; }
    else { q = defaultGrams(name); u = 'g'; }
  }
  const hit = relookupItem({ n: name, q, u, sure: m ? 'mid' : 'low' });
  if (hit) return hit;
  // 표에 없는 음식 — 앱에서 칼로리를 직접 넣는다
  return { n: name, q: m && (m[3] === 'g' || m[3] === 'ml') ? clamp(Math.round(q), 1, 3000) : 100, u: m && m[3] === 'ml' ? 'ml' : 'g', k1: 0, p1: 0, kcal: 0, p: 0, approx: true, sure: 'low' };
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
