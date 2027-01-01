/** 하던 유산소를 폰에 적어 둔 것(mt-cardio:<계정>). 앱이 꺼져도 걸은 시간이 남는다 */
import { cardioById, cardioMinutes, withText, type CardioStep } from '../data/cardio';
import { normSteps } from './cardioFit';

export interface CardioHeld { acc: number; runFrom: number | null; /** 시작할 때의 값(분 · 경사 · 속도). 다시 열었을 때 지난 기록으로 다시 셈한 값이 섞이지 않게 */ steps?: CardioStep[] }
export const heldKey = (uid: string | null | undefined): string => `mt-cardio:${uid ?? 'guest'}`;
/** 이만큼 지난 것은 잊는다. 어제 켜 둔 것을 오늘 이어서 하라고 묻지 않는다 */
const KEEP_MS = 6 * 3_600_000;

export function readHeld(raw: string | null | undefined, id: string, now: number): CardioHeld | null {
  try {
    const d = JSON.parse(raw ?? '') as { id?: unknown; acc?: unknown; runFrom?: unknown; at?: unknown; steps?: unknown };
    const acc = Number(d.acc);
    const from = d.runFrom == null ? null : Number(d.runFrom);
    if (d.id !== id || !(acc >= 0) || !(now - Number(d.at) < KEEP_MS) || (from != null && !(from <= now))) return null;
    // 1분도 안 한 것은 기록되지 않으니 묻지 않는다
    if (acc + (from != null ? now - from : 0) < 60_000) return null;
    const c = cardioById(id);
    const steps = c ? normSteps(d.steps) : undefined;
    return { acc, runFrom: from, ...(c && steps ? { steps: withText(c.machine, steps) } : {}) };
  } catch { return null; }
}

/** 오늘 탭에 보일 '하던 유산소' : 무엇을 몇 분 했나. 없으면 null */
export function heldNow(raw: string | null | undefined, now: number): { id: string; min: number; full: boolean } | null {
  let id: unknown;
  try { id = (JSON.parse(raw ?? '') as { id?: unknown } | null)?.id; } catch { return null; }
  if (typeof id !== 'string') return null;
  const c = cardioById(id);
  const h = c ? readHeld(raw, id, now) : null;
  if (!c || !h) return null;
  const total = cardioMinutes({ steps: h.steps ?? c.steps });
  const did = Math.floor((h.acc + (h.runFrom != null ? now - h.runFrom : 0)) / 60_000);
  return { id, min: Math.min(did, total), full: did >= total };
}
