/**
 * 굽기 · 빠른 정점 풀기 검증(기기 없이) — `npm run check:bake`
 *  1) toFloat32 가 three 의 getX(denormalize)와 비트까지 같은가 — 앱 모델(avatar_{m|f}_native.glb)의 모든 정점 속성
 *  2) 굽기(stage.Baked)가 `기본 + Σ 변위 × 세기` 와 같은가 — 여러 좌표 · 체형
 *  3) 걸린 시간(노드 기준 — Hermes 는 훨씬 느리다. 비율만 본다)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyMorph, buildStage, prepareModel, toFloat32, type THREE } from '../../../src/components/body/avatar3d/stage';
import { morphFor, type Shape } from '../../../src/components/body/avatar3d/morph';
import type { Coord, Sex } from '../../../src/utils/bodyComp';

const root = process.argv[2];
const TT = T as unknown as THREE;
let bad = 0;
const fail = (msg: string) => { bad++; console.log('  실패:', msg); };

type Attr = T.BufferAttribute | T.InterleavedBufferAttribute;
function oldFlat(a: Attr): Float32Array {
  const n = a.count, k = a.itemSize, out = new Float32Array(n * k);
  for (let i = 0; i < n; i++) {
    out[i * k] = a.getX(i);
    if (k > 1) out[i * k + 1] = a.getY(i);
    if (k > 2) out[i * k + 2] = a.getZ(i);
    if (k > 3) out[i * k + 3] = a.getW(i);
  }
  return out;
}
const bitsEqual = (a: Float32Array, b: Float32Array) => {
  if (a.length !== b.length) return false;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length), y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

const COORDS: [Coord, Shape | undefined][] = [
  [{ f: 1, m: 1 }, undefined], [{ f: 1, m: 5 }, undefined], [{ f: 5, m: 1 }, undefined], [{ f: 5, m: 5 }, undefined],
  [{ f: 3, m: 3 }, undefined], [{ f: 2.37, m: 3.81 }, { belly: 0.6, shoulder: -0.4 }],
  [{ f: 5, m: 2 }, { xl: 1, belly: 1, lower: 0.5, pelvis: 1, musBias: -1 }], [{ f: 1.6, m: 4 }, { musBias: 1, shoulder: 1, lower: -0.5 }],
];

async function one(sex: Sex, file: string) {
  console.log(`\n[${sex}] ${file}`);
  const buf = fs.readFileSync(path.join(root, 'assets/avatar', file));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const tP = performance.now();
  const gltf = await new GLTFLoader().parseAsync(ab, '');
  console.log(`  파싱 ${(performance.now() - tP).toFixed(0)}ms`);
  // 1) 비트 동일성 + 시간
  let attrs = 0, verts = 0, tOld = 0, tNew = 0;
  const kinds = new Set<string>();
  gltf.scene.traverse((o) => {
    const g = (o as T.Mesh).geometry as T.BufferGeometry | undefined;
    if (!g) return;
    const list: [string, Attr][] = [];
    for (const name of ['position', 'normal']) { const a = g.getAttribute(name); if (a) list.push([name, a]); }
    for (const name of Object.keys(g.morphAttributes)) g.morphAttributes[name].forEach((a, i) => list.push([`morph.${name}[${i}]`, a]));
    for (const [name, a] of list) {
      const il = (a as T.InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
      kinds.add(`${(il ? (a as T.InterleavedBufferAttribute).data.array : a.array).constructor.name}${a.normalized ? '(정규화)' : ''}${il ? '(끼움)' : ''}`);
      let t = performance.now();
      const o1 = oldFlat(a);
      tOld += performance.now() - t;
      t = performance.now();
      const o2 = toFloat32(TT, a).array as Float32Array;
      tNew += performance.now() - t;
      attrs++; verts += a.count;
      if (!bitsEqual(o1, o2)) fail(`${o.name} ${name} — 값이 다르다`);
    }
    // 실제 앱처럼 펴 둔다
    for (const name of ['position', 'normal']) { const a = g.getAttribute(name); if (a) g.setAttribute(name, toFloat32(TT, a)); }
    const morphs = g.morphAttributes as Record<string, Attr[]>;
    for (const name of Object.keys(morphs)) morphs[name] = morphs[name].map((a) => toFloat32(TT, a));
  });
  console.log(`  1) 속성 ${attrs}개 · 정점 값 ${verts} · 배열 종류 ${[...kinds].join(', ')}`);
  console.log(`     getX 방식 ${tOld.toFixed(1)}ms → 바로 읽기 ${tNew.toFixed(1)}ms (노드)`);
  // 2) 굽기 = 기본 + Σ 변위 × 세기
  const m = prepareModel(TT, gltf.scene, {});
  const tB = performance.now();
  const st = buildStage(m, 2 / 3, { bake: true });
  const tBuild = performance.now() - tB;
  if (!st.baked || st.baked.length === 0) { fail('굽기 메시가 만들어지지 않았다'); return; }
  const src: T.Mesh[] = [];
  m.scene.traverse((o) => { const me = o as T.Mesh; if (me.isMesh && me.morphTargetInfluences) src.push(me); });
  if (src.length !== st.baked.length) fail(`메시 수 ${src.length} ≠ ${st.baked.length}`);
  let worst = 0, tBake = 0;
  for (const [c, shape] of COORDS) {
    const mo = morphFor(sex, c, shape);
    const t = performance.now();
    applyMorph(st, mo);
    tBake += performance.now() - t;
    st.baked.forEach((b, bi) => {
      const g = src[bi].geometry;
      const dict = src[bi].morphTargetDictionary!;
      for (const [name, got, base] of [['position', b.pos.array as Float32Array, b.base], ['normal', b.nor?.array as Float32Array | undefined, b.baseN]] as const) {
        if (!got || !base) continue;
        const want = Float64Array.from(base);
        for (const k of Object.keys(mo) as (keyof typeof mo)[]) {
          const i = dict[k];
          if (i === undefined || mo[k] === 0) continue;
          const d = g.morphAttributes[name]?.[i]?.array as Float32Array | undefined;
          if (!d) continue;
          for (let j = 0; j < want.length; j++) want[j] += d[j] * mo[k];
        }
        for (let j = 0; j < want.length; j++) worst = Math.max(worst, Math.abs(want[j] - got[j]));
      }
    });
  }
  console.log(`  2) 굽기 메시 ${st.baked.length}개 · 좌표 ${COORDS.length}개 · 가장 큰 차이 ${worst.toExponential(2)} (모델 키 ${m.height.toFixed(3)})`);
  if (worst > 1e-5) fail(`굽기 값 차이 ${worst}`);
  // 같은 세기를 다시 주면 굽지 않는다
  const before = st.baked[0].pos.version;
  applyMorph(st, morphFor(sex, COORDS[COORDS.length - 1][0], COORDS[COORDS.length - 1][1]));
  if (st.baked[0].pos.version !== before) fail('같은 세기인데 다시 구웠다');
  console.log(`  3) 굽기 준비 ${tBuild.toFixed(1)}ms · 한 번 굽기 평균 ${(tBake / COORDS.length).toFixed(1)}ms (노드)`);
  // GPU 방식이 화면마다 하던 일(모프 텍스처 채우기)을 흉내 — 비교용
  const v4 = new T.Vector4();
  const t2 = performance.now();
  let texFloats = 0;
  for (const me of src) {
    const P = me.geometry.morphAttributes.position ?? [], N = me.geometry.morphAttributes.normal ?? [];
    const buf2 = new Float32Array(me.geometry.getAttribute('position').count * 8 * P.length);
    texFloats += buf2.length;
    for (let i = 0; i < P.length; i++) {
      for (let j = 0; j < P[i].count; j++) {
        const o = (i * P[i].count + j) * 8;
        v4.fromBufferAttribute(P[i] as T.BufferAttribute, j); buf2[o] = v4.x; buf2[o + 1] = v4.y; buf2[o + 2] = v4.z;
        if (N[i]) { v4.fromBufferAttribute(N[i] as T.BufferAttribute, j); buf2[o + 4] = v4.x; buf2[o + 5] = v4.y; buf2[o + 6] = v4.z; }
      }
    }
  }
  console.log(`     참고: GPU 모프가 화면마다 채우던 텍스처 ${(texFloats * 4 / 1048576).toFixed(1)}MB · 채우기 ${(performance.now() - t2).toFixed(1)}ms (노드)`);
}

(async () => {
  await one('male', 'avatar_m_native.glb');
  await one('female', 'avatar_f_native.glb');
  console.log(bad ? `\n실패 ${bad}건` : '\n통과 — 값이 같다');
  process.exit(bad ? 1 : 0);
})();
