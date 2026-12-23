/**
 * 코치 식단 카드 · WARNING — aiCoach 의 구조화 응답.
 *
 * AI 는 음식 구성과 양만 고른다. kcal · 단백질은 아래 식품표로 서버가 다시 계산한다
 * (표에 없는 음식만 AI 값을 쓰고 approx 표시). 하루 목표는 앱 엔진 값을 받아 쓴다 — AI 가 정하지 않는다.
 * 값은 1회 제공량 기준 근사치(국가표준식품성분표 · USDA 범위의 대표값).
 */

export interface MealItem {
  /** 음식 이름 */
  n: string;
  /** 양 */
  q: number;
  /** 단위 g · ml · 개 · 장 · 스쿱 · 큰술 */
  u: string;
  kcal: number;
  p: number;
  /** 식품표에 없어 AI 값을 쓴 항목 */
  approx?: boolean;
}

export interface CoachMeal {
  /** 끼니 이름 — 아침 · 점심 · 저녁 · 간식 · 운동 전 · 운동 후 */
  t: string;
  /** 하루 목표 대비 비율(%) — 끼니 목표 = 하루 목표 × pct */
  pct: number;
  items: MealItem[];
  kcal: number;
  p: number;
  /** 하루 목표(앱 엔진 값) — 카드에 "목표의 N%" 근거로 */
  dayKcal?: number;
}

interface Food {
  /** 이름에 이 말이 들어가면 이 음식 (앞에서부터 먼저 맞는 것) */
  keys: string[];
  /** 기준 단위와 그 단위 1 당 kcal · 단백질 */
  unit: 'g' | 'ml' | '개' | '장' | '스쿱' | '큰술';
  kcal: number;
  p: number;
  /** g 으로 받았을 때 1 단위의 무게(개 · 장 단위 음식) */
  grams?: number;
}

// g · ml 단위는 1g(1ml) 당 값
const FOODS: Food[] = [
  { keys: ['현미밥'], unit: 'g', kcal: 1.52, p: 0.03 },
  { keys: ['잡곡밥'], unit: 'g', kcal: 1.5, p: 0.035 },
  { keys: ['흰쌀밥', '백미밥', '쌀밥', '공기밥', '밥'], unit: 'g', kcal: 1.45, p: 0.025 },
  { keys: ['닭가슴살(생)', '생닭가슴살'], unit: 'g', kcal: 1.06, p: 0.23 },
  { keys: ['닭가슴살'], unit: 'g', kcal: 1.06, p: 0.23 },
  { keys: ['닭다리살'], unit: 'g', kcal: 1.6, p: 0.19 },
  { keys: ['계란흰자', '달걀흰자', '흰자'], unit: '개', kcal: 17, p: 3.6, grams: 33 },
  { keys: ['계란', '달걀', '삶은 계란', '삶은계란'], unit: '개', kcal: 72, p: 6.3, grams: 50 },
  { keys: ['바나나'], unit: '개', kcal: 105, p: 1.3, grams: 118 },
  { keys: ['사과'], unit: '개', kcal: 95, p: 0.5, grams: 180 },
  { keys: ['고구마'], unit: 'g', kcal: 1.3, p: 0.014 },
  { keys: ['감자'], unit: 'g', kcal: 0.77, p: 0.02 },
  { keys: ['오트밀', '귀리'], unit: 'g', kcal: 3.8, p: 0.13 },
  { keys: ['그릭요거트', '그릭 요거트'], unit: 'g', kcal: 0.97, p: 0.09 },
  { keys: ['우유'], unit: 'ml', kcal: 0.65, p: 0.032 },
  { keys: ['두유'], unit: 'ml', kcal: 0.54, p: 0.033 },
  { keys: ['두부'], unit: 'g', kcal: 0.97, p: 0.096 },
  { keys: ['연어'], unit: 'g', kcal: 2.08, p: 0.2 },
  { keys: ['참치캔', '참치'], unit: 'g', kcal: 1.16, p: 0.26 },
  { keys: ['소고기', '우둔', '홍두깨'], unit: 'g', kcal: 1.3, p: 0.22 },
  { keys: ['돼지 안심', '돼지안심', '안심'], unit: 'g', kcal: 1.2, p: 0.21 },
  { keys: ['프로틴', '단백질 쉐이크', '쉐이크', '웨이'], unit: '스쿱', kcal: 120, p: 24, grams: 30 },
  { keys: ['땅콩버터', '피넛버터', '피넛 버터'], unit: '큰술', kcal: 94, p: 4, grams: 16 },
  { keys: ['아몬드', '견과'], unit: 'g', kcal: 5.79, p: 0.21 },
  { keys: ['통밀빵', '호밀빵'], unit: '장', kcal: 90, p: 4, grams: 35 },
  { keys: ['식빵'], unit: '장', kcal: 95, p: 3, grams: 35 },
  { keys: ['브로콜리'], unit: 'g', kcal: 0.34, p: 0.028 },
  { keys: ['샐러드', '채소', '양상추'], unit: 'g', kcal: 0.2, p: 0.015 },
  { keys: ['김치'], unit: 'g', kcal: 0.18, p: 0.015 },
];

const UNITS = ['g', 'ml', '개', '장', '스쿱', '큰술'] as const;
const MEAL_NAMES = ['아침', '점심', '저녁', '간식', '운동 전', '운동 후'];

import { FOOD_KEYS_EN, MEAL_EN, UNIT_EN } from './coach/en';
import { FOOD_KEYS_JA, MEAL_JA, UNIT_JA } from './coach/ja';
import { FOOD_KEYS_ZH, MEAL_ZH, UNIT_ZH } from './coach/zh';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

function lookup(name: string): Food | undefined {
  const n = name.replace(/\s+/g, '');
  const hit = FOODS.find((f) => f.keys.some((k) => n.includes(k.replace(/\s+/g, ''))));
  if (hit) return hit;
  // 영어 답(2026-12-05 다국어) — 영어 이름으로도 같은 표를 찾는다(coach/en.ts FOOD_KEYS_EN)
  const lower = ` ${name.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ')} `;
  const en = FOODS.find((f) => (FOOD_KEYS_EN[f.keys[0]] ?? []).some((k) => lower.includes(` ${k} `) || lower.includes(` ${k}s `)));
  if (en) return en;
  // 일본어 답(2026-12-09) — 일본어 이름으로도 같은 표를 찾는다(coach/ja.ts FOOD_KEYS_JA)
  const ja = FOODS.find((f) => (FOOD_KEYS_JA[f.keys[0]] ?? []).some((k) => n.includes(k)));
  if (ja) return ja;
  // 중국어 답(2026-12-23) — 중국어 이름으로도 같은 표를 찾는다(coach/zh.ts FOOD_KEYS_ZH)
  return FOODS.find((f) => (FOOD_KEYS_ZH[f.keys[0]] ?? []).some((k) => n.includes(k)));
}

/** 식품표 찾기(사진으로 기록 — photoMeal.ts 가 요리표 다음에 쓴다) */
export function lookupFood(name: string): { unit: string; kcal: number; p: number; grams?: number } | undefined {
  return lookup(name);
}

/**
 * 사진 기록용 식품표 찾기(12/19) — 한국어 이름은 식품표 이름이 '끝'에 올 때만 맞는다.
 * 이름 안 어디든 맞추면 서브웨이 → 웨이(단백질 1스쿱), 프로틴바 → 프로틴 스쿱, 계란빵 → 계란 1개 50g 같은 오답이 난다.
 * 한글이 없는 이름(영어 · 일본어 답)은 원래 찾기 그대로.
 */
export function lookupFoodTail(name: string, u?: string): { unit: string; kcal: number; p: number; grams?: number } | undefined {
  const n = name.replace(/\s+/g, '');
  if (!/[가-힣]/.test(n)) return lookupForeignTail(name, u);
  const names = n.length > 2 && n.endsWith('살') ? [n, n.slice(0, -1)] : [n]; // 우둔살 = 우둔
  // 말린 것(말린 고구마 · 건바나나)은 이름이 딱 맞을 때만 — 이름 끝 생것 값으로 계산하면 3~5배 적게 나온다
  const dried = /^(말린|마른|반건조|건조|건(?!강|더기))/.test(n);
  const powder = /파우더|가루|분말/.test(n);
  return FOODS.find((f) => {
    // 단백질 가루 1스쿱 줄은 AI 단위가 스쿱일 때만(이름에 파우더 · 가루가 있으면 g 도) —
    // 프로틴 쉐이크 500ml · 딸기 쉐이크 1개 · 서브웨이(…웨이)를 가루 값(1g 4kcal)으로 계산하면 몇 배가 된다(12/19 독립 검수)
    if (f.unit === '스쿱' && u !== undefined && u !== '스쿱' && !(powder && u === 'g')) return false;
    return f.keys.some((k0) => {
      const k = k0.replace(/\s+/g, '');
      // 앞말은 2자 이하일 때만(삶은 · 생) — 소고기안심 → 돼지 '안심', 오버나이트오트밀 → 마른 귀리 같은 오답 막기. 스쿱으로 적은 단백질은 앞말 상관없이
      return names.some((x) => x === k || (!dried && x.endsWith(k) && (x.length - k.length <= 2 || (f.unit === '스쿱' && u === '스쿱'))));
    });
  });
}

/** 영어 이름 앞에 와도 같은 음식인 말(boiled egg · grilled salmon) */
const EN_OK = /^(raw|boiled|hard boiled|grilled|baked|steamed|cooked|fresh|plain|sliced|whole|organic|small|large|medium|a|one|two|three)$/;

/**
 * 사진 기록용 — 한글이 없는 이름(12/21 독립 검수 r14). 영어는 식품표 이름과 '통째로' 같을 때만(앞에 boiled · grilled 같은 말은 됨):
 * 옛 찾기(이름 속 어디든)로는 Caesar salad → 채소 0.2/g, Beef steak → 우둔 생것, Salmon salad → 연어 살이 됐다.
 * 단백질 가루 1스쿱 줄은 한국어와 같이 AI 단위가 스쿱일 때만(Protein shake 400ml → 1,600kcal 방지). 일본어는 옛 찾기 + 스쿱 가드.
 */
function lookupForeignTail(name: string, u?: string): Food | undefined {
  const powder = /powder|scoop|パウダー|粉/i.test(name);
  const scoopOk = (f: Food) => f.unit !== '스쿱' || u === undefined || u === '스쿱' || (powder && u === 'g');
  if (!/[a-z]/i.test(name)) {
    const f = lookup(name);
    return f && scoopOk(f) ? f : undefined;
  }
  const words = name.toLowerCase().replace(/[^a-z ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && EN_OK.test(words[0])) words.shift();
  if (words.length > 1 && words[0] === 'hard' && words[1] === 'boiled') words.splice(0, 2);
  const s = words.join(' ');
  if (!s) return undefined;
  return FOODS.find((f) => scoopOk(f) && (FOOD_KEYS_EN[f.keys[0]] ?? []).some((k) => s === k || s === `${k}s` || s === `${k}es`));
}

/** 이름이 식품표 열쇠와 딱 같은가(피넛버터 · 땅콩버터) — 같으면 음식표의 이름 끝 맞춤보다 식품표가 낫다 */
export function isFoodsExact(name: string): boolean {
  const n = name.replace(/\s+/g, '');
  return FOODS.some((f) => f.keys.some((k) => k.replace(/\s+/g, '') === n));
}

/** 표의 단위로 바꾼 양. 바꿀 수 없으면 NaN */
function toFoodUnits(f: Food, q: number, u: string): number {
  if (u === f.unit) return q;
  // g ↔ 개 · 장 · 스쿱 · 큰술
  if (f.grams && (u === 'g' || u === 'ml')) return q / f.grams;
  if ((f.unit === 'g' || f.unit === 'ml') && (u === 'g' || u === 'ml')) return q;
  return NaN;
}

export function normalizeItem(raw: unknown): MealItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = String(r.n ?? '').trim().slice(0, 40);
  const q = num(r.q);
  const u0 = String(r.u ?? '').trim();
  // 영어 단위(pc · slice · scoop · tbsp)는 서버 안에서는 한국어 단위로 — 앱이 화면에서 다시 바꿔 보여 준다
  const u1 = UNIT_EN[u0.toLowerCase()] ?? UNIT_JA[u0] ?? UNIT_ZH[u0] ?? u0;
  const u = (UNITS as readonly string[]).includes(u1) ? u1 : 'g';
  if (!n || !Number.isFinite(q) || q <= 0) return null;
  const qty = clamp(Math.round(q * 10) / 10, 0.5, 2000);
  const f = lookup(n);
  if (f) {
    const k = toFoodUnits(f, qty, u);
    if (Number.isFinite(k)) {
      return { n, q: qty, u, kcal: Math.round(k * f.kcal), p: Math.round(k * f.p) };
    }
  }
  const kcal = num(r.kcal);
  const p = num(r.p);
  if (!Number.isFinite(kcal)) return null;
  return {
    n, q: qty, u,
    kcal: Math.round(clamp(kcal, 0, 1500)),
    p: Math.round(clamp(Number.isFinite(p) ? p : 0, 0, 150)),
    approx: true,
  };
}

export function normalizeMeal(raw: unknown, dayKcal?: number): CoachMeal | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .slice(0, 8)
    .map(normalizeItem)
    .filter((x): x is MealItem => !!x);
  if (!items.length) return null;
  const t0 = String(r.t ?? '').trim();
  const t1 = MEAL_EN[t0.toLowerCase()] ?? MEAL_JA[t0] ?? MEAL_ZH[t0] ?? t0;
  const t = MEAL_NAMES.includes(t1) ? t1 : '식단';
  const kcal = items.reduce((a, b) => a + b.kcal, 0);
  const p = items.reduce((a, b) => a + b.p, 0);
  // 비율은 실제 합계 / 하루 목표로 다시 낸다 — AI 가 적은 % 는 쓰지 않는다
  const day = dayKcal && dayKcal > 800 ? Math.round(dayKcal) : undefined;
  const pct = day ? clamp(Math.round((kcal / day) * 100), 1, 100) : clamp(Math.round(num(r.pct) || 0), 0, 100);
  return { t, pct, items, kcal, p, ...(day ? { dayKcal: day } : {}) };
}

/** 동기부여 한 줄 — 짧게, 이모지 없이 */
export function normalizeCheer(raw: unknown): string | null {
  const w = String(raw ?? '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 80);
  return w.length >= 4 ? w : null;
}

export function normalizeWarning(raw: unknown): string | null {
  const w = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 160);
  return w.length >= 6 ? w : null;
}

