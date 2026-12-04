/**
 * 합성 '사진' — 3D 몸(옷 포함)을 색 · 음영을 넣어 그린 그림. 분리 모델까지 포함한 끝에서 끝 시험에 쓴다
 * (scripts/body-fit-eval/seg-loop.cjs). 진짜 사람 사진이 아니다: 피부 · 머리카락 · 옷 주름 · 조명 · 배경이 훨씬 쉽다.
 */
import { PART, type FitMesh } from '../../src/utils/photoFit/mesh';

/** 옆 사진 자세 — 두 팔을 앞으로 */
export function armsForward(mesh: FitMesh, pos: Float32Array, deg: number): Float32Array {
  const out = new Float32Array(pos);
  const H = mesh.yTop - mesh.yFloor;
  for (const [vPit, part] of [[mesh.vPitL, PART.armL], [mesh.vPitR, PART.armR]] as const) {
    const py = pos[vPit * 3 + 1] + 0.035 * H, pz = pos[vPit * 3 + 2];
    const a = (-deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < mesh.n; i++) {
      if (mesh.part[i] !== part) continue;
      const dy = pos[i * 3 + 1] - py, dz = pos[i * 3 + 2] - pz;
      out[i * 3 + 1] = py + dy * c - dz * s;
      out[i * 3 + 2] = pz + dy * s + dz * c;
    }
  }
  return out;
}

export interface Shot {
  /** 몸이 돌아간 각도(라디안, 옆 사진은 π/2 근처) · 거리(키 배수) · 카메라 높이(키 대비) */
  yaw: number; dist: number; camH: number;
  /** 그림 크기 · 그림 속 사람 키(px) · 사람 가운데 자리(그림 대비 0~1) */
  w: number; h: number; person: number; cx?: number; cy?: number;
  wall?: [number, number, number]; skin?: [number, number, number]; cloth?: [number, number, number];
}

/** RGBA(w×h) */
export function renderPhoto(mesh: FitMesh, pos: Float32Array, o: Shot): Uint8ClampedArray {
  const { w: W, h: Hh, person } = o;
  const wall = o.wall ?? [215, 218, 222], skin = o.skin ?? [224, 172, 140], cloth = o.cloth ?? [40, 44, 60];
  const H = mesh.yTop - mesh.yFloor;
  const ca = Math.cos(o.yaw), sa = Math.sin(o.yaw);
  const D = o.dist * H, yc = mesh.yFloor + o.camH * H;
  const n = mesh.n;
  const u = new Float64Array(n), v = new Float64Array(n), d = new Float64Array(n);
  let v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    d[i] = D - (-x * sa + z * ca);
    u[i] = (x * ca + z * sa) / d[i]; v[i] = (y - yc) / d[i];
    v0 = Math.min(v0, v[i]); v1 = Math.max(v1, v[i]);
  }
  const sc = person / (v1 - v0);
  const ox = W * (o.cx ?? 0.5), feet = Hh * (o.cy ?? 0.5) + person / 2;
  const img = new Uint8ClampedArray(W * Hh * 4);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const g = y > feet + person * 0.012 ? 0.72 : 1 - 0.1 * (y / Hh);
    const noise = ((x * 7 + y * 13) % 5) - 2;
    const i = (y * W + x) * 4;
    img[i] = wall[0] * g + noise; img[i + 1] = wall[1] * g + noise; img[i + 2] = wall[2] * g + noise; img[i + 3] = 255;
  }
  const zb = new Float32Array(W * Hh).fill(Infinity);
  const X = (i: number) => ox + u[i] * sc, Y = (i: number) => feet - (v[i] - v0) * sc;
  const L = [0.35, 0.5, 0.8], ln = Math.hypot(L[0], L[1], L[2]);
  const rx = (i: number) => pos[i * 3] * ca + pos[i * 3 + 2] * sa, rz = (i: number) => -pos[i * 3] * sa + pos[i * 3 + 2] * ca;
  for (let t = 0; t < mesh.tris.length; t += 3) {
    const a = mesh.tris[t], b = mesh.tris[t + 1], c = mesh.tris[t + 2];
    const ax = X(a), ay = Y(a), bx = X(b), by = Y(b), cx = X(c), cy = Y(c);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const e1x = rx(b) - rx(a), e1y = pos[b * 3 + 1] - pos[a * 3 + 1], e1z = rz(b) - rz(a);
    const e2x = rx(c) - rx(a), e2y = pos[c * 3 + 1] - pos[a * 3 + 1], e2z = rz(c) - rz(a);
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const lit = 0.45 + 0.55 * Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ln);
    const col = mesh.cloth[a] && mesh.cloth[b] && mesh.cloth[c] ? cloth : skin;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(Hh - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
      const w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * d[a] + w1 * d[b] + w2 * d[c];
      if (z >= zb[y * W + x]) continue;
      zb[y * W + x] = z;
      const i = (y * W + x) * 4;
      img[i] = col[0] * lit; img[i + 1] = col[1] * lit; img[i + 2] = col[2] * lit;
    }
  }
  return img;
}
