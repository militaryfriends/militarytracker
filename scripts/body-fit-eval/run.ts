/**
 * 사진 맞추기 풀이의 합성 검증 — 정답을 아는 몸을 그려(마스크) 풀이가 그 몸을 되찾는지 잰다. 실제 사진은 쓰지 않는다.
 *
 *   npx -y esbuild@0.24.0 scripts/body-fit-eval/run.ts --bundle --platform=node --outfile=.cache/body-fit-eval.cjs --log-level=error
 *   node .cache/body-fit-eval.cjs [몸 수=40] [씨앗=1]
 *
 * 조건
 *   깨끗함      카메라 기준 위치 · 팔 35°
 *   촬영 흔들림  몸 돌아감(정면 5° · 옆 6° 표준편차) · 거리 1.2~2.2배 · 카메라 높이 45~72% · 팔 25~50° · 다리 비율 ±3%
 *               + 풀지 않는 축(어깨 · 근육 분포)도 임의 값 — 풀이는 0 으로 가정한다
 *   + 윤곽 0.5cm / 1cm   분리 모델의 경계 흔들림(부드럽게 이어지는 오차)
 *   + 낮은 해상도        몸 키 230px(256px 분리 모델을 사진 전체에 한 번 돌렸을 때)
 *
 * 이 결과가 말하지 않는 것: 시험 몸과 맞추는 몸이 같은 모델이다(가장 유리한 조건). 헐렁한 옷 · 자세 · 머리카락 ·
 * 분리 실패 · 렌즈 왜곡은 흉내 내지 않는다. 실제 사람 정확도는 실측 사진 묶음으로만 알 수 있다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { GRID } from '../../src/utils/bodyComp';
import { buildFitMesh, posed, type FitMesh } from '../../src/utils/photoFit/mesh';
import { photoProfile, PROFILE_N, type PhotoProfile } from '../../src/utils/photoFit/features';
import { fit, morphOf, type FitParams } from '../../src/utils/photoFit/solve';
import { armsOut, renderMask } from '../../src/utils/photoFit/raster';
import { waistCm } from '../../src/utils/photoFit/waist';

const N = Number(process.argv[2] ?? 40);
let seed = Number(process.argv[3] ?? 1) >>> 0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const uni = (a: number, b: number) => a + (b - a) * rnd();
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / Math.sqrt(0.5); };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const root = join(process.cwd(), 'scripts');
const HEIGHT_CM = { male: 175, female: 162 } as const;

/** 살 좌표 → 체지방 %(칸 중심 사이 직선, 5 너머는 +10%p/칸) */
function bfOf(sex: 'male' | 'female', f: number): number {
  const g = GRID[sex].fat;
  if (f >= 5) return g[4] + (f - 5) * 10;
  const i = Math.min(3, Math.floor(f - 1));
  return g[i] + (g[i + 1] - g[i]) * (f - 1 - i);
}

interface Cond { name: string; jitter: boolean; contourCm: number; px: number }
const CONDS: Cond[] = [
  { name: '깨끗함', jitter: false, contourCm: 0, px: 480 },
  { name: '촬영 흔들림', jitter: true, contourCm: 0, px: 480 },
  { name: '흔들림 + 윤곽 0.5cm', jitter: true, contourCm: 0.5, px: 480 },
  { name: '흔들림 + 윤곽 1cm', jitter: true, contourCm: 1, px: 480 },
  { name: '흔들림 + 낮은 해상도(230px)', jitter: true, contourCm: 0, px: 230 },
];

/** 부드럽게 이어지는 오차를 윤곽에 더한다(양쪽 경계가 따로 흔들리므로 폭에는 √2 배) */
function addContourNoise(p: PhotoProfile, cm: number, heightCm: number): void {
  if (!cm) return;
  const sigma = (cm / heightCm) * Math.SQRT2;
  for (const arr of [p.front, p.side]) {
    const knots = Array.from({ length: 26 }, () => gauss() * sigma);
    for (let i = 0; i < PROFILE_N; i++) {
      const x = (i / (PROFILE_N - 1)) * 25, k = Math.min(24, Math.floor(x)), t = x - k;
      arr[i] += knots[k] * (1 - t) + knots[k + 1] * t;
    }
  }
  p.pit += gauss() * (cm / heightCm);
}

/** 다리 비율이 다른 사람 흉내 — 윤곽을 세로로 늘린다(가랑이 아래는 k 배, 위는 남은 만큼) */
function stretchLegs(p: PhotoProfile, crotch: number, k: number): void {
  const c2 = crotch * k;
  const warp = (src: Float64Array) => {
    const out = new Float64Array(PROFILE_N);
    for (let i = 0; i < PROFILE_N; i++) {
      const t = i / (PROFILE_N - 1);
      const s = t < c2 ? t / k : crotch + ((t - c2) * (1 - crotch)) / (1 - c2);
      const x = clamp(s, 0, 1) * (PROFILE_N - 1), j = Math.floor(x), f = x - j;
      out[i] = src[j] * (1 - f) + src[Math.min(PROFILE_N - 1, j + 1)] * f;
    }
    src.set(out);
  };
  warp(p.front); warp(p.side);
  p.pit = p.pit < c2 ? p.pit * k : c2 + ((p.pit - crotch) * (1 - c2)) / (1 - crotch);
  p.crotch0 = p.crotch0 * k;
}

interface Row { dBf: number; dM: number; dWaist: number; dBelly: number; dLower: number; dPelvis: number; signedBf: number; signedWaist: number; rms: number; ms: number }

function run(mesh: FitMesh, cond: Cond): Row[] {
  const rows: Row[] = [];
  const hCm = HEIGHT_CM[mesh.sex];
  const H = mesh.yTop - mesh.yFloor;
  for (let n = 0; n < N; n++) {
    const truth = {
      f: uni(1, 5.6), m: uni(1, 5),
      belly: rnd() < 0.6 ? clamp(gauss() * 0.15, -0.4, 1) : uni(-0.4, 1),
      lower: rnd() < 0.6 ? clamp(gauss() * 0.15, -0.4, 1) : uni(-0.4, 1),
      pelvis: uni(-0.8, 0.8),
    };
    const extra = cond.jitter ? { shoulder: uni(-0.8, 0.8), musBias: uni(-0.8, 0.8) } : {};
    const cam = cond.jitter
      ? { dist: uni(1.2, 2.2), height: uni(0.45, 0.72), yawF: gauss() * (5 * Math.PI / 180), yawS: gauss() * (6 * Math.PI / 180), arms: uni(25, 50), legs: uni(0.97, 1.03) }
      : { dist: 1.6, height: 0.55, yawF: 0, yawS: 0, arms: 35, legs: 1 };
    const pos = posed(mesh, morphOf(mesh, { ...truth }, extra));
    let prof: PhotoProfile;
    try {
      prof = photoProfile(
        renderMask(mesh, armsOut(mesh, pos, cam.arms), 'front', { yaw: cam.yawF, dist: cam.dist, height: cam.height }, cond.px),
        renderMask(mesh, pos, 'side', { yaw: cam.yawS, dist: cam.dist, height: cam.height }, cond.px, { noArms: true }),
      );
    } catch { continue; }
    if (cam.legs !== 1) stretchLegs(prof, (pos[mesh.vCrotch * 3 + 1] - mesh.yFloor) / H, cam.legs);
    addContourNoise(prof, cond.contourCm, hCm);
    const t0 = Date.now();
    const res = fit(mesh, prof);
    const ms = Date.now() - t0;
    const got = res.params as FitParams;
    const wT = waistCm(mesh, pos, hCm), wG = waistCm(mesh, posed(mesh, morphOf(mesh, got)), hCm);
    const bT = bfOf(mesh.sex, truth.f), bG = bfOf(mesh.sex, got.f);
    rows.push({
      dBf: Math.abs(bG - bT), signedBf: bG - bT, dM: Math.abs(got.m - truth.m), dWaist: Math.abs(wG - wT), signedWaist: wG - wT,
      dBelly: Math.abs(got.belly - truth.belly), dLower: Math.abs(got.lower - truth.lower), dPelvis: Math.abs(got.pelvis - truth.pelvis), rms: res.rmsPct, ms,
    });
  }
  return rows;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pctl = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];

for (const [file, sex] of [['avatar_m_native.glb', 'male'], ['avatar_f_native.glb', 'female']] as const) {
  const b = readFileSync(join(root, '..', 'assets', 'avatar', file));
  const mesh = buildFitMesh(sex, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  console.log(`\n== ${sex === 'male' ? '남성' : '여성'} (몸 ${N}개씩) ==`);
  console.log('조건 | 체지방 오차 %p (평균 · 90%) | 허리 오차 cm (평균 · 90%) | 치우침(체지방 · 허리) | 한 칸 이내 | 근육 칸 | 배 · 하체 · 골반 | 풀이 시간');
  for (const c of CONDS) {
    const r = run(mesh, c);
    const cell = (GRID[sex].fat[4] - GRID[sex].fat[0]) / 4;
    console.log([
      c.name,
      `${mean(r.map((x) => x.dBf)).toFixed(1)} · ${pctl(r.map((x) => x.dBf), 0.9).toFixed(1)}`,
      `${mean(r.map((x) => x.dWaist)).toFixed(1)} · ${pctl(r.map((x) => x.dWaist), 0.9).toFixed(1)}`,
      `${mean(r.map((x) => x.signedBf)).toFixed(1)} · ${mean(r.map((x) => x.signedWaist)).toFixed(1)}`,
      `${Math.round((r.filter((x) => x.dBf <= cell && x.dM <= 1).length / r.length) * 100)}%`,
      mean(r.map((x) => x.dM)).toFixed(2),
      `${mean(r.map((x) => x.dBelly)).toFixed(2)} · ${mean(r.map((x) => x.dLower)).toFixed(2)} · ${mean(r.map((x) => x.dPelvis)).toFixed(2)}`,
      `${Math.round(mean(r.map((x) => x.ms)))}ms`,
    ].join(' | ') + (r.length < N ? ` (윤곽 실패 ${N - r.length})` : ''));
  }
}
