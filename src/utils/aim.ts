/**
 * 루틴에 정해 둔 무게 · 횟수(2027-01-03 대표 "운동할 때 미리 세트수 + 중량 + 횟수도 넣어져 있으면 더 편할 것 같다").
 *
 * 운동 화면의 빈 칸에는 이 차례로 채운다. 가장 최근에 정한 것이 이긴다.
 *  1. 루틴에 정해 둔 무게 · 횟수(PlanDay.aim) — 정한 날 뒤에 이 종목을 한 기록이 없을 때
 *  2. 지난번에 한 그대로. 모든 세트에서 목표 횟수를 다 채웠으면 무게를 한 단계 올려 둔다(utils/progression.ts)
 *  3. 처음 하는 종목은 계획의 낮은 쪽 횟수만. 무게는 지어내지 않는다 — 1세트에 적은 무게가 남은 세트로 이어진다(setPad.setHint)
 * 순수 함수만 둔다.
 */
import type { SetAim, SetDetail } from '../types';
import type { Suggestion } from './progression';

const MAX_W = 999;
const MAX_R = 999;

/** 칸에 넣을 수 있는 값만 남긴다. 둘 다 없으면 null */
export function cleanAim(v: { w?: unknown; r?: unknown } | null | undefined): { w?: number; r?: number } | null {
  const w = Number(v?.w), r = Number(v?.r);
  const out = {
    ...(Number.isFinite(w) && w > 0 && w <= MAX_W ? { w: Math.round(w * 100) / 100 } : {}),
    ...(Number.isFinite(r) && r >= 1 && r <= MAX_R ? { r: Math.round(r) } : {}),
  };
  return Object.keys(out).length ? out : null;
}
export const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
/** 저장본에서 읽은 것 — 모양이 다르면 버린다 */
export function normAims(raw: unknown, ids: readonly string[]): Record<string, SetAim> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, SetAim> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const one = ids.includes(id) ? cleanAim(v as { w?: unknown; r?: unknown }) : null;
    const at = (v as { at?: unknown } | null)?.at;
    if (one) out[id] = { ...one, at: isDay(at) ? at : '2027-01-03' };
  }
  return Object.keys(out).length ? out : undefined;
}

export type FillFrom = 'aim' | 'up' | 'last' | 'none';
export interface Fill {
  /** 칸마다 깔아 둘 값(0 = 비움). setPad.setHint 의 refs 로 쓴다 */
  refs: SetDetail[] | null;
  from: FillFrom;
}

/**
 * 오늘 이 종목의 칸에 미리 채울 값.
 * last = 지난번 세트(가볍게 하기로 한 날이면 낮춘 것) · lastDate = 그날 · up = 무게를 올릴 때가 됐다는 판단(없으면 null) · n = 오늘 할 세트 수
 */
export function fillOf(o: { aim?: SetAim | null; last?: readonly SetDetail[] | null; lastDate?: string | null; up?: Suggestion | null; n: number }): Fill {
  // 오늘 세트가 지난번보다 많으면 남는 칸에는 지난번 마지막 세트를 이어서 깐다
  const had = o.last?.length ? [...o.last] : null;
  const last = had ? [...had, ...Array.from({ length: Math.max(0, o.n - had.length) }, () => ({ ...had[had.length - 1] }))] : null;
  const a = o.aim;
  // 정한 날과 같은 날에 한 기록은 정하기 전의 것일 수 있다 — 그날까지는 정한 것이 먼저다
  if (a && (a.w || a.r) && !(o.lastDate && o.lastDate > a.at)) {
    const top = last ? last.reduce((x, y) => (y.w > x.w ? y : x)) : null;
    const one = { w: a.w ?? top?.w ?? 0, r: a.r ?? 0 };
    return { refs: Array.from({ length: Math.max(1, o.n) }, (_, i) => ({ w: one.w, r: one.r || (a.w && top && a.w > top.w ? 0 : last?.[i]?.r ?? 0) })), from: 'aim' };
  }
  if (!last) return { refs: null, from: 'none' };
  if (o.up) {
    const { from, to } = o.up;
    // 무게를 올린 날은 횟수가 줄어드는 것이 보통이다 — 지난번 횟수를 깔지 않고 계획의 낮은 쪽부터(planR)
    return { refs: last.map((x) => (Math.abs(x.w - from) < 1e-6 ? { w: to, r: 0 } : x)), from: 'up' };
  }
  return { refs: last, from: 'last' };
}
