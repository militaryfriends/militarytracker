/**
 * 골라 담기에서 담다가 나간 것 — 장바구니처럼 잠깐 남겨 둔다(12/25).
 * 예전엔 뒤로 가기 · 밀어서 닫기 한 번에 담은 것이 말없이 다 사라졌다. "버릴까요?" 창을 하나 더 띄우는 대신
 * 다시 들어오면 그대로 있게 하고, 버리는 건 화면에 이미 있는 [모두 빼기]로 한다.
 * 한 시간이 지났거나 다른 날 · 다른 계정이면 돌려주지 않는다 — 점심에 담다 만 것이 저녁 기록에 섞이지 않게.
 */
export const KEEP_TRAY_MS = 60 * 60 * 1000;

export interface KeptTray<T> { uid: string; date: string; at: number; rows: T[] }

export function keptRows<T>(k: KeptTray<T> | null, uid: string | undefined, date: string, now: number): T[] {
  if (!k || !uid || k.uid !== uid || k.date !== date) return [];
  const gone = now - k.at;
  return gone >= 0 && gone < KEEP_TRAY_MS ? k.rows : [];
}

/** 담은 것이 바뀔 때마다 — 비우면 버리고, 다른 날에 담다 만 것은 그대로 둔다 */
export function keepRows<T>(k: KeptTray<T> | null, uid: string | undefined, date: string, rows: T[], now: number): KeptTray<T> | null {
  if (!uid) return null;
  if (rows.length) return { uid, date, at: now, rows };
  return k && k.uid === uid && k.date !== date ? k : null;
}
