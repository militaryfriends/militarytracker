/**
 * 먹은 양의 단위 바꾸기(12/25) — 치킨을 조각 · 마리 · g 로, 밥을 공기 · g 로 적는다.
 *
 * 대표: "(치킨은 반 마리로) 그리고 양에 따라서 조절 가능하도록 해줘야 해."
 * 서버가 그 음식을 셀 수 있는 단위마다의 무게(us)를 같이 준다. 여기서는 그 비율로 단위만 바꾼다 — 먹은 열량은 그대로다.
 * 기록에도 us 를 남겨, 나중에 고칠 때도 바꿀 수 있다. 옛 서버 · 옛 기록에는 us 가 없다 — 그때는 단위가 고정이다(전과 같다).
 *
 * 순수 함수만 둔다(npm test 로 돈다).
 */
import type { MealEntryItem } from '../types';

export const isMassUnit = (u: string) => u === 'g' || u === 'ml';
/** 단위 하나의 무게로 받는 범위 — 0.1g(카누 1잔 1.6g) ~ 20kg */
const okW = (w: unknown): w is number => typeof w === 'number' && Number.isFinite(w) && w >= 0.1 && w <= 20_000;

/** 서버 · 기록에서 온 단위 표를 다듬는다 — 지금 단위가 들어 있고 둘 이상일 때만 */
export function cleanUnits(us: unknown, u: string): Record<string, number> | undefined {
  if (!us || typeof us !== 'object' || Array.isArray(us)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, w] of Object.entries(us as Record<string, unknown>).slice(0, 8)) if (k && k.length <= 6 && okW(w)) out[k] = w;
  return okW(out[u]) && Object.keys(out).length > 1 ? out : undefined;
}
/** 항목에 싣는 꼴 — 없으면 빈 객체(펼쳐 넣는다) */
export function unitFields(i: { us?: unknown; u?: unknown }): { us?: Record<string, number> } {
  const us = typeof i.u === 'string' ? cleanUnits(i.us, i.u) : undefined;
  return us ? { us } : {};
}

/** 고를 수 있는 단위들 — 지금 단위를 넣고, 무게가 같은 말(1팩 · 1덩이 · 1개)은 하나만. 바꿀 것이 없으면 빈 목록. 무게(g)는 맨 뒤 */
export function unitChoices(i: Pick<MealEntryItem, 'u' | 'us'>): string[] {
  const us = cleanUnits(i.us, i.u);
  if (!us) return [];
  const seen = new Set<number>([us[i.u]]);
  const keep = Object.keys(us).filter((k) => {
    if (k === i.u) return true;
    if (isMassUnit(k)) return true;
    if (seen.has(us[k])) return false;
    seen.add(us[k]);
    return true;
  });
  const out = [...keep.filter((k) => !isMassUnit(k)), ...keep.filter(isMassUnit)];
  return out.length > 1 ? out : [];
}

const r = (v: number, d: number) => Number(v.toFixed(d));

/** 단위를 바꾼다 — 양과 단위 1 의 값만 새 단위로, 먹은 열량 · 단백질은 그대로. 바꿀 수 없으면 그대로 돌려준다 */
export function switchUnit(i: MealEntryItem, u: string): MealEntryItem {
  const us = cleanUnits(i.us, i.u);
  if (!us || u === i.u || !okW(us[u])) return i;
  const k = us[u] / us[i.u];
  const raw = i.q / k;
  // 무게는 1g 단위. 세는 단위는 셋째 자리까지 들고 있다(440g → 4.889조각 → 440g 로 되돌아온다) — 화면에는 한 자리로 보인다
  const q = isMassUnit(u) ? Math.max(1, Math.round(raw)) : Math.max(0.01, r(raw, 3));
  const x = i.x && Object.fromEntries(Object.entries(i.x).flatMap(([n, v]) => (typeof v === 'number' ? [[n, Number((v * k).toPrecision(5))]] : [])));
  return { ...i, u, q, k1: r(i.k1 * k, 5), p1: r(i.p1 * k, 5), ...(x ? { x } : {}) };
}

/** 서버가 준 항목을 화면에 보일 단위로(ud) — '치킨 440g' → '치킨 0.5마리' */
export function showUnit(i: MealEntryItem & { ud?: unknown }): MealEntryItem {
  const { ud, ...item } = i;
  return typeof ud === 'string' ? switchUnit(item, ud) : item;
}

/** 양 글자 — 1보다 작으면 두 자리, 그 밖에는 한 자리까지(0.5 · 4.9 · 440) */
export const fmtQty = (q: number): string => (Number.isInteger(q) ? String(q) : String(r(q, q < 1 ? 2 : 1)));

/** ± 한 걸음 뒤의 양 — 세는 단위는 0.5 눈금에 맞춘다(4.9조각 + → 5조각). 무게는 지금 양의 10%(5g 단위) */
export function stepped(i: Pick<MealEntryItem, 'q' | 'u'>, d: 1 | -1): number {
  if (isMassUnit(i.u)) {
    const step = Math.max(5, Math.round((i.q * 0.1) / 5) * 5);
    return Math.max(Math.min(i.q, 5), Math.round((i.q + d * step) * 10) / 10);
  }
  const at = i.q / 0.5;
  const next = d > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1;
  return Math.max(Math.min(i.q, 0.5), next * 0.5);
}
