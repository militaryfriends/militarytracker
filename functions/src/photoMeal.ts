/**
 * 사진으로 기록(맥스, 2026-12-15) — 음식 사진에서 음식 이름 · 양만 AI 가 고르고, 숫자는 서버 표가 정한다.
 *
 * 코치 식단 카드와 같은 원칙: AI 는 "무엇이 얼마나" 만. kcal · 단백질은 요리표(아래 DISHES) → 식품표(coachMeal FOODS)
 * 순으로 찾아 계산하고, 두 표 어디에도 없는 음식만 AI 가 적은 100g 당 어림값을 쓰고 approx 표시.
 * 사진만 보고 양을 어림하므로 합계는 범위(lo ~ hi)로 함께 준다 — 화면은 '추정' 배지를 단다.
 * 사진은 저장하지 않는다(요청 안에서만 쓰고 버린다). 표의 숫자는 1인분 대표값 어림 — 밀프 검수 대상.
 */
import { lookupFood } from './coachMeal';

/** 요리 — 100g(ml) 당 kcal · 단백질 g. piece 가 있으면 그 단위 1 의 무게(g) */
interface Dish {
  keys: string[];
  kcal: number;
  p: number;
  piece?: { u: string; g: number };
  /** 마실 것(ml) */
  ml?: boolean;
}

// 찾기는 bestKey(이름 끝에 가까운 열쇠말 → 긴 열쇠말). 표 순서는 이제 결과에 상관없다
const DISHES: Dish[] = [
  { keys: ['김치찌개'], kcal: 55, p: 4 },
  { keys: ['된장찌개'], kcal: 45, p: 3.5 },
  { keys: ['순두부찌개', '순두부'], kcal: 60, p: 4.5 },
  { keys: ['부대찌개'], kcal: 110, p: 5.5 },
  { keys: ['미역국'], kcal: 25, p: 2 },
  { keys: ['갈비탕'], kcal: 70, p: 6 },
  { keys: ['설렁탕', '곰탕'], kcal: 55, p: 5 },
  { keys: ['육개장'], kcal: 55, p: 4.5 },
  { keys: ['삼계탕'], kcal: 120, p: 11 },
  { keys: ['감자탕', '뼈해장국'], kcal: 95, p: 7 },
  { keys: ['마라탕'], kcal: 90, p: 5 },
  { keys: ['국밥', '순대국', '돼지국밥'], kcal: 75, p: 5 },
  { keys: ['김치볶음밥'], kcal: 170, p: 4.5 },
  { keys: ['볶음밥'], kcal: 180, p: 5 },
  { keys: ['비빔밥'], kcal: 150, p: 5 },
  { keys: ['덮밥'], kcal: 160, p: 6 },
  { keys: ['카레'], kcal: 140, p: 3.5 },
  { keys: ['김밥'], kcal: 145, p: 4.5, piece: { u: '줄', g: 230 } },
  { keys: ['초밥'], kcal: 150, p: 7, piece: { u: '개', g: 30 } },
  { keys: ['제육볶음', '제육'], kcal: 200, p: 14 },
  { keys: ['불고기'], kcal: 165, p: 14 },
  { keys: ['닭갈비'], kcal: 160, p: 13 },
  { keys: ['오징어볶음'], kcal: 120, p: 12 },
  { keys: ['삼겹살'], kcal: 330, p: 17 },
  { keys: ['목살'], kcal: 260, p: 18 },
  { keys: ['갈비'], kcal: 280, p: 17 },
  { keys: ['족발'], kcal: 220, p: 20 },
  { keys: ['보쌈', '수육'], kcal: 250, p: 18 },
  { keys: ['돈까스', '돈가스', '카츠'], kcal: 280, p: 13 },
  { keys: ['탕수육'], kcal: 230, p: 9 },
  { keys: ['샐러드'], kcal: 100, p: 6 },
  { keys: ['양념치킨'], kcal: 300, p: 15, piece: { u: '조각', g: 90 } },
  { keys: ['후라이드', '프라이드', '치킨'], kcal: 290, p: 17, piece: { u: '조각', g: 90 } },
  { keys: ['떡볶이'], kcal: 160, p: 3 },
  { keys: ['순대'], kcal: 230, p: 9 },
  { keys: ['튀김'], kcal: 280, p: 6, piece: { u: '개', g: 40 } },
  { keys: ['라면', '라멘'], kcal: 100, p: 2, piece: { u: '개', g: 500 } },
  { keys: ['짜장면', '자장면'], kcal: 120, p: 4 },
  { keys: ['짬뽕'], kcal: 80, p: 4.5 },
  { keys: ['냉면'], kcal: 100, p: 3.5 },
  { keys: ['칼국수'], kcal: 85, p: 3.5 },
  { keys: ['쌀국수'], kcal: 70, p: 4 },
  { keys: ['우동'], kcal: 85, p: 3 },
  { keys: ['파스타', '스파게티'], kcal: 160, p: 5.5 },
  { keys: ['피자'], kcal: 270, p: 11, piece: { u: '조각', g: 120 } },
  { keys: ['햄버거', '버거'], kcal: 250, p: 12, piece: { u: '개', g: 220 } },
  { keys: ['샌드위치'], kcal: 230, p: 10, piece: { u: '개', g: 200 } },
  { keys: ['만두'], kcal: 210, p: 8, piece: { u: '개', g: 30 } },
  { keys: ['계란후라이', '달걀프라이', '계란프라이'], kcal: 196, p: 13.6, piece: { u: '개', g: 46 } },
  { keys: ['계란말이'], kcal: 160, p: 11 },
  { keys: ['회', '생선회'], kcal: 120, p: 20 },
  { keys: ['떡'], kcal: 220, p: 4 },
  { keys: ['케이크'], kcal: 330, p: 5, piece: { u: '조각', g: 100 } },
  { keys: ['도넛'], kcal: 420, p: 5, piece: { u: '개', g: 60 } },
  { keys: ['과자', '칩'], kcal: 520, p: 6 },
  { keys: ['빵'], kcal: 280, p: 8 },
  { keys: ['아메리카노', '블랙커피'], kcal: 2, p: 0.1, ml: true },
  { keys: ['라떼'], kcal: 50, p: 2.7, ml: true },
  { keys: ['제로콜라', '제로 콜라', '제로사이다'], kcal: 0, p: 0, ml: true },
  { keys: ['콜라', '사이다', '탄산음료'], kcal: 43, p: 0, ml: true },
  { keys: ['맥주'], kcal: 43, p: 0.4, ml: true },
  { keys: ['소주'], kcal: 110, p: 0, ml: true },
];

const PIECE_UNITS = ['개', '조각', '줄', '장', '스쿱', '큰술'];
export const PHOTO_UNITS = ['g', 'ml', ...PIECE_UNITS] as const;

/**
 * 요리표 찾기 — 이름 안에 든 열쇠말 중 '이름 끝에 가장 가깝게 끝나는 것', 같으면 '가장 긴 것'(12/19).
 * 한국어 음식 이름은 뒤가 본체라(치킨버거 = 버거, 참치김밥 = 김밥, 회오리감자 = 감자) 표 순서로 먼저 맞는 것을 고르던 방식은
 * 치킨버거 → 치킨, 회오리감자 → 회 처럼 엉뚱한 줄을 골랐다. 김치볶음밥은 '김치볶음밥 · 볶음밥 · 밥'이 모두 끝에서 끝나 가장 긴 줄이 이긴다.
 */
export function bestKey<T extends { keys: readonly string[] }>(rows: readonly T[], name: string): T | undefined {
  const n = name.replace(/\s+/g, '');
  let best: T | undefined;
  let bestEnd = -1;
  let bestLen = -1;
  for (const r of rows) {
    for (const k0 of r.keys) {
      const k = k0.replace(/\s+/g, '');
      if (!k) continue;
      const at = n.lastIndexOf(k);
      if (at < 0) continue;
      const end = at + k.length;
      if (end > bestEnd || (end === bestEnd && k.length > bestLen)) { best = r; bestEnd = end; bestLen = k.length; }
    }
  }
  return best;
}

function findDish(name: string): Dish | undefined {
  return bestKey(DISHES, name);
}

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

/** 단위 1 당 값 — 표에서 찾고, 없으면 AI 의 100g 당 어림값(fallback). 못 정하면 null */
function perUnit(n: string, u: string, fallback?: { kcal100: number; p100: number }): { k1: number; p1: number; approx?: boolean } | null {
  const d = findDish(n);
  if (d) {
    if (u === 'g' || u === 'ml') return { k1: d.kcal / 100, p1: d.p / 100 };
    if (d.piece) return { k1: (d.kcal * d.piece.g) / 100, p1: (d.p * d.piece.g) / 100 };
  }
  const f = lookupFood(n);
  if (f) {
    if (u === f.unit) return { k1: f.kcal, p1: f.p };
    if (f.grams && (u === 'g' || u === 'ml')) return { k1: f.kcal / f.grams, p1: f.p / f.grams };
    if ((f.unit === 'g' || f.unit === 'ml') && (u === 'g' || u === 'ml')) return { k1: f.kcal, p1: f.p };
  }
  // 표에 없는 음식(브랜드 메뉴 등) — AI 의 100g 당 어림값. 개 · 조각 단위면 무게를 모르니 g 로만 받는다(normalizePhotoItem 이 맞춤)
  if (fallback && (u === 'g' || u === 'ml')) {
    return { k1: clamp(fallback.kcal100, 0, 900) / 100, p1: clamp(fallback.p100, 0, 90) / 100, approx: true };
  }
  return null;
}

/** 이 이름 · 단위에 맞는 단위 — 조각 단위가 표에 없으면 g 로 */
function unitFor(n: string, u0: string, gEstimate: number): { u: string; q?: number } {
  const u = (PHOTO_UNITS as readonly string[]).includes(u0) ? u0 : 'g';
  if (u === 'g' || u === 'ml') {
    const d = findDish(n);
    return { u: d?.ml ? 'ml' : u };
  }
  const d = findDish(n);
  if (d?.piece) return { u: d.piece.u };
  const f = lookupFood(n);
  if (f && f.unit === u) return { u };
  if (f && f.grams && f.unit !== 'g' && f.unit !== 'ml') return { u: f.unit };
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
  const { u, q: qOverride } = unitFor(n, String(r.u ?? '').trim(), Number.isFinite(g) && g > 0 ? g : NaN);
  const qRaw = qOverride ?? q0;
  if (!Number.isFinite(qRaw) || qRaw <= 0) return null;
  const q = u === 'g' || u === 'ml' ? clamp(Math.round(qRaw / 5) * 5 || 5, 5, 3000) : clamp(Math.round(qRaw * 2) / 2 || 0.5, 0.5, 40);
  const kcal100 = Number(r.kcal100);
  const p100 = Number(r.p100);
  const per = perUnit(n, u, Number.isFinite(kcal100) ? { kcal100, p100: Number.isFinite(p100) ? p100 : 0 } : undefined);
  if (!per) return null;
  const sure = r.sure === 'high' || r.sure === 'low' ? r.sure : 'mid';
  return {
    n, q, u, k1: r1(per.k1 * 1000) / 1000, p1: r1(per.p1 * 1000) / 1000,
    kcal: Math.round(q * per.k1), p: Math.round(q * per.p1),
    ...(per.approx ? { approx: true } : {}), sure,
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
  const { u } = unitFor(n, String(r.u ?? '').trim(), NaN);
  const q = u === 'g' || u === 'ml' ? clamp(Math.round(q0), 1, 3000) : clamp(Math.round(q0 * 2) / 2 || 0.5, 0.5, 40);
  const k1 = Number(r.k1);
  const p1 = Number(r.p1);
  const per = perUnit(n, u) ?? (Number.isFinite(k1) && u === String(r.u)
    ? { k1: clamp(k1, 0, 2000), p1: clamp(Number.isFinite(p1) ? p1 : 0, 0, 200), approx: true }
    : null);
  if (!per) return null;
  const sure = r.sure === 'high' || r.sure === 'low' ? r.sure : 'mid';
  return {
    n, q, u, k1: r1(per.k1 * 1000) / 1000, p1: r1(per.p1 * 1000) / 1000,
    kcal: Math.round(q * per.k1), p: Math.round(q * per.p1),
    ...(per.approx ? { approx: true } : {}), sure,
  };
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
- n: 한국어로, 흔히 부르는 이름. 포장지 · 간판에 브랜드나 메뉴 이름이 읽히면 그 이름(예: "맥도날드 빅맥"). 짐작으로 브랜드를 지어내지 않는다.
- q · u: 사진에 보이는 양. u 는 g · ml(마실 것) · 개 · 조각 · 줄(김밥) · 장 · 스쿱 · 큰술. 셀 수 있으면 개수(치킨 3조각, 김밥 1줄, 계란 2개), 아니면 g.
  그릇 크기 · 수저 · 손을 기준으로 어림한다. 보통 1인분: 공기밥 210g, 찌개 · 국 1그릇 400g, 면 요리 1그릇 600g, 볶음 · 구이 반찬 1인분 200g.
- g: 그 양의 무게(g) 어림 — u 가 g 면 q 와 같게.
- sure: 이름과 양이 사진에서 얼마나 분명한지. 가려졌거나 소스 · 기름 양을 알 수 없으면 low.
- kcal100 · p100: 표준 조리 기준 100g(ml) 당 kcal · 단백질 g 어림값. 서버가 식품표에 없는 음식에만 쓴다.
- 먹다 남은 것이면 남은 양을 적는다. 같은 음식이 여러 접시면 합쳐서 하나로.`;

export const PHOTO_MAX_B64 = 1_600_000;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
