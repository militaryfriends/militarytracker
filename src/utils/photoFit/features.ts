/**
 * 윤곽 특징 — 사진(마스크)과 모델(정점)에서 **같은 정의**로 뽑는 숫자 묶음. 풀이는 이 둘의 차이를 줄인다.
 *
 * 세로 기준점 넷: 바닥 · 가랑이 · 겨드랑이 · 머리 끝. 사람마다 다리 길이 비율이 달라서, 높이는 "바닥~가랑이의 몇 %" ·
 * "가랑이~겨드랑이의 몇 %" 로 맞춘다(구간별로 따로 늘려 맞춤). 폭 · 두께는 전부 화면 속 키(머리 끝 − 바닥)로 나눈 비율.
 *
 *   정면  팔을 뺀 덮인 폭(다리 높이에서는 두 다리의 합 — 붙어 있으면 한 덩어리)
 *   옆    그 높이의 앞뒤 두께(팔 빼고 — 옆 사진은 두 팔을 앞으로 뻗고 찍는다. 팔을 내리면 손이 몸 앞뒤로 나와 두께가 틀린다)
 *
 * 겨드랑이는 사진 윤곽에서 찾는다(팔을 벌리면 또렷하다). 가랑이는 윤곽으로는 믿기 어렵다 — 허벅지가 붙어 있으면
 * 틈이 닫히는 높이가 실제 가랑이보다 한참 아래다. 그래서 사진의 가랑이 높이는 **풀이가 같이 푼다**(solve.ts crotch).
 *
 * 겨드랑이 위(어깨 · 가슴 윗부분)는 쓰지 않는다 — 사진에서 팔과 붙어 있어 몸통 폭을 알 수 없다.
 * 그래서 어깨 너비 · 근육 분포 축은 사진으로 풀지 않는다(막대로 직접 맞춘다).
 */
import { PART, type FitMesh } from './mesh';

/** 구간 안에서 줄의 위치(0 = 아래 기준점, 1 = 위 기준점) */
/** 줄은 구간 안에서 같은 간격(변이 지나는 줄을 바로 찾으려고) */
const LEG0 = 0.3, LEG_STEP = 0.09, N_LEG = 8;
const TOR0 = 0.05, TOR_STEP = 0.08, N_TOR = 12;
export const LEG_ROWS: readonly number[] = Array.from({ length: N_LEG }, (_, k) => LEG0 + k * LEG_STEP);
export const TORSO_ROWS: readonly number[] = Array.from({ length: N_TOR }, (_, k) => TOR0 + k * TOR_STEP);
export const N_ROWS = N_LEG + N_TOR;

export interface Camera {
  /** 몸이 돌아간 각도(라디안) — 정면 사진은 0 근처, 옆 사진은 ±90° 에서 벗어난 만큼 */
  yaw: number;
  /** 카메라까지 거리(몸 키의 배수) */
  dist: number;
  /** 카메라 높이(몸 키의 비율, 바닥에서) */
  height: number;
}

export interface Features {
  /** 정면: 줄마다 폭/키 (다리 줄 → 몸통 줄 순서). 못 구한 줄은 NaN */
  front: Float64Array;
  /** 옆: 줄마다 두께/키 */
  side: Float64Array;
  /** 이 몸의 기준점 높이(키 대비) */
  fracs: Fracs;
}

export interface ProfileScratch { u: Float64Array; v: Float64Array; lo: Float64Array; hi: Float64Array }
export const makeScratch = (mesh: FitMesh): ProfileScratch => ({
  u: new Float64Array(mesh.n), v: new Float64Array(mesh.n), lo: new Float64Array(N_ROWS * 2), hi: new Float64Array(N_ROWS * 2),
});

/** 기준점의 높이(화면 속 키 대비, 바닥에서) — 정면에서 구해 옆에도 그대로 쓴다(사진 쪽과 같은 절차) */
export interface Fracs { crotch: number; pit: number }

/** 줄 r 의 높이(키 대비) — 기준점 높이가 주어졌을 때 */
export const rowFrac = (r: number, fr: Fracs): number =>
  (r < LEG_ROWS.length ? LEG_ROWS[r] * fr.crotch : fr.crotch + TORSO_ROWS[r - LEG_ROWS.length] * (fr.pit - fr.crotch));

/**
 * 모델 한 방향의 줄별 폭. view: 'front' 는 몸이 카메라를 보고, 'side' 는 몸 앞이 화면 +x 로 간다.
 * pos = posed() 결과. 원근 투영(가로 광축) — u = 가로/깊이, v = 세로/깊이.
 * 정면은 기준점(가랑이 · 겨드랑이 정점의 높이)을 돌려주고, 옆은 fr 로 받은 값을 쓴다. 팔은 정면 · 옆 모두 뺀다.
 */
export function modelProfile(mesh: FitMesh, pos: Float32Array, view: 'front' | 'side', cam: Camera, out: Float64Array, sc: ProfileScratch, fr?: Fracs): Fracs {
  const { u, v } = sc;
  const H = mesh.yTop - mesh.yFloor;
  const a = cam.yaw + (view === 'side' ? Math.PI / 2 : 0);
  const ca = Math.cos(a), sa = Math.sin(a);
  const D = cam.dist * H, yc = mesh.yFloor + cam.height * H;
  let vTop = -Infinity, vFloor = Infinity;
  for (let i = 0; i < mesh.n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const xr = x * ca + z * sa;
    const zr = -x * sa + z * ca;
    const w = D - zr;
    u[i] = xr / w;
    v[i] = (y - yc) / w;
    if (v[i] > vTop) vTop = v[i];
    if (v[i] < vFloor) vFloor = v[i];
  }
  const hImg = vTop - vFloor;
  const front = view === 'front';
  const fracs: Fracs = !front && fr ? fr : {
    crotch: (v[mesh.vCrotch] - vFloor) / hImg,
    pit: ((v[mesh.vPitL] + v[mesh.vPitR]) / 2 - vFloor) / hImg,
  };
  const vCrotch = vFloor + fracs.crotch * hImg, vPit = vFloor + fracs.pit * hImg;
  const lo = sc.lo, hi = sc.hi;
  lo.fill(Infinity); hi.fill(-Infinity);
  const legBase = vFloor + LEG0 * (vCrotch - vFloor), legStep = LEG_STEP * (vCrotch - vFloor);
  const torBase = vCrotch + TOR0 * (vPit - vCrotch), torStep = TOR_STEP * (vPit - vCrotch);
  const uc = u[mesh.vCrotch];
  const E = mesh.edges, part = mesh.part;
  // 변이 줄(가로선)을 지나는 자리의 가로 좌표로 폭을 잰다 — 정점 묶음으로 재면 비스듬한 다리에서 폭이 부풀려진다
  for (let e = 0; e < E.length; e += 2) {
    const i = E[e], j = E[e + 1];
    const pi = part[i], pj = part[j];
    if (pi === PART.armL || pi === PART.armR || pj === PART.armL || pj === PART.armR) continue;
    const vi = v[i], vj = v[j];
    const vMin = vi < vj ? vi : vj, vMax = vi < vj ? vj : vi;
    if (vMax === vMin) continue;
    for (let seg = 0; seg < 2; seg++) {
      const base = seg ? torBase : legBase, step = seg ? torStep : legStep, nR = seg ? N_TOR : N_LEG;
      if (!(step > 0)) continue;
      let k0 = Math.ceil((vMin - base) / step), k1 = Math.floor((vMax - base) / step);
      if (k0 < 0) k0 = 0;
      if (k1 >= nR) k1 = nR - 1;
      for (let k = k0; k <= k1; k++) {
        const t = (base + k * step - vi) / (vj - vi);
        const x = u[i] + t * (u[j] - u[i]);
        // 정면: 가운데선의 왼쪽 덩어리(0) · 오른쪽 덩어리(1) — 다리 높이에서는 두 다리, 몸통에서는 맞닿아 한 덩어리
        const g = front ? (pi === PART.legL ? 0 : pi === PART.legR ? 1 : x < uc ? 0 : 1) : 0;
        const q = ((seg ? N_LEG : 0) + k) * 2 + g;
        if (x < lo[q]) lo[q] = x;
        if (x > hi[q]) hi[q] = x;
      }
    }
  }
  for (let r = 0; r < N_ROWS; r++) {
    const k = r * 2;
    let w: number;
    if (front) {
      // 팔을 뺀 덮인 폭 — 왼 · 오른 덩어리가 겹치거나 맞닿으면 한 덩어리의 폭, 떨어져 있으면(두 다리) 합
      const a0 = lo[k], a1 = hi[k], b0 = lo[k + 1], b1 = hi[k + 1];
      const okA = a1 >= a0, okB = b1 >= b0;
      if (!okA && !okB) w = NaN;
      else if (!okA) w = b1 - b0;
      else if (!okB) w = a1 - a0;
      else w = a1 >= b0 - 0.004 * hImg ? Math.max(a1, b1) - Math.min(a0, b0) : (a1 - a0) + (b1 - b0);
    } else {
      w = hi[k] >= lo[k] ? hi[k] - lo[k] : NaN;
    }
    out[r] = w / hImg;
  }
  return fracs;
}

// ─── 사진(마스크) 쪽 ──────────────────────────────────────────────────────────

/** 사람 마스크 — 0(배경) ~ 1(사람), 왼쪽 위가 (0,0) */
export interface Mask { w: number; h: number; a: Float32Array }

export interface MaskAnchors {
  /** 머리 끝 · 바닥 줄(픽셀, 소수) */
  top: number;
  floor: number;
  /** 가랑이 · 겨드랑이 줄 — 정면에서만 찾는다 */
  crotch?: number;
  pit?: number;
  /** 몸 가운데 x(픽셀) */
  cx: number;
}

/** 한 줄의 사람 구간들 [시작, 끝) — 경계는 0.5 를 지나는 자리를 소수로 */
export function runsOf(m: Mask, y: number): [number, number][] {
  const row = Math.min(m.h - 1, Math.max(0, Math.round(y))) * m.w;
  const out: [number, number][] = [];
  let start = -1;
  for (let x = 0; x <= m.w; x++) {
    const on = x < m.w && m.a[row + x] >= 0.5;
    if (on && start < 0) {
      const prev = x > 0 ? m.a[row + x - 1] : 0, cur = m.a[row + x];
      start = x - (cur - 0.5) / Math.max(1e-6, cur - prev) + 0.5;
      if (!(start > x - 1)) start = x;
    } else if (!on && start >= 0) {
      const prev = m.a[row + x - 1], cur = x < m.w ? m.a[row + x] : 0;
      const end = x - 1 + (prev - 0.5) / Math.max(1e-6, prev - cur) + 0.5;
      out.push([start, Math.max(start, end)]);
      start = -1;
    }
  }
  return out;
}

const extent = (m: Mask, y: number): [number, number] | null => {
  const r = runsOf(m, y);
  return r.length ? [r[0][0], r[r.length - 1][1]] : null;
};

/** 마스크의 머리 끝 · 바닥 · 가운데 */
export function maskBox(m: Mask): { top: number; floor: number; cx: number } {
  let top = -1, floor = -1;
  for (let y = 0; y < m.h && top < 0; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 0.5) { top = y; break; }
  for (let y = m.h - 1; y >= 0 && floor < 0; y--) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 0.5) { floor = y + 1; break; }
  if (top < 0) throw new Error('사진에서 사람을 찾지 못했어요');
  // 가운데 = 골반 높이쯤(키의 45~60%)의 덮인 범위 가운데
  let s = 0, c = 0;
  for (let t = 0.4; t <= 0.55; t += 0.01) {
    const e = extent(m, top + (floor - top) * t);
    if (e) { s += (e[0] + e[1]) / 2; c++; }
  }
  return { top, floor, cx: c ? s / c : m.w / 2 };
}

/**
 * 정면 마스크에서 가랑이 · 겨드랑이 찾기.
 *  가랑이 = 아래에서 올라가며, 가운데가 처음으로 사람으로 이어지는 줄(두 다리 사이 틈이 닫히는 곳)
 *  겨드랑이 = 허리에서 올라가며, 몸통과 팔 사이 틈이 닫히는 줄(좌 · 우 평균). 팔을 몸에서 뗀 자세여야 한다.
 */
export function frontAnchors(m: Mask): MaskAnchors {
  const { top, floor, cx } = maskBox(m);
  const H = floor - top;
  // 다리 사이 틈이 있는 줄: 가운데는 비고 양쪽에 다리가 하나씩
  const gapAt = (y: number) => {
    const rs = runsOf(m, y);
    return !rs.some(([a, b]) => a <= cx && cx <= b) && rs.some(([, b]) => b < cx) && rs.some(([a]) => a > cx);
  };
  let crotch: number | undefined;
  let gaps = 0, hi = -1;
  for (let y = Math.round(floor - 0.05 * H); y > top + 0.38 * H; y--) {
    if (!gapAt(y)) continue;
    gaps++;
    // 한두 줄짜리 얼룩이 아니라 이어진 틈의 맨 위
    if (gapAt(y + 2) && gapAt(y + 4)) hi = y;
  }
  // 틈이 키의 12% 넘게 이어져야 '벌린 두 다리'로 본다(옆모습 · 붙인 다리는 여기서 걸러진다)
  if (hi >= 0 && gaps >= 0.12 * H) crotch = hi - 0.5;
  let pit: number | undefined;
  if (crotch !== undefined) {
    const side = (dir: -1 | 1): number | undefined => {
      // 가랑이 조금 위에서 시작해 올라가며: 가운데 덩어리 바깥에 팔 덩어리가 따로 있는 동안 계속, 붙으면 거기가 겨드랑이
      let seen = 0;
      for (let y = Math.round(crotch! - 0.08 * H); y > top + 0.1 * H; y--) {
        const rs = runsOf(m, y);
        const mid = rs.find(([a, b]) => a <= cx && cx <= b);
        if (!mid) continue;
        const other = rs.some(([a, b]) => (dir < 0 ? b < mid[0] : a > mid[1]));
        if (other) seen++;
        // 팔이 키의 4% 넘게 따로 보인 뒤에 붙어야 한다
        else if (seen >= 0.04 * H) return y + 0.5;
        else seen = 0;
      }
      return undefined;
    };
    const l = side(-1), r = side(1);
    pit = l !== undefined && r !== undefined ? (l + r) / 2 : l ?? r;
  }
  return { top, floor, cx, crotch, pit };
}

/** 사진 윤곽을 촘촘히 잰 것 — 풀이가 줄 위치를 바꿔 가며 읽는다 */
export interface PhotoProfile {
  /** 정면: 높이 t(0 바닥 ~ 1 머리 끝, PROFILE_N 칸)마다 팔을 뺀 덮인 폭 / 키 */
  front: Float64Array;
  /** 옆: 높이마다 앞뒤 두께 / 키 */
  side: Float64Array;
  /** 겨드랑이 높이(키 대비) — 정면 윤곽에서 */
  pit: number;
  /** 가랑이 높이 짐작(키 대비) — 윤곽에서 틈이 닫히는 곳. 허벅지가 붙은 몸은 실제보다 낮게 나오므로 풀이의 출발점으로만 쓴다 */
  crotch0: number;
  /**
   * 높이마다 잰 폭 · 두께 가운데 옷이 덮은 비율(0~1) — 분리 모델이 옷과 살을 가려 줄 때만.
   * 옷은 몸보다 크다(헐렁한 반바지는 허리를 9cm 크게 읽게 했다). 살이 보이는 줄이 충분하면 옷이 덮은 줄은 덜 믿는다.
   */
  clothF?: Float64Array;
  clothS?: Float64Array;
  /** none = 옷 정보 없음 · 거의 맨몸 / partial = 일부만 덮임(덮인 줄을 덜 믿는다) / full = 거의 다 덮임(가려 믿을 줄이 없다 — 그대로 풀고 알린다) */
  cloth: ClothMode;
}
export type ClothMode = 'none' | 'partial' | 'full';
export const PROFILE_N = 400;

/** 촘촘한 윤곽에서 높이 t 의 값(사이는 직선으로) */
export function sampleProfile(p: Float64Array, t: number): number {
  const x = Math.min(PROFILE_N - 1, Math.max(0, t * (PROFILE_N - 1)));
  const i = Math.floor(x), k = x - i;
  const a = p[i], b = p[Math.min(PROFILE_N - 1, i + 1)];
  if (!Number.isFinite(a)) return b;
  if (!Number.isFinite(b)) return a;
  return a + (b - a) * k;
}

/**
 * 정면 · 옆 마스크 → 촘촘한 윤곽. 정면은 팔을 몸에서 뗀 자세여야 한다(겨드랑이를 못 찾으면 오류).
 * 정면 폭에서 팔 · 손은 뺀다: 덩어리의 가운데가 몸 가운데선에서 골반 폭 안쪽에 있는 것만 더한다.
 */
/** 정면 마스크가 쓸 만한지 — 아니면 다시 찍을 이유를 담아 던진다 */
export function checkFront(front: Mask): MaskAnchors & { crotch: number; pit: number } {
  const an = frontAnchors(front);
  if (an.crotch === undefined) throw new Error('정면 사진에서 다리 사이를 찾지 못했어요. 정면을 보고, 다리를 어깨너비로 벌리고 다시 찍어 주세요.');
  if (an.pit === undefined) throw new Error('정면 사진에서 겨드랑이를 찾지 못했어요. 팔을 몸에서 떼고 다시 찍어 주세요.');
  const H = an.floor - an.top;
  // 사람 몸에서 나올 수 없는 자리면 윤곽이 잘못 따진 것 — 엉뚱한 몸을 내놓느니 다시 찍게 한다
  const cFrac = (an.floor - an.crotch) / H, pFrac = (an.floor - an.pit) / H;
  // 가랑이 아래쪽 한계가 낮은 이유: 허벅지가 붙는 몸은 틈이 실제 가랑이보다 훨씬 아래에서 닫힌다(합성 몸에서 0.31 까지)
  if (cFrac < 0.26 || cFrac > 0.56 || pFrac < 0.64 || pFrac > 0.84 || pFrac - cFrac < 0.18) {
    throw new Error('정면 사진에서 몸의 윤곽을 제대로 읽지 못했어요. 머리부터 발끝까지 나오게, 팔과 다리를 벌리고 다시 찍어 주세요.');
  }
  return { ...an, crotch: an.crotch, pit: an.pit };
}

/** [a, b) 구간에서 옷인 칸 수(소수 경계는 칸으로 어림) */
function clothIn(c: Mask, y: number, a: number, b: number): number {
  const row = Math.min(c.h - 1, Math.max(0, Math.round(y))) * c.w;
  let n = 0;
  for (let x = Math.max(0, Math.round(a)); x < Math.min(c.w, Math.round(b)); x++) if (c.a[row + x] >= 0.5) n++;
  return n;
}

export function photoProfile(front: Mask, side: Mask, cloth: { front?: Mask | null; side?: Mask | null } = {}): PhotoProfile {
  const an = checkFront(front);
  const H = an.floor - an.top;
  const hipRun = runsOf(front, an.crotch - 0.03 * H).find(([a, b]) => a <= an.cx && an.cx <= b);
  const half = hipRun ? Math.max(an.cx - hipRun[0], hipRun[1] - an.cx) * 1.12 : H * 0.2;
  const f = new Float64Array(PROFILE_N).fill(NaN), s = new Float64Array(PROFILE_N).fill(NaN);
  const cf = cloth.front && cloth.front.w === front.w && cloth.front.h === front.h ? cloth.front : null;
  const cs = cloth.side && cloth.side.w === side.w && cloth.side.h === side.h ? cloth.side : null;
  const clothF = new Float64Array(PROFILE_N), clothS = new Float64Array(PROFILE_N);
  for (let i = 0; i < PROFILE_N; i++) {
    const t = i / (PROFILE_N - 1), y = an.floor - 0.5 - t * (H - 1);
    let w = 0, c = 0;
    for (const [a, b] of runsOf(front, y)) if (Math.abs((a + b) / 2 - an.cx) <= half) { w += b - a; if (cf) c += clothIn(cf, y, a, b); }
    if (w > 0) { f[i] = w / H; clothF[i] = Math.min(1, c / w); }
  }
  const sb = maskBox(side);
  const Hs = sb.floor - sb.top;
  for (let i = 0; i < PROFILE_N; i++) {
    const y = sb.floor - 0.5 - (i / (PROFILE_N - 1)) * (Hs - 1);
    const e = extent(side, y);
    if (e) { s[i] = (e[1] - e[0]) / Hs; if (cs) clothS[i] = Math.min(1, clothIn(cs, y, e[0], e[1]) / Math.max(1, e[1] - e[0])); }
  }
  // 옷 가장자리(허리 밴드 · 밑단)는 바로 옆 줄까지 부풀린다 — 옷이 덮은 범위를 위아래로 키의 1.5% 넓혀 본다
  const spread = (c: Float64Array) => {
    const k = Math.round(0.015 * PROFILE_N), o = new Float64Array(PROFILE_N);
    for (let i = 0; i < PROFILE_N; i++) { let m = 0; for (let j = Math.max(0, i - k); j <= Math.min(PROFILE_N - 1, i + k); j++) if (c[j] > m) m = c[j]; o[i] = m; }
    c.set(o);
  };
  if (cf) spread(clothF);
  if (cs) spread(clothS);
  const pit = (an.floor - an.pit) / H;
  // 재는 구간(무릎 위쯤 ~ 겨드랑이)에서 옷이 덮은 줄의 비율로 방식을 정한다
  let rows = 0, covered = 0;
  if (cf) for (let i = Math.round(0.15 * PROFILE_N); i < pit * PROFILE_N; i++) { rows++; if (clothF[i] > 0.5) covered++; }
  const share = rows ? covered / rows : 0;
  const mode: ClothMode = share < 0.08 ? 'none' : share > 0.8 ? 'full' : 'partial';
  return { front: f, side: s, pit, crotch0: (an.floor - an.crotch) / H, cloth: mode, ...(cf ? { clothF, ...(cs ? { clothS } : {}) } : {}) };
}
