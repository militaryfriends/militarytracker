/**
 * 맞춤 풀이 — 사진 두 장(정면 · 옆)의 윤곽 특징에 3D 몸을 맞춘다.
 *
 * 푸는 값: 몸 = 살(f) · 근육(m) · 배 집중 · 하체 집중 · 골반,  카메라 = 정면/옆에서 몸이 돌아간 각도 · 거리 · 높이.
 * 카메라를 같이 풀지 않으면 옆 사진에서 몸이 조금만 돌아가도 살이 더 찐 쪽으로 치우친다(0단계 합성 검증 결과).
 * 방법: 범위를 지키는 Levenberg–Marquardt(수치 미분) + 큰 오차에 덜 끌려가는 손실(Huber). 시작점 몇 개에서 돌려 가장 잘 맞는 것.
 * 숫자(체지방 · 칼로리)는 여기서 정하지 않는다 — 결과는 3D 그림의 체형 축과 "허리 약 N cm" 제안뿐이다.
 */
import { morphFor, type Shape } from '../../components/body/avatar3d/morph';
import { posed, type FitMesh, type FitMorphKey } from './mesh';
import { makeScratch, modelProfile, N_ROWS, PROFILE_N, rowFrac, sampleProfile, type Camera, type Features, type PhotoProfile, type ProfileScratch } from './features';

export interface FitParams {
  /** 살 좌표 1~6 (5 너머는 고도 체지방) · 근육 좌표 1~5 */
  f: number;
  m: number;
  /** 그려진 몸의 체형 축 값(저장값이 아니라 모프 세기) */
  belly: number;
  lower: number;
  pelvis: number;
  yawFront: number;
  yawSide: number;
  dist: number;
  camHeight: number;
  /** 사진 속 사람의 가랑이 높이(키 대비) — 사람마다 다리 길이 비율이 달라 같이 푼다 */
  crotch: number;
}

export const PARAM_KEYS = ['f', 'm', 'belly', 'lower', 'pelvis', 'yawFront', 'yawSide', 'dist', 'camHeight', 'crotch'] as const;
type Key = typeof PARAM_KEYS[number];
const LO: Record<Key, number> = { f: 1, m: 1, belly: -0.4, lower: -0.4, pelvis: -0.8, yawFront: -0.35, yawSide: -0.35, dist: 1.0, camHeight: 0.3, crotch: 0.4 };
const HI: Record<Key, number> = { f: 6, m: 5, belly: 1, lower: 1, pelvis: 0.8, yawFront: 0.35, yawSide: 0.35, dist: 3.5, camHeight: 0.9, crotch: 0.56 };
/** 수치 미분 간격 */
const STEP: Record<Key, number> = { f: 0.05, m: 0.05, belly: 0.03, lower: 0.03, pelvis: 0.04, yawFront: 0.01, yawSide: 0.01, dist: 0.05, camHeight: 0.02, crotch: 0.004 };

export const DEFAULT_CAM = { dist: 1.6, camHeight: 0.55 } as const;

/** 풀이 값 → 모델 모프 값(앱이 그리는 것과 같은 식 — morph.ts) */
export function morphOf(mesh: FitMesh, p: Pick<FitParams, 'f' | 'm' | 'belly' | 'lower' | 'pelvis'>, extra: Shape = {}): Partial<Record<FitMorphKey, number>> {
  const f = Math.min(5, p.f);
  return morphFor(mesh.sex, { f, m: p.m }, { ...extra, belly: p.belly, lower: p.lower, pelvis: p.pelvis, xl: Math.max(0, p.f - 5) });
}

export interface Evaluator {
  /** 특징(정면 줄 + 옆 줄) */
  features: (p: FitParams) => Features;
}

export function makeEvaluator(mesh: FitMesh, extra: Shape = {}): Evaluator {
  const buf = new Float32Array(mesh.n * 3);
  const sc: ProfileScratch = makeScratch(mesh);
  return {
    features: (p) => {
      posed(mesh, morphOf(mesh, p, extra), buf);
      const front = new Float64Array(N_ROWS), side = new Float64Array(N_ROWS);
      const camF: Camera = { yaw: p.yawFront, dist: p.dist, height: p.camHeight };
      const camS: Camera = { yaw: p.yawSide, dist: p.dist, height: p.camHeight };
      const fracs = modelProfile(mesh, buf, 'front', camF, front, sc);
      modelProfile(mesh, buf, 'side', camS, side, sc, fracs);
      return { front, side, fracs };
    },
  };
}

export interface FitOptions {
  /** 고정할 값(예: 살 · 근육을 엔진 좌표로 묶고 체형 축만 풀기) */
  fixed?: Partial<FitParams>;
  /** 시작점(없으면 기본 몇 개) */
  starts?: Partial<FitParams>[];
  maxIter?: number;
  /** 풀지 않는 체형 축(어깨 · 근육 분포)의 값 — 그림과 같게 두려면 */
  extra?: Shape;
}

export interface FitResult {
  params: FitParams;
  /** 줄별 남은 차이의 크기(키 대비 %, RMS) — 클수록 사진과 모델이 안 맞는다(모델 밖 체형 · 윤곽 실패) */
  rmsPct: number;
  /** 쓰인 줄 수 */
  rows: number;
  iterations: number;
}

/** Huber — 작은 차이는 제곱, 큰 차이는 비례 */
const HUBER = 0.012;
const weightOf = (r: number) => (Math.abs(r) <= HUBER ? 1 : Math.sqrt(HUBER / Math.abs(r)));

/**
 * 가랑이 높이의 사전 지식 둘:
 *  · 사람의 다리 비율은 모델에서 크게 벗어나지 않는다 — 모델의 가랑이 높이 쪽으로 약하게 당긴다(1% 어긋남 ≈ 폭 0.15% 차이의 무게)
 *  · 윤곽에서 다리 사이 틈이 닫히는 높이보다 아래일 수는 없다(틈이 보이면 거기는 아직 다리다) — 넘으면 세게 민다
 */
const CROTCH_PRIOR = 0.15;
const CROTCH_FLOOR = 1.5;
/**
 * 옷이 덮은 줄을 덜 믿는 정도 — 다 덮인 줄의 무게는 1 − CLOTH_TRUST_CUT. 살이 보이는 줄이 섞여 있을 때만(cloth = partial).
 * 그러면 엉덩이 · 허벅지 줄이 약해져 하체 · 골반 축이 떠다닐 수 있어, 그때만 '보통'(0) 쪽으로 약하게 당긴다.
 */
const CLOTH_TRUST_CUT = 0.97;
const SHAPE_PRIOR = 0.004;
const N_RES = N_ROWS * 2 + 4;
const clothAt = (p: Float64Array | undefined, t: number) => (p ? p[Math.min(PROFILE_N - 1, Math.max(0, Math.round(t * (PROFILE_N - 1))))] : 0);

/** 모델 − 사진. 사진은 "모델의 줄이 사진에서는 어느 높이인가"(구간별로 늘려 맞춤)에서 읽는다 */
function residuals(ev: Evaluator, p: FitParams, target: PhotoProfile, out: Float64Array, wsum?: Float64Array): void {
  const f = ev.features(p);
  const pf = { crotch: p.crotch, pit: target.pit };
  for (let r = 0; r < N_ROWS; r++) {
    const t = rowFrac(r, pf);
    const a = f.front[r] - sampleProfile(target.front, t);
    const b = f.side[r] - sampleProfile(target.side, t);
    const partial = target.cloth === 'partial';
    const wa = partial ? 1 - CLOTH_TRUST_CUT * clothAt(target.clothF, t) : 1;
    const wb = partial ? 1 - CLOTH_TRUST_CUT * clothAt(target.clothS ?? target.clothF, t) : 1;
    out[r] = Number.isFinite(a) ? a * wa : 0;
    out[N_ROWS + r] = Number.isFinite(b) ? b * wb : 0;
    if (wsum) { wsum[r] = Number.isFinite(a) ? wa : 0; wsum[N_ROWS + r] = Number.isFinite(b) ? wb : 0; }
  }
  out[N_ROWS * 2] = CROTCH_PRIOR * (p.crotch - f.fracs.crotch);
  out[N_ROWS * 2 + 1] = CROTCH_FLOOR * Math.max(0, target.crotch0 - p.crotch);
  const prior = target.cloth === 'partial' ? SHAPE_PRIOR : 0;
  out[N_ROWS * 2 + 2] = prior * p.lower;
  out[N_ROWS * 2 + 3] = prior * p.pelvis;
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-14) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function runOnce(ev: Evaluator, target: PhotoProfile, start: FitParams, free: Key[], maxIter: number): { p: FitParams; cost: number; it: number } {
  const nR = N_RES;
  let p = { ...start };
  const r = new Float64Array(nR), r2 = new Float64Array(nR);
  const cost = (res: Float64Array) => { let s = 0; for (let i = 0; i < nR; i++) { const w = weightOf(res[i]); s += (w * res[i]) ** 2; } return s; };
  residuals(ev, p, target, r);
  let c = cost(r);
  let lambda = 1e-3;
  let it = 0;
  const J: Float64Array[] = free.map(() => new Float64Array(nR));
  for (; it < maxIter; it++) {
    // 수치 미분(범위 끝에서는 안쪽으로)
    free.forEach((k, j) => {
      const h = p[k] + STEP[k] > HI[k] ? -STEP[k] : STEP[k];
      residuals(ev, { ...p, [k]: p[k] + h }, target, r2);
      for (let i = 0; i < nR; i++) J[j][i] = (r2[i] - r[i]) / h;
    });
    const w = Array.from(r, weightOf);
    const n = free.length;
    const JTJ = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const JTr = new Array<number>(n).fill(0);
    for (let a = 0; a < n; a++) {
      for (let i = 0; i < nR; i++) JTr[a] += J[a][i] * w[i] * w[i] * r[i];
      for (let b2 = a; b2 < n; b2++) {
        let s = 0;
        for (let i = 0; i < nR; i++) s += J[a][i] * w[i] * w[i] * J[b2][i];
        JTJ[a][b2] = JTJ[b2][a] = s;
      }
    }
    let improved = false;
    for (let tries = 0; tries < 8; tries++) {
      const A = JTJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
      const d = solveLinear(A, JTr.map((v) => -v));
      if (!d) { lambda *= 10; continue; }
      const q = { ...p };
      free.forEach((k, j) => { q[k] = Math.min(HI[k], Math.max(LO[k], p[k] + d[j])); });
      residuals(ev, q, target, r2);
      const c2 = cost(r2);
      if (c2 < c) {
        const gain = (c - c2) / c;
        p = q; r.set(r2); c = c2; lambda = Math.max(1e-6, lambda / 3); improved = true;
        if (gain < 1e-5) it = maxIter;
        break;
      }
      lambda *= 6;
    }
    if (!improved) break;
  }
  return { p, cost: c, it };
}

export function fit(mesh: FitMesh, target: PhotoProfile, opt: FitOptions = {}): FitResult {
  const ev = makeEvaluator(mesh, opt.extra);
  const fixed = opt.fixed ?? {};
  const free = PARAM_KEYS.filter((k) => fixed[k] === undefined);
  const H = mesh.yTop - mesh.yFloor;
  const base: FitParams = {
    f: 3, m: 3, belly: 0, lower: 0, pelvis: 0, yawFront: 0, yawSide: 0, dist: DEFAULT_CAM.dist, camHeight: DEFAULT_CAM.camHeight,
    crotch: Math.min(HI.crotch, Math.max(LO.crotch, (mesh.yCrotch - mesh.yFloor) / H)), ...fixed,
  };
  const starts = opt.starts ?? [{}, { f: 1.8, m: 3.8 }, { f: 4.3, m: 2 }];
  let best: { p: FitParams; cost: number; it: number } | null = null;
  let total = 0;
  for (const s of starts) {
    const res = runOnce(ev, target, { ...base, ...s, ...fixed }, free, opt.maxIter ?? 40);
    total += res.it;
    if (!best || res.cost < best.cost) best = res;
  }
  const r = new Float64Array(N_RES), w = new Float64Array(N_ROWS * 2);
  residuals(ev, best!.p, target, r, w);
  // 덜 믿은 줄은 판정에서도 그만큼만 센다(옷이 덮은 줄이 안 맞는 건 당연하다)
  let ss = 0, ws = 0;
  for (let i = 0; i < N_ROWS * 2; i++) { ss += r[i] ** 2; ws += w[i] ** 2; }
  return { params: best!.p, rmsPct: Math.sqrt(ss / Math.max(1e-9, ws)) * 100, rows: N_ROWS * 2, iterations: total };
}
