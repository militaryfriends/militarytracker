/**
 * 영양 상세(12/25) — 기록의 성분을 하루 기준(kdri.ts)과 견주는 계산. 화면은 app/nutrition.tsx.
 *
 * 지키는 것: 성분 값이 없는 음식을 0 으로 치지 않는다. 그래서 성분마다 '기록한 열량의 몇 %에 이 성분 값이 있나'(cov)를 같이 내고,
 * 절반이 안 되면 적다 · 많다를 말하지 않는다(COV_MIN). 물 · 제로 음료처럼 열량이 거의 없는 것은 여기서 세지 않는다.
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
import type { MealRecord, MealEntryItem } from '../types';
import { NUT_KEYS, type NutKey } from './mealNut';
import { isCap, refOf, type NutRef, type Who } from './kdri';

type Item = Pick<MealEntryItem, 'n' | 'q' | 'kcal' | 'p' | 'x' | 'xe'>;

/** 넘지 않는 쪽이 좋은 성분 — 누구나 */
export const CAP_KEYS: readonly NutKey[] = ['na', 'su', 'sf', 'ch'];
/** 비타민 · 무기질 — 구독(entitlements 'nutrition') */
export const MICRO_KEYS: readonly NutKey[] = ['ca', 'fe', 'k', 'ph', 'va', 'b1', 'b2', 'b3', 'vc', 'vd'];
/** 이만큼은 값이 있어야 적다 · 많다를 말한다 */
export const COV_MIN = 0.5;
/** 이보다 작은 열량은 '정보 없는 음식'으로 세지 않는다(물 · 제로 음료 · 아메리카노) */
const TRIVIAL_KCAL = 15;

export interface NutRow {
  k: NutKey;
  /** 하루 합(평균이면 하루 평균) */
  v: number;
  ref: NutRef | null;
  /** 기준 대비 % (기준이 없으면 null) */
  pct: number | null;
  /** 이 성분 값이 있는 열량의 몫 0~1 */
  cov: number;
  /** 이 성분 값이 없는 음식 수(열량이 거의 없는 것은 빼고) */
  miss: number;
  /** 어림값이 섞였나 */
  est: boolean;
  /** 말할 만큼 값이 있나 */
  ok: boolean;
}

/** items 를 days 일로 나눈 하루 평균 줄. days = 1 이면 그날 합계 */
export function nutRows(items: Item[], keys: readonly NutKey[], who: Who, kcal: number, days = 1): NutRow[] {
  const total = items.reduce((a, i) => a + Math.max(0, i.kcal), 0);
  return keys.map((k) => {
    let v = 0, have = 0, miss = 0, est = false;
    for (const i of items) {
      const x = i.x?.[k];
      if (x == null) { if (i.kcal >= TRIVIAL_KCAL) miss += 1; continue; }
      v += x * i.q;
      have += Math.max(0, i.kcal);
      if (i.xe?.includes(k)) est = true;
    }
    v /= Math.max(1, days);
    const ref = refOf(k, who, kcal);
    const cov = total > 0 ? have / total : 0;
    return { k, v, ref, pct: ref ? Math.round((v / ref.v) * 100) : null, cov, miss, est, ok: cov >= COV_MIN };
  });
}

export interface Share { n: string; v: number; est: boolean; pct: number }
/** 어느 음식에서 왔나 — 이름이 같은 것은 합쳐 많은 순으로, 전체에서 차지하는 몫(%)과 같이. 값이 0 인 것은 뺀다 */
export function shareOf(from: { n: string; v: number; est: boolean }[], limit = 5): Share[] {
  const by = new Map<string, { n: string; v: number; est: boolean }>();
  let total = 0;
  for (const f of from) {
    if (!(f.v > 0)) continue;
    total += f.v;
    const cur = by.get(f.n) ?? { n: f.n, v: 0, est: false };
    cur.v += f.v;
    cur.est = cur.est || f.est;
    by.set(f.n, cur);
  }
  return [...by.values()].sort((a, b) => b.v - a.v).slice(0, limit).map((f) => ({ ...f, pct: Math.round((f.v / total) * 100) }));
}

const addDays = (d: string, n: number): string => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** end 를 포함한 최근 days 일의 기록 — 기록이 있는 날만 센다(안 적은 날을 0 으로 치면 적게 먹은 것처럼 보인다) */
export function windowOf(meals: MealRecord[], uid: string | undefined, end: string, days: number): { items: MealEntryItem[]; logged: number } {
  const from = addDays(end, -(days - 1));
  const seen = new Set<string>();
  const items: MealEntryItem[] = [];
  for (const m of meals) {
    if (m.userId !== uid || m.date < from || m.date > end) continue;
    if (!m.items.length) continue;
    seen.add(m.date);
    items.push(...m.items);
  }
  return { items, logged: seen.size };
}

/**
 * '7일 평균'에 넣을 기록 — 오늘을 보고 있으면 오늘은 뺀다(12/25). 아침만 적은 날이 하루로 들어가 평균이 낮아지고
 * '적게 기록된 성분'이 부풀었다. 어제까지 7일에 기록이 없으면 오늘 것이라도 보인다(upToYesterday: false).
 */
export function weekOf(meals: MealRecord[], uid: string | undefined, day: string, today: string, days = 7): { items: MealEntryItem[]; logged: number; upToYesterday: boolean } {
  if (day === today) {
    const past = windowOf(meals, uid, addDays(today, -1), days);
    if (past.logged) return { ...past, upToYesterday: true };
  }
  return { ...windowOf(meals, uid, day, days), upToYesterday: false };
}

/** 기준보다 적게 기록된 성분 — 값이 충분히 있는 것만, 낮은 순. 80% 이상이면 부르지 않는다 */
export function lowRows(rows: NutRow[], limit = 3): NutRow[] {
  return rows
    .filter((r) => r.ok && r.pct != null && r.ref && !isCap(r.ref.kind) && r.pct < 80)
    .sort((a, b) => a.pct! - b.pct!)
    .slice(0, limit);
}

export interface Rich { n: string; label: string; v: number; pct: number }
/** 이 성분이 많은 음식 — 가이드의 집밥 재료 한 번 담는 양 기준, 하루 기준의 10% 이상만 많은 순 */
export function richFoods(k: NutKey, foods: { n: string; label: string; x?: Partial<Record<NutKey, number>> }[], ref: NutRef, limit = 4): Rich[] {
  return foods
    .map((f) => ({ n: f.n, label: f.label, v: f.x?.[k] ?? 0, pct: Math.round(((f.x?.[k] ?? 0) / ref.v) * 100) }))
    .filter((f) => f.pct >= 10)
    .sort((a, b) => b.v - a.v)
    .slice(0, limit);
}

/** 모르는 열쇠를 막는 확인용 — 목록의 열쇠가 모두 아는 성분인가 */
export const knownKeys = (ks: readonly string[]): ks is NutKey[] => ks.every((k) => (NUT_KEYS as readonly string[]).includes(k));
