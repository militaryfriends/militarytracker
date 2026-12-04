/**
 * 합성 사진 — 모델을 그려 사람 마스크를 만든다(풀이 검증용. 실제 사진 대신 "정답을 아는 몸"으로 시험한다).
 * 정면은 팔을 어깨에서 바깥으로 벌린 자세(팔 정점만 통째로 돌림 — 어깨가 찢어지지만 겨드랑이 아래 윤곽은 사진과 같은 모양이 된다).
 */
import { PART, type FitMesh } from './mesh';
import { maskBox, runsOf, type Camera, type Mask } from './features';

/** 팔을 벌린 정점(정면 사진 흉내) — deg 만큼 바깥으로 */
export function armsOut(mesh: FitMesh, pos: Float32Array, deg: number): Float32Array {
  const out = new Float32Array(pos);
  const H = mesh.yTop - mesh.yFloor;
  const rot = (side: -1 | 1, vPit: number, part: number) => {
    // 어깨 관절쯤 = 겨드랑이에서 조금 위 · 바깥
    const px = pos[vPit * 3] + side * 0.02 * H, py = pos[vPit * 3 + 1] + 0.035 * H;
    const a = (side * deg * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < mesh.n; i++) {
      if (mesh.part[i] !== part) continue;
      const dx = pos[i * 3] - px, dy = pos[i * 3 + 1] - py;
      out[i * 3] = px + dx * c - dy * s;
      out[i * 3 + 1] = py + dx * s + dy * c;
    }
  };
  rot(-1, mesh.vPitL, PART.armL);
  rot(1, mesh.vPitR, PART.armR);
  return out;
}

/** 삼각형을 채워 마스크를 만든다. px = 화면 속 몸의 키(픽셀) 쯤. 2배로 그려 줄여서 경계가 부드럽다 */
export function renderMask(mesh: FitMesh, pos: Float32Array, view: 'front' | 'side', cam: Camera, px = 480, opt: { noArms?: boolean } = {}): Mask {
  const H = mesh.yTop - mesh.yFloor;
  const a = cam.yaw + (view === 'side' ? Math.PI / 2 : 0);
  const ca = Math.cos(a), sa = Math.sin(a);
  const D = cam.dist * H, yc = mesh.yFloor + cam.height * H;
  const u = new Float64Array(mesh.n), v = new Float64Array(mesh.n);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < mesh.n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const w = D - (-x * sa + z * ca);
    u[i] = (x * ca + z * sa) / w; v[i] = (y - yc) / w;
    if (u[i] < u0) u0 = u[i]; if (u[i] > u1) u1 = u[i]; if (v[i] < v0) v0 = v[i]; if (v[i] > v1) v1 = v[i];
  }
  const SS = 2;
  const scale = (px * SS) / (v1 - v0);
  const pad = 6 * SS;
  const W = Math.ceil((u1 - u0) * scale) + pad * 2, Hh = Math.ceil((v1 - v0) * scale) + pad * 2;
  const big = new Uint8Array(W * Hh);
  const X = (i: number) => (u[i] - u0) * scale + pad, Y = (i: number) => (v1 - v[i]) * scale + pad;
  const t = mesh.tris;
  for (let k = 0; k < t.length; k += 3) {
    // 옆 사진: 두 팔을 앞으로 뻗은 자세 = 겨드랑이 아래 줄에는 팔이 없다 — 팔 삼각형을 빼서 흉내 낸다
    if (opt.noArms && [t[k], t[k + 1], t[k + 2]].some((i) => mesh.part[i] === PART.armL || mesh.part[i] === PART.armR)) continue;
    const ax = X(t[k]), ay = Y(t[k]), bx = X(t[k + 1]), by = Y(t[k + 1]), cx = X(t[k + 2]), cy = Y(t[k + 2]);
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(Hh - 1, Math.ceil(Math.max(ay, by, cy)));
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const pxx = x + 0.5, pyy = y + 0.5;
      const w0 = ((bx - ax) * (pyy - ay) - (by - ay) * (pxx - ax)) / area;
      const w1 = ((cx - bx) * (pyy - by) - (cy - by) * (pxx - bx)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) big[y * W + x] = 1;
    }
  }
  const w = Math.floor(W / SS), h = Math.floor(Hh / SS);
  const al = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) s += big[(y * SS + dy) * W + x * SS + dx];
    al[y * w + x] = s / (SS * SS);
  }
  return { w, h, a: al };
}

/**
 * 맞춘 3D 몸의 윤곽을 사진 마스크와 같은 틀(크기 · 머리 끝 · 바닥 · 가운데)에 그린다 — 사진 위에 겹쳐 보여 주기용.
 * 팔은 뺀다(사진 속 팔 각도는 맞추지 않는다). 다리를 벌린 정도도 사진과 다를 수 있다.
 */
/** 옆모습이 어느 쪽을 보는지 — 발끝이 몸 가운데보다 앞에 나온다. +1 = 그림의 오른쪽 */
function facing(m: Mask, box: { top: number; floor: number; cx: number }): 1 | -1 {
  const H = box.floor - box.top;
  let s = 0;
  for (let y = box.floor - 1; y > box.floor - 0.035 * H; y--) {
    const r = runsOf(m, y);
    if (r.length) s += (r[0][0] + r[r.length - 1][1]) / 2 - box.cx;
  }
  return s >= 0 ? 1 : -1;
}

export function modelMaskLike(mesh: FitMesh, pos: Float32Array, view: 'front' | 'side', cam: Camera, like: Mask): Mask {
  const src = renderMask(mesh, pos, view, cam, 360, { noArms: true });
  const a = maskBox(src), b = maskBox(like);
  const k = (a.floor - a.top) / Math.max(1, b.floor - b.top);
  // 옆 사진은 사람이 왼쪽을 볼 수도 오른쪽을 볼 수도 있다 — 사진과 같은 쪽을 보게 뒤집는다
  const flip = view === 'side' && facing(src, a) !== facing(like, b) ? -1 : 1;
  const out = new Float32Array(like.w * like.h);
  for (let y = 0; y < like.h; y++) {
    const sy = Math.round(a.top + (y - b.top) * k);
    if (sy < 0 || sy >= src.h) continue;
    for (let x = 0; x < like.w; x++) {
      const sx = Math.round(a.cx + flip * (x - b.cx) * k);
      if (sx >= 0 && sx < src.w) out[y * like.w + x] = src.a[sy * src.w + sx];
    }
  }
  return { w: like.w, h: like.h, a: out };
}
