/**
 * 굽기 픽셀 검증(브라우저) — 같은 좌표를 GPU 모프와 굽기로 그려 픽셀을 비교한다. 앱 모델(avatar_*_native.glb)을 앱과 같은 순서로 읽는다.
 *   npx -y esbuild@0.24.0 scripts/avatar-review/bake-check/web-check.ts --bundle --format=iife --outfile=.cache/bake-web/check.js
 *   python -m http.server 8123   (저장소 루트에서) → http://localhost:8123/scripts/avatar-review/bake-check/web-check.html
 * 결과는 화면 표 + window.__bake
 */
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_YAW, applyMorph, buildStage, prepareModel, styleRenderer, texSetup, toFloat32, type Loaded, type THREE } from '../../../src/components/body/avatar3d/stage';
import { morphFor, type Shape } from '../../../src/components/body/avatar3d/morph';
import type { Coord, Sex } from '../../../src/utils/bodyComp';

const TT = T as unknown as THREE;
const W = 400, H = 600;
const A = '/assets/avatar/';
const FILES: Record<Sex, { glb: string; ao: string; cloth: string }> = {
  male: { glb: 'avatar_m_native.glb', ao: 'm_body_ao.jpg', cloth: 'm_cloth.jpg' },
  female: { glb: 'avatar_f_native.glb', ao: 'f_body_ao.jpg', cloth: 'f_cloth.jpg' },
};
const CASES: [Coord, Shape | undefined, number, boolean][] = [
  [{ f: 3, m: 3 }, undefined, DEFAULT_YAW, false], [{ f: 1, m: 5 }, undefined, DEFAULT_YAW, false], [{ f: 5, m: 1 }, undefined, DEFAULT_YAW, true],
  [{ f: 5, m: 5 }, { xl: 1, belly: 1 }, 0, false], [{ f: 2.37, m: 3.81 }, { belly: 0.6, shoulder: -0.4, lower: 0.5 }, 2.6, false],
  [{ f: 1.6, m: 4 }, { musBias: 1, shoulder: 1, pelvis: -1 }, -1.2, true],
];

async function load(sex: Sex): Promise<Loaded> {
  const f = FILES[sex];
  const buf = await (await fetch(A + f.glb)).arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  gltf.scene.traverse((o) => {
    const g = (o as T.Mesh).geometry as T.BufferGeometry | undefined;
    if (!g) return;
    for (const name of ['position', 'normal']) { const a = g.getAttribute(name); if (a) g.setAttribute(name, toFloat32(TT, a)); }
    const morphs = g.morphAttributes as Record<string, (T.BufferAttribute | T.InterleavedBufferAttribute)[]>;
    for (const name of Object.keys(morphs)) morphs[name] = morphs[name].map((a) => toFloat32(TT, a));
  });
  const tl = new T.TextureLoader();
  const [ao, cloth] = await Promise.all([tl.loadAsync(A + f.ao), tl.loadAsync(A + f.cloth)]);
  return prepareModel(TT, gltf.scene, { ao: texSetup(TT, ao, false), cloth: texSetup(TT, cloth, true) });
}

function shooter(m: Loaded, bake: boolean) {
  const canvas = document.createElement('canvas');
  const r = new T.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(W, H, false);
  const st = buildStage(m, W / H, { bake });
  return {
    baked: !!st.baked,
    shoot(sex: Sex, c: Coord, shape: Shape | undefined, yaw: number, light: boolean) {
      styleRenderer(TT, r, light);
      st.pivot.rotation.y = yaw;
      const t = performance.now();
      applyMorph(st, morphFor(sex, c, shape));
      r.render(st.scene, st.camera);
      const gl = r.getContext();
      const px = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { px, ms: performance.now() - t, canvas };
    },
  };
}

(async () => {
  const rows: Record<string, unknown>[] = [];
  const host = document.getElementById('out')!;
  for (const sex of ['male', 'female'] as Sex[]) {
    const m = await load(sex);
    const t0 = performance.now();
    const gpu = shooter(m, false);
    const first = CASES[0];
    const g0 = gpu.shoot(sex, first[0], first[1], first[2], first[3]);
    const tGpu = performance.now() - t0;
    const t1 = performance.now();
    const cpu = shooter(m, true);
    const c0 = cpu.shoot(sex, first[0], first[1], first[2], first[3]);
    const tCpu = performance.now() - t1;
    void g0; void c0;
    for (const [c, shape, yaw, light] of CASES) {
      const a = gpu.shoot(sex, c, shape, yaw, light);
      const b = cpu.shoot(sex, c, shape, yaw, light);
      let max = 0, n2 = 0, n8 = 0, body = 0;
      for (let i = 0; i < a.px.length; i += 4) {
        if (a.px[i + 3] > 0) body++;
        const d = Math.max(Math.abs(a.px[i] - b.px[i]), Math.abs(a.px[i + 1] - b.px[i + 1]), Math.abs(a.px[i + 2] - b.px[i + 2]), Math.abs(a.px[i + 3] - b.px[i + 3]));
        if (d > max) max = d;
        if (d > 2) n2++;
        if (d > 8) n8++;
      }
      rows.push({ sex, f: c.f, m: c.m, shape: shape ? JSON.stringify(shape) : '', yaw, light, bodyPx: body, maxDiff: max, over2: n2, over8: n8, baked: cpu.baked });
      for (const s of [a, b]) {
        const copy = document.createElement('canvas');
        copy.width = W / 2; copy.height = H / 2;
        copy.getContext('2d')!.drawImage(s.canvas, 0, 0, W / 2, H / 2);
        copy.style.background = light ? '#f2f2f2' : '#111';
        host.appendChild(copy);
      }
    }
    rows.push({ sex, note: 'first frame ms (create renderer + stage + compile + draw)', gpuMorph: Math.round(tGpu), baked: Math.round(tCpu) });
  }
  (window as unknown as { __bake: unknown }).__bake = { done: true, rows };
  document.getElementById('log')!.textContent = JSON.stringify(rows, null, 1);
})().catch((e) => {
  (window as unknown as { __bake: unknown }).__bake = { done: true, error: String(e) };
  document.getElementById('log')!.textContent = String(e);
});
