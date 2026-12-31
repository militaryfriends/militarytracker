/** 하던 유산소를 폰에 적어 둔 것(mt-cardio:<계정>). 앱이 꺼져도 걸은 시간이 남는다 */
export interface CardioHeld { acc: number; runFrom: number | null }
/** 이만큼 지난 것은 잊는다. 어제 켜 둔 것을 오늘 이어서 하라고 묻지 않는다 */
const KEEP_MS = 6 * 3_600_000;

export function readHeld(raw: string | null | undefined, id: string, now: number): CardioHeld | null {
  try {
    const d = JSON.parse(raw ?? '') as { id?: unknown; acc?: unknown; runFrom?: unknown; at?: unknown };
    const acc = Number(d.acc);
    const from = d.runFrom == null ? null : Number(d.runFrom);
    if (d.id !== id || !(acc >= 0) || !(now - Number(d.at) < KEEP_MS) || (from != null && !(from <= now))) return null;
    // 1분도 안 한 것은 기록되지 않으니 묻지 않는다
    return acc + (from != null ? now - from : 0) >= 60_000 ? { acc, runFrom: from } : null;
  } catch { return null; }
}
