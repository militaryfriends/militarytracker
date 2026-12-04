/**
 * 맞춘 몸의 허리 둘레 — 허리 높이에서 몸통을 가로로 잘라, 단면을 감싸는 볼록 껍질의 둘레를 잰다(줄자를 두른 것과 같다).
 * 높이는 scripts/avatar-measure.py 와 같게: 남 키의 59% · 여 62%. 팔은 뺀다.
 */
import { PART, type FitMesh } from './mesh';

export const WAIST_AT = { male: 0.59, female: 0.62 } as const;

function hullPerimeter(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let s = 0;
  for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return s;
}

/** 높이 y 에서 팔을 뺀 단면 둘레(모델 단위) */
export function girthAt(mesh: FitMesh, pos: Float32Array, y: number): number {
  const pts: [number, number][] = [];
  const t = mesh.tris;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i + 1], c = t[i + 2];
    const pa = mesh.part[a];
    if (pa === PART.armL || pa === PART.armR) continue;
    const ya = pos[a * 3 + 1] - y, yb = pos[b * 3 + 1] - y, yc = pos[c * 3 + 1] - y;
    if ((ya > 0 && yb > 0 && yc > 0) || (ya < 0 && yb < 0 && yc < 0)) continue;
    const edge = (p: number, q: number, yp: number, yq: number) => {
      if ((yp > 0) === (yq > 0)) return;
      const k = yp / (yp - yq);
      pts.push([pos[p * 3] + k * (pos[q * 3] - pos[p * 3]), pos[p * 3 + 2] + k * (pos[q * 3 + 2] - pos[p * 3 + 2])]);
    };
    edge(a, b, ya, yb); edge(b, c, yb, yc); edge(c, a, yc, ya);
  }
  return hullPerimeter(pts);
}

/** 허리 둘레(cm) — 키(cm)로 환산 */
export function waistCm(mesh: FitMesh, pos: Float32Array, heightCm: number): number {
  const H = mesh.yTop - mesh.yFloor;
  return (girthAt(mesh, pos, mesh.yFloor + WAIST_AT[mesh.sex] * H) / H) * heightCm;
}
