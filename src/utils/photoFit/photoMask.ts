/**
 * 분리 모델이 준 '사람일 확률' 그림을 윤곽 재기에 쓸 마스크로 다듬는다.
 *  · 가장 큰 덩어리만 남긴다(뒤에 걸린 옷 · 다른 사람 · 얼룩 제거)
 *  · 몸 안의 아주 작은 구멍만 메운다. 팔과 몸통 사이 · 다리 사이의 큰 틈은 윤곽 정보라 그대로 둔다.
 * 경계의 부드러운 값(0~1)은 살린다 — 폭을 0.5 를 지나는 자리로 소수까지 읽기 때문이다(features.ts runsOf).
 */
import type { Mask } from './features';

/** 이보다 작은 구멍(그림 넓이 대비)만 메운다 */
const HOLE_MAX = 0.0015;

export function cleanMask(conf: Float32Array | number[], w: number, h: number): Mask {
  const n = w * h;
  const on = new Uint8Array(n);
  for (let i = 0; i < n; i++) on[i] = conf[i] >= 0.5 ? 1 : 0;
  // 덩어리 번호 붙이기(4방향) — 값 v 인 칸들을
  const label = new Int32Array(n);
  const stack = new Int32Array(n);
  const flood = (start: number, v: number, id: number): { size: number; border: boolean } => {
    let top = 0, size = 0, border = false;
    stack[top++] = start; label[start] = id;
    while (top) {
      const i = stack[--top];
      size++;
      const x = i % w, y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      if (x > 0 && !label[i - 1] && on[i - 1] === v) { label[i - 1] = id; stack[top++] = i - 1; }
      if (x < w - 1 && !label[i + 1] && on[i + 1] === v) { label[i + 1] = id; stack[top++] = i + 1; }
      if (y > 0 && !label[i - w] && on[i - w] === v) { label[i - w] = id; stack[top++] = i - w; }
      if (y < h - 1 && !label[i + w] && on[i + w] === v) { label[i + w] = id; stack[top++] = i + w; }
    }
    return { size, border };
  };
  let id = 0, best = 0, bestSize = 0;
  const holes: number[] = [];
  for (let i = 0; i < n; i++) {
    if (label[i]) continue;
    id++;
    const r = flood(i, on[i], id);
    if (on[i]) { if (r.size > bestSize) { bestSize = r.size; best = id; } }
    else if (!r.border && r.size <= HOLE_MAX * n) holes.push(id);
  }
  const fill = new Set(holes);
  const a = new Float32Array(n);
  if (!best) return { w, h, a };
  for (let i = 0; i < n; i++) {
    if (label[i] === best) a[i] = Math.min(1, Math.max(0, conf[i]));
    else if (fill.has(label[i])) a[i] = 1;
  }
  // 덩어리 바로 옆 칸의 부드러운 값은 남긴다(경계를 소수로 읽는 데 쓴다) — 다른 덩어리에 속한 칸은 빼고
  for (let i = 0; i < n; i++) {
    if (a[i] > 0 || on[i]) continue;
    const x = i % w, y = (i - x) / w;
    const near = (x > 0 && label[i - 1] === best) || (x < w - 1 && label[i + 1] === best) || (y > 0 && label[i - w] === best) || (y < h - 1 && label[i + w] === best);
    if (near) a[i] = Math.min(0.499, Math.max(0, conf[i]));
  }
  return { w, h, a };
}

/** 사람이 그림 가장자리에 닿았는지 — 머리나 발이 잘린 사진을 거른다 */
export function touchesEdge(m: Mask): { top: boolean; bottom: boolean } {
  let top = false, bottom = false;
  for (let x = 0; x < m.w; x++) {
    if (m.a[x] >= 0.5 || m.a[m.w + x] >= 0.5) top = true;
    if (m.a[(m.h - 1) * m.w + x] >= 0.5 || m.a[(m.h - 2) * m.w + x] >= 0.5) bottom = true;
  }
  return { top, bottom };
}

/** 사람이 차지한 네모(칸 단위) — 없으면 null */
export function maskBounds(m: Mask): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 0.5) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
