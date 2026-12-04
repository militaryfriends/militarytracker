/**
 * 사진 맞추기용 몸 — 모델 정점에 "팔 · 다리 · 몸통" 표시를 붙이고, 기준점(가랑이 · 겨드랑이)을 찾는다.
 *
 * 윤곽 비교는 높이마다 '몸통 폭'(팔 빼고) · '다리 폭' · '옆 두께'로 한다. 모델에는 뼈대가 없어서 팔이 어디인지는
 * 기본 몸(모프 0)의 이어진 모양으로 한 번 찾는다:
 *  · 가랑이 = 한쪽 발끝에서 정점을 따라 올라가며 칠할 때, 반대쪽 다리로 넘어가지 않는 가장 높은 높이
 *  · 겨드랑이 = 손끝에서 칠할 때, 몸 가운데로 넘어가지 않는 가장 높은 높이. 그 아래에서 칠해진 곳이 팔
 *  · 겨드랑이 위는 겨드랑이보다 바깥쪽(어깨 끝)만 팔로 본다
 * 표시는 정점에 붙으므로 모프(살 · 근육 · 체형 축)를 먹여도 그대로 간다.
 */
import { parseGlb, type GlbMesh } from './glb';
import type { Sex } from '../bodyComp';

export const MORPH_KEYS = ['fat_up', 'fat_down', 'mus_up', 'mus_down', 'soft', 'belly', 'lower', 'mus_bias', 'shoulder', 'pelvis', 'fat_xl'] as const;
export type FitMorphKey = typeof MORPH_KEYS[number];

export const PART = { torso: 0, armL: 1, armR: 2, legL: 3, legR: 4 } as const;

export interface FitMesh {
  sex: Sex;
  n: number;
  /** 기본 몸 정점(세계 좌표, x 좌우 · y 위 · z 앞) */
  base: Float32Array;
  morph: Record<FitMorphKey, Float32Array>;
  tris: Uint32Array;
  /** 삼각형의 변(정점 번호 쌍, 중복 없이) — 윤곽 폭을 "변이 그 높이를 지나는 자리"로 정확히 재는 데 쓴다 */
  edges: Uint32Array;
  /** 정점마다 PART 값 */
  part: Uint8Array;
  /** 옷 정점인가(1) */
  cloth: Uint8Array;
  /** 기준 높이(기본 몸) */
  yFloor: number;
  yTop: number;
  yCrotch: number;
  yPit: number;
  /** 기준점 정점 번호 — 모프 뒤의 높이는 이 정점의 y 로 읽는다 */
  vCrotch: number;
  vPitL: number;
  vPitR: number;
  vTop: number;
}

/** 같은 자리의 정점(이음매에서 갈라진 것)을 하나로 묶는다 */
function weld(pos: Float32Array): Uint32Array {
  const n = pos.length / 3;
  const rep = new Uint32Array(n);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 2e4)}_${Math.round(pos[i * 3 + 1] * 2e4)}_${Math.round(pos[i * 3 + 2] * 2e4)}`;
    const j = seen.get(k);
    if (j === undefined) { seen.set(k, i); rep[i] = i; } else rep[i] = j;
  }
  return rep;
}

function adjacency(n: number, idx: Uint32Array, rep: Uint32Array): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3) {
    const a = rep[idx[t]], b = rep[idx[t + 1]], c = rep[idx[t + 2]];
    adj[a].push(b, c); adj[b].push(a, c); adj[c].push(a, b);
  }
  return adj;
}

/** seed 에서 y < yCut 인 정점만 밟고 번진다 */
function flood(adj: number[][], pos: Float32Array, seed: number, yCut: number): Uint8Array {
  const mark = new Uint8Array(adj.length);
  if (pos[seed * 3 + 1] >= yCut) return mark;
  const stack = [seed];
  mark[seed] = 1;
  while (stack.length) {
    const v = stack.pop()!;
    for (const w of adj[v]) {
      if (mark[w] || pos[w * 3 + 1] >= yCut) continue;
      mark[w] = 1;
      stack.push(w);
    }
  }
  return mark;
}

/** 조건(stop)에 걸리지 않는 가장 높은 자르는 높이 — 이분법 */
function highestCut(lo: number, hi: number, bad: (y: number) => boolean): number {
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bad(mid)) hi = mid; else lo = mid;
  }
  return lo;
}

export function buildFitMesh(sex: Sex, glb: ArrayBuffer, opt: { withClothes?: boolean } = {}): FitMesh {
  const meshes = parseGlb(glb);
  const body = meshes.find((m) => m.name === 'body');
  const clothes = meshes.find((m) => m.name === 'clothes');
  if (!body) throw new Error('모델에 body 메시가 없습니다');
  // 옷은 넣지 않는다 — 몸은 옷 아래에도 온전하고(남녀 모두 확인), 모델의 헐렁한 바지는 가랑이 · 허벅지 윤곽을 가린다.
  // 사진은 몸에 붙는 옷을 입고 찍는 것이 전제다. withClothes 는 그림과 똑같은 윤곽이 필요할 때만.
  const all: GlbMesh[] = clothes && opt.withClothes ? [body, clothes] : [body];
  const nb = body.pos.length / 3;
  const n = all.reduce((s, m) => s + m.pos.length / 3, 0);
  const base = new Float32Array(n * 3);
  const cloth = new Uint8Array(n);
  const morph = Object.fromEntries(MORPH_KEYS.map((k) => [k, new Float32Array(n * 3)])) as Record<FitMorphKey, Float32Array>;
  const tris = new Uint32Array(all.reduce((s, m) => s + m.idx.length, 0));
  let vo = 0, to = 0;
  for (const m of all) {
    base.set(m.pos, vo * 3);
    for (const k of MORPH_KEYS) if (m.morph[k]) morph[k].set(m.morph[k], vo * 3);
    for (let i = 0; i < m.idx.length; i++) tris[to + i] = m.idx[i] + vo;
    if (m !== body) cloth.fill(1, vo, vo + m.pos.length / 3);
    vo += m.pos.length / 3;
    to += m.idx.length;
  }

  // ── 몸 메시에서 팔 · 다리 찾기 ──
  const rep = weld(body.pos);
  const adj = adjacency(nb, body.idx, rep);
  const P = body.pos;
  let yFloor = Infinity, yTop = -Infinity, vTop = 0;
  for (let i = 0; i < nb; i++) {
    const y = P[i * 3 + 1];
    if (y < yFloor) yFloor = y;
    if (y > yTop) { yTop = y; vTop = i; }
  }
  const H = yTop - yFloor;
  const pick = (ok: (i: number) => boolean, score: (i: number) => number): number => {
    let best = -1, bs = -Infinity;
    for (let i = 0; i < nb; i++) if (rep[i] === i && ok(i)) { const s = score(i); if (s > bs) { bs = s; best = i; } }
    if (best < 0) throw new Error('기준 정점을 찾지 못했습니다');
    return best;
  };
  // 발끝(가장 낮은 정점) 좌 · 우, 손끝 = 허리 아래에서 가장 바깥
  const toeL = pick((i) => P[i * 3] < -0.02, (i) => -P[i * 3 + 1]);
  const toeR = pick((i) => P[i * 3] > 0.02, (i) => -P[i * 3 + 1]);
  const handL = pick((i) => P[i * 3 + 1] < yFloor + 0.55 * H, (i) => -P[i * 3]);
  const handR = pick((i) => P[i * 3 + 1] < yFloor + 0.55 * H, (i) => P[i * 3]);

  // 가랑이: 왼발에서 번져 오른발에 닿지 않는 가장 높은 높이
  const yCrotch = highestCut(yFloor + 0.2 * H, yFloor + 0.7 * H, (y) => flood(adj, P, toeL, y)[rep[toeR]] === 1 || flood(adj, P, toeL, y)[rep[handL]] === 1);
  // 겨드랑이: 손에서 번져 발에 닿지 않는 가장 높은 높이(좌 · 우 중 낮은 쪽)
  const pitOf = (hand: number, toe: number) => highestCut(yFloor + 0.5 * H, yFloor + 0.95 * H, (y) => flood(adj, P, hand, y)[rep[toe]] === 1);
  const yPit = Math.min(pitOf(handL, toeL), pitOf(handR, toeR));

  const part = new Uint8Array(n);
  const eps = 1e-4;
  const legL = flood(adj, P, toeL, yCrotch - eps), legR = flood(adj, P, toeR, yCrotch - eps);
  const armL = flood(adj, P, handL, yPit - eps), armR = flood(adj, P, handR, yPit - eps);
  // 겨드랑이 x — 팔로 칠해진 곳 중 자르는 높이 바로 아래에서 몸 쪽으로 가장 안쪽
  const pitX = (arm: Uint8Array, side: -1 | 1) => {
    let x = Infinity, v = -1;
    for (let i = 0; i < nb; i++) {
      if (!arm[rep[i]] || P[i * 3 + 1] < yPit - 0.02 * H) continue;
      const ax = side * P[i * 3];
      if (ax < x) { x = ax; v = i; }
    }
    return { x, v };
  };
  const pL = pitX(armL, -1), pR = pitX(armR, 1);
  // 겨드랑이 위: 팔에서 이어지고, 겨드랑이보다 바깥인 곳(어깨 끝)까지 팔
  const up = (arm: Uint8Array, side: -1 | 1, x0: number) => {
    const stack: number[] = [];
    for (let i = 0; i < nb; i++) if (arm[i]) stack.push(i);
    while (stack.length) {
      const v = stack.pop()!;
      for (const w of adj[v]) {
        if (arm[w]) continue;
        if (P[w * 3 + 1] < yPit - eps || side * P[w * 3] <= x0) continue;
        arm[w] = 1;
        stack.push(w);
      }
    }
  };
  up(armL, -1, pL.x); up(armR, 1, pR.x);
  for (let i = 0; i < nb; i++) {
    const r = rep[i];
    part[i] = armL[r] ? PART.armL : armR[r] ? PART.armR : legL[r] ? PART.legL : legR[r] ? PART.legR : PART.torso;
  }
  // 옷: 가랑이 아래는 좌우 다리
  for (let i = nb; i < n; i++) part[i] = base[i * 3 + 1] < yCrotch ? (base[i * 3] < 0 ? PART.legL : PART.legR) : PART.torso;

  // 가랑이 기준 정점 = 몸통 가운데 가장 낮은 정점
  let vCrotch = -1, yc = Infinity;
  for (let i = 0; i < nb; i++) {
    if (part[i] !== PART.torso || Math.abs(P[i * 3]) > 0.02 * H) continue;
    if (P[i * 3 + 1] < yc) { yc = P[i * 3 + 1]; vCrotch = i; }
  }
  const seen = new Set<number>();
  const ed: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + ((e + 1) % 3)];
      const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * n + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      ed.push(lo, hi);
    }
  }
  return { sex, n, base, morph, tris, edges: new Uint32Array(ed), part, cloth, yFloor, yTop, yCrotch, yPit, vCrotch, vPitL: pL.v, vPitR: pR.v, vTop };
}

/** 모프 값을 먹인 정점 — out 을 주면 거기에 쓴다 */
export function posed(mesh: FitMesh, w: Partial<Record<FitMorphKey, number>>, out?: Float32Array): Float32Array {
  const p = out ?? new Float32Array(mesh.n * 3);
  p.set(mesh.base);
  for (const k of MORPH_KEYS) {
    const a = w[k] ?? 0;
    if (!a) continue;
    const d = mesh.morph[k];
    for (let i = 0; i < p.length; i++) p[i] += a * d[i];
  }
  return p;
}
