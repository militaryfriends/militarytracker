/**
 * 지난 식사 기록에서 다시 담기(12/21) — 식사 가이드의 '최근' 탭.
 *  ① 어제 같은 끼니에 먹은 것 그대로  ② 자주 먹은 것(2번 이상 기록)  ③ 최근에 먹은 것(이름이 같으면 한 번, 최신 순)
 *
 * 값은 기록에 적혀 있던 것 그대로 쓴다 — 양(q) · 단위(u) · 단위당 값(k1 · p1) · 추정 표시(approx · sure). 표에서 다시 찾지 않는다.
 * 서버를 읽지 않는다. 스토어에 이미 있는 기록(meals)만 본다.
 * 담은 뒤 기록으로 옮기는 것은 eatGuide.toMealItems(Reused 갈래)가 한다.
 *
 * 순수 함수만 둔다(React Native 를 import 하지 않는다) — npm test 로 돈다.
 */
import type { MealEntryItem, MealRecord } from '../types';
import { localDate } from '../services/workoutService';
import { reusedQty, type Reused } from './eatGuide';
import { tr } from '../i18n';
import { nutFields } from './mealNut';
import { unitFields } from './mealUnit';

/** 한 끼에 담는 가짓수 — 트레이 · firestore.rules validMeal(items 12개)과 같다 */
export const REUSE_MAX = 12;

const isMass = (u: string) => u === 'g' || u === 'ml';
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

/** 이름이 같은지 볼 때 쓰는 열쇠 — 띄어쓰기 · 대소문자를 무시한다(찾기와 같은 규칙) */
export const nameKey = (n: string): string => n.replace(/\s+/g, '').toLowerCase();

/**
 * 기록의 한 항목을 다시 담을 수 있는 모양으로 — 이름 · 양 · 칼로리가 말이 안 되면 null.
 * 숫자는 기록 그대로 둔다. 단위당 값(k1 · p1)이 빠진 옛 기록만 kcal ÷ 양으로 채운다.
 */
export function cleanEntry(x: unknown): MealEntryItem | null {
  if (!x || typeof x !== 'object') return null;
  const i = x as Partial<MealEntryItem>;
  const q = num(i.q);
  const kcal = num(i.kcal);
  if (typeof i.n !== 'string' || !i.n.trim() || typeof i.u !== 'string' || !i.u || !(q > 0) || !(kcal >= 0)) return null;
  const p = num(i.p) >= 0 ? num(i.p) : 0;
  const k1 = num(i.k1) > 0 || (num(i.k1) === 0 && kcal === 0) ? num(i.k1) : kcal / q;
  const p1 = num(i.p1) > 0 || (num(i.p1) === 0 && p === 0) ? num(i.p1) : p / q;
  return {
    n: i.n, q, u: i.u, kcal, p, k1, p1,
    ...(i.approx === true ? { approx: true } : {}),
    ...(i.sure === 'high' || i.sure === 'mid' || i.sure === 'low' ? { sure: i.sure } : {}),
    ...nutFields(i), ...unitFields(i),
  };
}

/** 기록 항목 → 가이드의 한 줄(담을 수 있는 모양). kcal · p 는 기록의 양 기준 */
export function toReused(rec: MealEntryItem): Reused {
  return {
    n: rec.n, kcal: rec.kcal, p: rec.p, g: isMass(rec.u) ? rec.q : 0, k: 'm',
    per100: false, whole: false, ml: rec.u === 'ml', mfds: false, rec,
  };
}

export interface ReuseRow {
  /** 이름 열쇠(nameKey) — 목록의 key */
  key: string;
  /** 가장 최근 기록에 적힌 값 */
  it: Reused;
  /** 이 음식이 나온 기록(끼니) 수 */
  count: number;
  /** 마지막으로 기록한 시각(ISO) */
  at: string;
}

const newestFirst = (meals: readonly MealRecord[]): MealRecord[] =>
  meals.filter((m) => !!m && Array.isArray(m.items)).slice()
    .sort((a, b) => ((a.createdAt ?? '') < (b.createdAt ?? '') ? 1 : (a.createdAt ?? '') > (b.createdAt ?? '') ? -1 : 0));

/** 이름별로 한 줄 — 값은 가장 최근 기록의 것, 순서는 최신 순. 한 기록 안에 같은 이름이 두 번 있어도 한 번으로 센다 */
function tally(meals: readonly MealRecord[]): ReuseRow[] {
  const rows = new Map<string, ReuseRow>();
  for (const m of newestFirst(meals)) {
    const seen = new Set<string>();
    for (const raw of m.items) {
      const rec = cleanEntry(raw);
      if (!rec) continue;
      const key = nameKey(rec.n);
      if (seen.has(key)) continue;
      seen.add(key);
      const had = rows.get(key);
      if (had) had.count += 1;
      else rows.set(key, { key, it: toReused(rec), count: 1, at: m.createdAt ?? '' });
    }
  }
  return [...rows.values()];
}

/** 최근에 먹은 것 — 이름이 같은 것은 한 번만(가장 최근 값), 최신 순 */
export function recentItems(meals: readonly MealRecord[], limit = 20): ReuseRow[] {
  return tally(meals).slice(0, Math.max(0, limit));
}

/**
 * 다시 담을 기록이 있는가 — 식사 가이드에 '최근' 탭이 생기는 조건(이 계정의 기록으로 recentItems 가 한 줄이라도 나온다)과 같다.
 * 식단 탭의 '최근 먹은 것 다시 담기'가 이것으로 보이고 숨는다(12/21). 스토어에 있는 기록만 본다.
 */
export function hasReusable(meals: readonly MealRecord[], uid: string | null | undefined): boolean {
  if (!uid) return false;
  return meals.some((m) => !!m && m.userId === uid && Array.isArray(m.items) && m.items.some((x) => cleanEntry(x) !== null));
}

/** 자주 먹은 것 — minCount 번 이상 기록한 음식, 많이 나온 순(같으면 최근 것 먼저) */
export function frequentItems(meals: readonly MealRecord[], minCount = 2, limit = 8): ReuseRow[] {
  return tally(meals)
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r.count >= minCount)
    .sort((a, b) => b.r.count - a.r.count || a.i - b.i)
    .slice(0, Math.max(0, limit))
    .map((x) => x.r);
}

/** 날짜 열쇠(YYYY-MM-DD, 기기 현지 날짜 — localDate)의 하루 전. 달 · 해가 바뀌어도 맞는다 */
export function dayBefore(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return '';
  // 정오로 잡아 서머타임 경계(하루가 23 · 25시간인 날)에도 날짜가 밀리지 않게
  return localDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1, 12));
}

const SURE_RANK = { low: 0, mid: 1, high: 2 } as const;

/** 같은 끼니에 같은 음식(이름 · 단위)을 두 번 적었으면 한 줄로 — 양 · 칼로리 · 단백질을 더한다 */
function mergeEntry(a: MealEntryItem, b: MealEntryItem): MealEntryItem {
  const q = a.q + b.q;
  const kcal = a.kcal + b.kcal;
  const p = a.p + b.p;
  const sameRate = a.k1 === b.k1 && a.p1 === b.p1;
  // 덜 확실한 쪽을 따른다(표시가 없는 기록은 '보통'으로 — mealService.sumItems 와 같다)
  const sure = a.sure || b.sure ? (SURE_RANK[a.sure ?? 'mid'] <= SURE_RANK[b.sure ?? 'mid'] ? a.sure ?? 'mid' : b.sure ?? 'mid') : undefined;
  return {
    n: a.n, q, u: a.u, kcal, p,
    k1: sameRate ? a.k1 : kcal / q, p1: sameRate ? a.p1 : p / q,
    ...(a.approx || b.approx ? { approx: true } : {}),
    ...(sure ? { sure } : {}),
    // 나머지 성분은 단위당 값이 같은 줄끼리 합칠 때만 남긴다(다르면 어느 쪽 값인지 알 수 없다)
    ...(sameRate && a.x && b.x ? nutFields(a) : {}), ...unitFields(a),
  };
}

export interface YesterdayMeal {
  /** 담을 항목(최대 REUSE_MAX) — 먹은 순서 */
  items: Reused[];
  /** items 의 합 */
  kcal: number;
  p: number;
  /** 가짓수 제한으로 빠진 수 */
  more: number;
}

/**
 * 어제 같은 끼니에 먹은 것 — 기록의 날짜(date, 기록한 날의 현지 날짜)와 끼니(t)로 찾는다.
 * 어제 그 끼니를 여러 번 나눠 적었으면 먹은 순서로 합친다. 없으면 null.
 */
export function sameSlotYesterday(meals: readonly MealRecord[], slot: string, todayKey: string): YesterdayMeal | null {
  const day = dayBefore(todayKey);
  if (!day) return null;
  const rows = new Map<string, MealEntryItem>();
  for (const m of newestFirst(meals).reverse()) {
    if (m.date !== day || m.t !== slot) continue;
    for (const raw of m.items) {
      const rec = cleanEntry(raw);
      if (!rec) continue;
      const key = `${nameKey(rec.n)}|${rec.u}`;
      const had = rows.get(key);
      rows.set(key, had ? mergeEntry(had, rec) : rec);
    }
  }
  if (!rows.size) return null;
  const all = [...rows.values()];
  const items = all.slice(0, REUSE_MAX).map(toReused);
  return {
    items,
    kcal: items.reduce((a, it) => a + it.kcal, 0),
    p: items.reduce((a, it) => a + (it.p ?? 0), 0),
    more: all.length - items.length,
  };
}

/**
 * 트레이의 ± 한 걸음(기록의 단위로) — 무게는 기록에 적힌 양의 10%(5g 단위, 최소 5g), 세는 단위는 반 개씩(사진 기록 화면과 같은 걸음).
 * 걸음을 '지금 양'이 아니라 '기록의 양'으로 고정한다(12/21 검수 S3-4) — 지금 양의 10%로 잡으면 210g → + → 230g → − → 205g 처럼
 * 같은 횟수를 눌러도 처음 양으로 돌아오지 않았다.
 */
export function reuseStepSize(rec: Pick<MealEntryItem, 'q' | 'u'>): number {
  return isMass(rec.u) ? Math.max(5, Math.round((rec.q * 0.1) / 5) * 5) : 0.5;
}

/**
 * 트레이의 ± — 다시 담은 항목의 다음 배수. 걸음은 reuseStepSize(기록의 양 기준으로 고정) — +와 −가 같은 걸음이라 누른 만큼 되돌아온다.
 * 처음 양으로 돌아오면 배수 1(기록 그대로 저장된다). 0 이하로 내려가면 0(트레이에서 뺀다).
 */
export function reuseStep(rec: Pick<MealEntryItem, 'q' | 'u'>, mult: number, dir: 1 | -1): number {
  if (!(rec.q > 0)) return 0;
  const next = reusedQty(rec, mult) + dir * reuseStepSize(rec);
  if (!(next > 0)) return 0;
  return next === reusedQty(rec, 1) ? 1 : next / rec.q;
}

/**
 * 트레이에서 한 줄로 합쳐도 되는 기록인지 가르는 열쇠(12/21 검수 S3-5) — 이름 · 단위에 더해 단위당 값(k1 · p1)과 추정 표시까지 같아야 같은 줄이다.
 * 트레이의 한 줄은 기록 하나의 단위당 값으로 저장된다(eatGuide.toMealItems). 이름 · 단위만 보고 합치면
 * 표 값 '밥 210g'에 사진 어림 '밥 150g'을 더했을 때 360g 전체가 앞 기록의 값으로 계산됐다.
 */
export function reuseRowId(rec: Pick<MealEntryItem, 'n' | 'u' | 'k1' | 'p1' | 'approx' | 'sure'>): string {
  return `re|${rec.n}|${rec.u}|${rec.k1}|${rec.p1}|${rec.approx ? 'a' : ''}|${rec.sure ?? ''}`;
}

/**
 * 같은 줄(reuseRowId 가 같다)에 한 번 더 담을 때 늘어나는 배수 — 양으로 더한다(150g 줄에 210g 을 더하면 360g).
 * 배수만 더하면 앞 기록의 양이 한 번 더 들어간다. qty = 더 담는 쪽의 배수(보통 1).
 */
export function reuseAddMult(had: Pick<MealEntryItem, 'q'>, add: Pick<MealEntryItem, 'q'>, qty = 1): number {
  return had.q > 0 ? (qty * add.q) / had.q : qty;
}

/**
 * 다시 담는 음식의 이름(화면에 보일 때) — '최근' 목록 · '어제 먹은 것' 카드 · 트레이가 같은 규칙을 쓴다(12/21 검수 S3-6).
 * 이름이 통째로 사전에 있을 때만(앱 재료표의 이름 등) 고른 언어로 바뀌고, 브랜드 메뉴 · 직접 넣은 이름은 기록에 적힌 그대로다.
 * 저장하는 이름은 바꾸지 않는다 — 기록에는 언제나 rec.n 그대로 적힌다(toMealItems).
 */
export const reuseName = (rec: Pick<MealEntryItem, 'n'>): string => tr(rec.n);
