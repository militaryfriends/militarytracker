/**
 * 3D 아바타 장면 — 웹(engine.web.ts) · 앱(engine.native.ts)이 같이 쓴다. 조명 · 카메라 · 재질 · 모프 적용이 한 벌이라
 * 두 플랫폼의 몸이 똑같이 보인다. three 는 인자로 받는다(여기서 import 하면 웹 메인 번들에 three 가 섞인다).
 */
import type * as THREE_NS from 'three';
import type { Morph, MorphKey } from './morph';

export type THREE = typeof THREE_NS;

/** 광고 렌더(Blender)와 맞춘 클레이 회색 — 조명이 어두운 스튜디오라 예전(#B9B9BB)보다 한 톤 아래 */
export const BODY_COLOR = '#A3A6A8';
/** 옷 텍스처가 없을 때만 쓰는 색 */
export const CLOTH_COLOR = '#2E3033';
/** 화면 높이 대비 몸 높이 — 발 아래 · 머리 위 여백 */
const FRAME = 1.07;
const FOV = 24;

export interface Loaded { T: THREE; scene: THREE_NS.Object3D; height: number }

/** 모델과 같이 구운 텍스처 (scripts/build-avatar-3d.py --hq · build-avatar-female.py --tex) — 없으면 색만 */
export interface ModelTex {
  /** 몸 노멀맵 — 고해상도 조각(복근 · 혈관 결)을 가벼운 메시에 입힌다 */
  normal?: THREE_NS.Texture | null;
  /** 몸 AO — 옷 아래 · 겨드랑이 · 사타구니 그늘 */
  ao?: THREE_NS.Texture | null;
  /** 옷 색(위장무늬) */
  cloth?: THREE_NS.Texture | null;
}

export interface Stage {
  scene: THREE_NS.Scene;
  camera: THREE_NS.PerspectiveCamera;
  pivot: THREE_NS.Group;
  meshes: THREE_NS.Mesh[];
  height: number;
  /** 이 뷰어의 몸 재질(복사본) — 모프에 따라 노멀맵 세기를 바꾼다 */
  bodyMats: THREE_NS.MeshStandardMaterial[];
  /** 모프를 CPU 에서 섞어 올리는 메시(굽기) — 없으면 GPU 모프(예전 방식) */
  baked?: Baked[];
}

/**
 * 굽기(2026-12-21 '아바타가 늦게 뜬다') — 모프를 GPU 가 아니라 여기서 섞어 보통 메시로 올린다.
 * three 는 **렌더러(= GL 화면)마다** 모프 10개를 실수 텍스처 한 장(몸 1.9만 정점 기준 약 6MB)으로 다시 만든다:
 * 정점마다 함수를 불러 값을 옮기는 일을 150만 번, 3D 화면을 열 때마다. 굽기는 그 텍스처가 아예 없다 —
 * 쓰는 모프(보통 3~5개)만 `기본 + Σ 변위 × 세기` 로 한 번 더해 올리고, 셰이더에서도 모프 코드가 빠진다.
 * 위치 · 노멀 모두 세기에 대해 1차식이고 노멀 정규화는 셰이더가 하므로 GPU 모프와 **같은 몸**이 그려진다
 * (검증: scripts/avatar-review/bake-check — 같은 좌표를 두 방식으로 그려 픽셀 비교).
 * 몸이 계속 바뀌는 화면(맞추기 슬라이더)은 매번 다시 더해야 해서 GPU 모프가 낫다 → 그런 화면은 굽지 않는다.
 */
export interface Baked {
  /** 기본 위치 · 노멀 */
  base: Float32Array;
  baseN: Float32Array | null;
  /** 모프 번호 → 변위 */
  dPos: (Float32Array | null)[];
  dNor: (Float32Array | null)[];
  dict: Record<string, number>;
  /** GPU 로 올라가는 배열(이 뷰어 것) */
  pos: THREE_NS.BufferAttribute;
  nor: THREE_NS.BufferAttribute | null;
  /** 마지막으로 구운 세기 — 같으면 다시 굽지 않는다 */
  last: Float32Array;
  fresh: boolean;
}

const isCloth = (mesh: THREE_NS.Mesh) => /cloth/i.test(mesh.name) || /cloth/i.test(mesh.geometry.name);

/** 불러온 glTF 장면에 재질을 입히고 키를 잰다 (성별마다 한 번) */
export function prepareModel(T: THREE, scene: THREE_NS.Object3D, tex: ModelTex = {}): Loaded {
  // 무광 클레이(광고 렌더) — 번들거리지 않게 거칠기를 높게
  const body = new T.MeshStandardMaterial({ color: BODY_COLOR, roughness: 0.78, metalness: 0 });
  if (tex.normal) body.normalMap = tex.normal;
  if (tex.ao) {
    body.aoMap = tex.ao;
    body.aoMapIntensity = 1;
  }
  const cloth = new T.MeshStandardMaterial({
    color: tex.cloth ? '#FFFFFF' : CLOTH_COLOR, map: tex.cloth ?? null, roughness: 0.92, metalness: 0,
  });
  scene.traverse((o) => {
    const mesh = o as THREE_NS.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = isCloth(mesh) ? cloth : body;
    mesh.frustumCulled = false; // 모프로 커진 몸이 잘리지 않게
  });
  const box = modelBox(T, scene);
  return { T, scene, height: box.max.y - box.min.y };
}

/** 모델 크기를 잴 때 넣는 모프 — 처음부터 있던 것만 */
const SIZE_KEYS: readonly MorphKey[] = ['fat_up', 'fat_down', 'mus_up', 'mus_down', 'soft'];

/**
 * 모델 상자(화면에 몸을 맞추는 기준). `Box3.setFromObject` 는 glTF 로더가 넣어 둔 상자를 쓰는데, 그 상자는 **모든** 모프 중 가장 큰 변위만큼
 * 부풀어 있다 — 체형 축(팔이 벌어지는 fat_xl 등)을 모델에 더하면 키가 커진 것처럼 나와 화면의 몸이 작아진다.
 * 그래서 로더와 같은 계산(GLTFLoader computeBounds: 기본 위치 상자 + 모프 최대 변위)을 예전 모프만으로 한다 — 값이 체형 축 추가 전과 같다.
 */
export function modelBox(T: THREE, root: THREE_NS.Object3D): THREE_NS.Box3 {
  const box = new T.Box3();
  const b = new T.Box3();
  const mb = new T.Box3();
  const grow = new T.Vector3();
  const v = new T.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as THREE_NS.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    b.setFromBufferAttribute(geo.attributes.position as THREE_NS.BufferAttribute);
    const targets = geo.morphAttributes.position;
    const dict = mesh.morphTargetDictionary;
    grow.set(0, 0, 0);
    if (targets && dict) {
      for (const k of SIZE_KEYS) {
        const i = dict[k];
        if (i === undefined) continue;
        mb.setFromBufferAttribute(targets[i] as THREE_NS.BufferAttribute);
        v.set(Math.max(Math.abs(mb.min.x), Math.abs(mb.max.x)), Math.max(Math.abs(mb.min.y), Math.abs(mb.max.y)), Math.max(Math.abs(mb.min.z), Math.abs(mb.max.z)));
        grow.max(v);
      }
    }
    b.expandByVector(grow);
    box.union(b.applyMatrix4(mesh.matrixWorld));
  });
  return box;
}

/**
 * 양자화(Int16 · Int8 정규화) · 끼워 넣은(interleaved) 정점 속성을 Float32 로 편다.
 * 값은 three 의 getX(denormalize)와 비트까지 같다 — 정점마다 getX 를 부르지 않고 배열을 바로 읽어서 빠를 뿐이다
 * (Hermes 는 JIT 가 없어 함수 호출 백만 번이 수백 ms 다). 모르는 배열 종류면 getX 로 돌아간다.
 */
export function toFloat32(T: THREE, a: THREE_NS.BufferAttribute | THREE_NS.InterleavedBufferAttribute): THREE_NS.BufferAttribute {
  const il = (a as THREE_NS.InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
  if (!il && !a.normalized && a.array instanceof Float32Array) return a as THREE_NS.BufferAttribute;
  const n = a.count;
  const k = a.itemSize;
  const out = new Float32Array(n * k);
  const src = (il ? (a as THREE_NS.InterleavedBufferAttribute).data.array : a.array) as ArrayLike<number>;
  const stride = il ? (a as THREE_NS.InterleavedBufferAttribute).data.stride : k;
  const off = il ? (a as THREE_NS.InterleavedBufferAttribute).offset : 0;
  // three MathUtils.denormalize 와 같은 식
  let div = 0;
  let signed = false;
  if (!a.normalized) div = 1;
  else if (src instanceof Int16Array) { div = 32767; signed = true; }
  else if (src instanceof Int8Array) { div = 127; signed = true; }
  else if (src instanceof Uint16Array) div = 65535;
  else if (src instanceof Uint8Array) div = 255;
  else if (src instanceof Int32Array) { div = 2147483647; signed = true; }
  else if (src instanceof Uint32Array) div = 4294967295;
  else if (src instanceof Float32Array) div = 1;
  if (div === 0) {
    for (let i = 0; i < n; i++) {
      out[i * k] = a.getX(i);
      if (k > 1) out[i * k + 1] = a.getY(i);
      if (k > 2) out[i * k + 2] = a.getZ(i);
      if (k > 3) out[i * k + 3] = a.getW(i);
    }
  } else if (div === 1) {
    for (let i = 0, o = 0; i < n; i++) {
      const b = i * stride + off;
      for (let j = 0; j < k; j++) out[o++] = src[b + j];
    }
  } else if (signed) {
    for (let i = 0, o = 0; i < n; i++) {
      const b = i * stride + off;
      for (let j = 0; j < k; j++) {
        const v = src[b + j] / div;
        out[o++] = v < -1 ? -1 : v;
      }
    }
  } else {
    for (let i = 0, o = 0; i < n; i++) {
      const b = i * stride + off;
      for (let j = 0; j < k; j++) out[o++] = src[b + j] / div;
    }
  }
  return new T.BufferAttribute(out, k);
}

/** 텍스처 공통 설정 — glTF UV(위가 0)라 뒤집지 않는다 */
export function texSetup(T: THREE, t: THREE_NS.Texture, color: boolean): THREE_NS.Texture {
  t.flipY = false;
  t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function buildStage(m: Loaded, aspect: number, opts: { bake?: boolean } = {}): Stage {
  const { T } = m;
  const scene = new T.Scene();
  // 광고 렌더와 맞춘 스튜디오 조명: 위에서 내리는 스폿(가슴 · 배에 빛, 다리로 갈수록 어두워짐) + 뒤 테두리 빛 둘.
  // 환경맵(HDR)은 쓰지 않는다 — 앱(expo-gl)에서 PMREM 렌더 타깃이 기기마다 안 될 수 있다. 위치는 키(h) 비례.
  const h = m.height;
  scene.add(new T.HemisphereLight(0xffffff, 0x202024, 0.5));
  const spot = new T.SpotLight(0xffffff, 3, 0, 0.55, 0.8, 0);
  spot.position.set(-0.2 * h, 2.1 * h, 1.3 * h);
  spot.target.position.set(0, 0.675 * h, 0);
  const key = new T.DirectionalLight(0xffffff, 0.3);
  key.position.set(-1.5, 3, 3);
  const fill = new T.DirectionalLight(0xffffff, 0.25);
  fill.position.set(2.5, 1.0, 2.0);
  // 테두리 빛은 약하게 — 강하면 살이 붙은 둥근 면마다 하이라이트가 생겨 비닐처럼 보인다
  const rim = new T.DirectionalLight(0xffffff, 0.8);
  rim.position.set(0.8, 2.6, -4);
  const rim2 = new T.DirectionalLight(0xffffff, 0.5);
  rim2.position.set(-1.2, 2.0, -3);
  scene.add(spot, spot.target, key, fill, rim, rim2);
  const pivot = new T.Group();
  const model = m.scene.clone(true);
  const meshes: THREE_NS.Mesh[] = [];
  const bodyMats: THREE_NS.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const mesh = o as THREE_NS.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.morphTargetInfluences) meshes.push(mesh);
    // 몸 재질은 뷰어마다 따로 — 노멀맵 · AO 세기를 이 뷰어의 몸에 맞춰 바꾼다
    const mat0 = mesh.material as THREE_NS.MeshStandardMaterial;
    if (!isCloth(mesh) && (mat0.normalMap || mat0.aoMap)) {
      const mat = (mesh.material as THREE_NS.MeshStandardMaterial).clone();
      mesh.material = mat;
      bodyMats.push(mat);
    }
  });
  pivot.add(model);
  scene.add(pivot);
  const camera = new T.PerspectiveCamera(FOV, aspect, 0.1, 50);
  frame(camera, m.height, aspect);
  const baked = opts.bake ? bakeMeshes(T, meshes) : undefined;
  return { scene, camera, pivot, meshes: baked ? [] : meshes, height: m.height, bodyMats, baked };
}

/** 모프 메시를 '굽는 메시'로 바꾼다 — 하나라도 못 바꾸면(모르는 속성 꼴) 전부 그대로 두고 GPU 모프로 간다 */
function bakeMeshes(T: THREE, meshes: THREE_NS.Mesh[]): Baked[] | undefined {
  try {
    const plan = meshes.map((mesh) => {
      const src = mesh.geometry;
      const dict = mesh.morphTargetDictionary;
      const p0 = src.getAttribute('position');
      if (!dict || !p0 || src.morphTargetsRelative !== true) throw new Error('bake: shape');
      const base = toFloat32(T, p0).array as Float32Array;
      const n0 = src.getAttribute('normal');
      const baseN = n0 ? (toFloat32(T, n0).array as Float32Array) : null;
      const flat = (list: (THREE_NS.BufferAttribute | THREE_NS.InterleavedBufferAttribute)[] | undefined, len: number) =>
        (list ?? []).map((a) => {
          const arr = toFloat32(T, a).array as Float32Array;
          if (arr.length !== len) throw new Error('bake: size');
          return arr;
        });
      const dPos = flat(src.morphAttributes.position, base.length);
      const dNor = baseN ? flat(src.morphAttributes.normal, baseN.length) : [];
      const count = Math.max(dPos.length, dNor.length);
      return { mesh, src, dict, base, baseN, dPos, dNor, count };
    });
    return plan.map(({ mesh, src, dict, base, baseN, dPos, dNor, count }) => {
      const g = new T.BufferGeometry();
      g.name = src.name;
      g.setIndex(src.index);
      for (const name of Object.keys(src.attributes)) {
        if (name !== 'position' && name !== 'normal') g.setAttribute(name, src.getAttribute(name));
      }
      for (const grp of src.groups) g.addGroup(grp.start, grp.count, grp.materialIndex);
      const pos = new T.BufferAttribute(new Float32Array(base), 3);
      pos.setUsage(T.DynamicDrawUsage);
      g.setAttribute('position', pos);
      let nor: THREE_NS.BufferAttribute | null = null;
      if (baseN) {
        nor = new T.BufferAttribute(new Float32Array(baseN), 3);
        nor.setUsage(T.DynamicDrawUsage);
        g.setAttribute('normal', nor);
      }
      mesh.geometry = g;
      // 모프 없는 보통 메시 — three 가 모프 텍스처 · 모프 셰이더를 만들지 않는다
      (mesh as { morphTargetInfluences?: number[] }).morphTargetInfluences = undefined;
      (mesh as { morphTargetDictionary?: Record<string, number> }).morphTargetDictionary = undefined;
      const fill = <A,>(list: A[]): (A | null)[] => Array.from({ length: count }, (_v, i) => list[i] ?? null);
      return { base, baseN, dPos: fill(dPos), dNor: fill(dNor), dict, pos, nor, last: new Float32Array(count), fresh: true };
    });
  } catch {
    return undefined;
  }
}

/** 구운 메시에 모프 세기를 먹인다 — 세기가 그대로면 아무것도 안 한다(돌리기 · 숨쉬기 프레임) */
function bakeInto(b: Baked, mo: Morph) {
  const last = b.last;
  const w = new Float32Array(last.length);
  let same = !b.fresh;
  for (const k of Object.keys(mo) as MorphKey[]) {
    const i = b.dict[k];
    if (i === undefined || i >= w.length) continue;
    w[i] = mo[k];
  }
  for (let i = 0; i < w.length && same; i++) if (w[i] !== last[i]) same = false;
  if (same) return;
  last.set(w);
  b.fresh = false;
  const pos = b.pos.array as Float32Array;
  pos.set(b.base);
  const nor = b.nor ? (b.nor.array as Float32Array) : null;
  if (nor && b.baseN) nor.set(b.baseN);
  const len = pos.length;
  for (let i = 0; i < w.length; i++) {
    const wi = w[i];
    if (wi === 0) continue;
    const dp = b.dPos[i];
    if (dp) for (let j = 0; j < len; j++) pos[j] += dp[j] * wi;
    const dn = b.dNor[i];
    if (nor && dn) for (let j = 0; j < len; j++) nor[j] += dn[j] * wi;
  }
  b.pos.needsUpdate = true;
  if (b.nor) b.nor.needsUpdate = true;
}

export function frame(camera: THREE_NS.PerspectiveCamera, h: number, aspect: number) {
  const half = (FOV / 2) * (Math.PI / 180);
  // 세로 기준으로 맞추되, 화면이 아주 좁으면 가로(팔 너비)도 들어가게
  const byH = (h * FRAME) / 2 / Math.tan(half);
  const byW = (h * 0.5) / 2 / Math.tan(half) / Math.max(0.1, aspect);
  const d = Math.max(byH, byW);
  camera.aspect = aspect;
  camera.position.set(0, h / 2, d);
  camera.lookAt(0, h / 2, 0);
  camera.updateProjectionMatrix();
}

export function applyMorph(st: Stage, mo: Morph) {
  if (st.baked) for (const b of st.baked) bakeInto(b, mo);
  for (const mesh of st.meshes) {
    const dict = mesh.morphTargetDictionary;
    const inf = mesh.morphTargetInfluences;
    if (!dict || !inf) continue;
    (Object.keys(mo) as MorphKey[]).forEach((k) => {
      const i = dict[k];
      if (i !== undefined) inf[i] = mo[k];
    });
  }
  // 노멀맵 · AO 는 기본 몸의 결 · 그늘이다 — 살이 붙거나 근육이 줄면 결도 그늘도 묻히게 같이 약하게
  // (AO 를 그대로 두면 복근 · 가슴 아래 그림자가 살 위에 남는다)
  const ns = Math.min(1, Math.max(0.08, (1 - 0.9 * mo.fat_up - 0.6 * mo.mus_down - 0.7 * Math.max(0, mo.belly ?? 0)) * (1 - 0.6 * mo.soft)));
  const ao = Math.max(0.35, ns);
  for (const mat of st.bodyMats) {
    mat.normalScale.set(ns, ns);
    mat.aoMapIntensity = ao;
  }
}

/** 노출 — 어두운 화면 기준(광고 렌더). 밝은 화면에서는 같은 값이면 몸이 탁해 보여 올린다 */
export const EXPOSURE = { dark: 0.75, light: 1.0 } as const;

/** 렌더러 공통 설정 — 투명 배경 · sRGB · 하이라이트가 하얗게 날아가지 않게 */
export function styleRenderer(T: THREE, r: THREE_NS.WebGLRenderer, light = false) {
  r.setClearColor(0x000000, 0);
  r.outputColorSpace = T.SRGBColorSpace;
  r.toneMapping = T.NeutralToneMapping;
  r.toneMappingExposure = light ? EXPOSURE.light : EXPOSURE.dark;
}

/** 기본 각도 — 정면이 아니라 3/4(약 23°): 배 · 가슴 두께와 등 넓이가 보여야 체형 차이가 읽힌다 */
export const DEFAULT_YAW = 0.4;

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const mixMorph = (a: Morph, b: Morph, e: number): Morph => {
  const out = {} as Morph;
  (Object.keys(b) as MorphKey[]).forEach((k) => {
    out[k] = a[k] + (b[k] - a[k]) * e;
  });
  return out;
};

/** 처음 나타날 때 천천히 한 바퀴 돌며 들어온다(3D 피드백 P4 — 배 · 등 두께를 한 번에 보여 준다) */
export const INTRO_FROM = -Math.PI * 2;
export const INTRO_MS = 3200;
/** 숨쉬기 — 몸통 폭 · 두께만 아주 조금(발은 그대로), 4초 주기, 가만히 있을 때 15fps 로만 */
const BREATH_AMP = 0.006;
const BREATH_MS = 4000;
const BREATH_FRAME_MS = 66;
/** 손가락 1px 당 회전(라디안) */
export const DRAG_RAD = 0.012;

// 같은 그룹의 뷰어는 같이 돈다 (비교 화면의 지금 · 목표)
const groups = new Map<string, Set<(y: number, from: object) => void>>();
export function joinYawGroup(name: string | undefined, me: object, onYaw: (y: number) => void) {
  if (!name) return { emit: (_y: number) => {}, leave: () => {} };
  const fn = (y: number, from: object) => {
    if (from !== me) onYaw(y);
  };
  if (!groups.has(name)) groups.set(name, new Set());
  groups.get(name)!.add(fn);
  return {
    emit: (y: number) => groups.get(name)?.forEach((f) => f(y, me)),
    leave: () => groups.get(name)?.delete(fn),
  };
}

// ─── 움직임(모프 전환 · 처음 회전 · 손가락 회전 · 관성) — 웹 · 앱 공통 ─────────────

export interface Driver {
  /** 좌표가 바뀌면 ms 동안 몸이 변한다 (0 이면 바로) */
  setMorph(to: Morph, ms: number): void;
  setYaw(y: number): void;
  grab(): void;
  /** 손가락이 dx px 움직였다 */
  drag(dx: number): void;
  release(): void;
  kick(): void;
  dispose(): void;
}

/** draw 는 매 프레임 그린 뒤 호출된다(앱은 gl.endFrameEXP). 바쁠 때만 프레임을 돌린다 — 가만히 있으면 배터리를 쓰지 않는다 */
export function makeDriver(st: Stage, start: Morph, opts: {
  draw: () => void; yaw?: number; intro?: boolean; onYaw?: (y: number) => void;
  /** 손으로 돌리는 뷰어에서만 — 줄이기 모션 설정이면 끈다 */
  breathe?: boolean;
}): Driver {
  let cur = start;
  let from = start;
  let to = start;
  let t0 = 0;
  let dur = 0;
  let yaw = opts.yaw ?? DEFAULT_YAW;
  let vel = 0;
  let dragging = false;
  let raf = 0;
  let dead = false;
  let introUntil = opts.intro ? Date.now() + INTRO_MS : 0;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const t00 = Date.now();

  const frameFn = () => {
    raf = 0;
    if (dead) return;
    const now = Date.now();
    let busy = false;
    if (dur > 0) {
      const k = Math.min(1, (now - t0) / dur);
      cur = mixMorph(from, to, ease(k));
      if (k >= 1) dur = 0;
      else busy = true;
    }
    if (introUntil) {
      const k = 1 - Math.max(0, (introUntil - now) / INTRO_MS);
      st.pivot.rotation.y = yaw + INTRO_FROM * (1 - ease(k));
      if (k >= 1) introUntil = 0;
      else busy = true;
    } else {
      if (!dragging && Math.abs(vel) > 0.0004) {
        yaw += vel;
        vel *= 0.92;
        opts.onYaw?.(yaw);
        busy = true;
      }
      st.pivot.rotation.y = yaw;
    }
    if (opts.breathe) {
      const b = 1 + BREATH_AMP * Math.sin(((now - t00) / BREATH_MS) * Math.PI * 2);
      st.pivot.scale.x = b;
      st.pivot.scale.z = b;
    }
    applyMorph(st, cur);
    opts.draw();
    if (busy || dragging) raf = requestAnimationFrame(frameFn);
    else if (opts.breathe && !idleTimer) {
      // 가만히 있을 때는 숨쉬기만 — 프레임을 줄여 배터리를 아낀다
      idleTimer = setTimeout(() => {
        idleTimer = null;
        kick();
      }, BREATH_FRAME_MS);
    }
  };
  const kick = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frameFn);
  };
  return {
    setMorph(next, ms) {
      from = cur;
      to = next;
      t0 = Date.now();
      dur = ms;
      if (ms <= 0) {
        cur = next;
        dur = 0;
      }
      kick();
    },
    setYaw(y) {
      if (dragging) return;
      yaw = y;
      vel = 0;
      introUntil = 0;
      kick();
    },
    grab() {
      dragging = true;
      vel = 0;
      if (introUntil) {
        yaw = st.pivot.rotation.y;
        introUntil = 0;
      }
      kick();
    },
    drag(dx) {
      yaw += dx * DRAG_RAD;
      vel = dx * DRAG_RAD;
      opts.onYaw?.(yaw);
      kick();
    },
    release() {
      dragging = false;
      kick();
    },
    kick,
    dispose() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      if (idleTimer) clearTimeout(idleTimer);
    },
  };
}
