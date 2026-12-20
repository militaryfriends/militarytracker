/**
 * 3D 아바타 렌더러 (웹, three.js).
 *  · 모델은 성별마다 한 번 내려받는다(assets/avatar/avatar_m.glb, meshopt 압축 약 0.4MB).
 *  · 작은 아바타(카드 · 홈)는 화면 밖 렌더러 하나로 PNG 를 찍어 이미지로 보여 준다 — WebGL 컨텍스트를 여러 개 열지 않는다.
 *  · 큰 아바타(분석 · 비교 · 프로젝트)는 캔버스를 붙여 손가락으로 돌리고, 모프를 부드럽게 바꾼다.
 * 그리는 일만 한다 — 좌표는 엔진(bodyComp · projection)이 정하고 morph.ts 가 모프 값으로 바꾼다.
 */
import { getThemeMode } from '../../../theme/tokens';
import { Asset } from 'expo-asset';
import type { Coord, Sex } from '../../../utils/bodyComp';
import { MODEL_SEXES, morphFor, type Shape } from './morph';
import { DEFAULT_YAW, EXPOSURE, applyMorph, buildStage, frame, makeDriver, prepareModel, styleRenderer, texSetup, type Loaded, type Stage, type THREE } from './stage';

const MODEL_SRC: Partial<Record<Sex, number>> = {
  male: require('../../../../assets/avatar/avatar_m.glb'),
  female: require('../../../../assets/avatar/avatar_f.glb'),
};
/** 모델과 같이 구운 텍스처 — 못 받아도 색만으로 그린다 */
const TEX_SRC: Partial<Record<Sex, { normal?: number; ao?: number; cloth?: number }>> = {
  male: {
    ao: require('../../../../assets/avatar/m_body_ao.jpg'),
    cloth: require('../../../../assets/avatar/m_cloth.jpg'),
  },
  female: {
    ao: require('../../../../assets/avatar/f_body_ao.jpg'),
    cloth: require('../../../../assets/avatar/f_cloth.jpg'),
  },
};

let threeP: Promise<{ T: THREE; GLTFLoader: typeof import('three/examples/jsm/loaders/GLTFLoader.js').GLTFLoader; Meshopt: unknown }> | null = null;
function loadThree() {
  threeP ??= import('./kit.web').then((k) => ({ T: k.T as THREE, GLTFLoader: k.GLTFLoader, Meshopt: k.MeshoptDecoder }));
  threeP.catch(() => { threeP = null; });
  return threeP;
}

const models = new Map<Sex, Promise<Loaded>>();

export function supports3D(sex: Sex): boolean {
  if (!MODEL_SEXES.includes(sex) || !MODEL_SRC[sex]) return false;
  return webglOK();
}

let glOK: boolean | null = null;
function webglOK(): boolean {
  if (glOK !== null) return glOK;
  try {
    const c = document.createElement('canvas');
    glOK = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    glOK = false;
  }
  return glOK;
}

export function loadModel(sex: Sex): Promise<Loaded> {
  let p = models.get(sex);
  if (!p) {
    p = (async () => {
      const asset = Asset.fromModule(MODEL_SRC[sex]!);
      const src = TEX_SRC[sex] ?? {};
      // three(약 0.6MB)를 다 받은 뒤에야 모델을 요청하던 것을 같이 받는다(12/21) — 모델 · 텍스처가 three 를 기다리지 않는다
      const early: Promise<ArrayBuffer | null> = typeof fetch === 'function'
        ? fetch(asset.uri).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
        : Promise.resolve(null);
      if (typeof Image === 'function') {
        for (const mod of [src.normal, src.ao, src.cloth]) {
          if (mod) new Image().src = Asset.fromModule(mod).uri; // 브라우저 캐시에 미리 — 아래 TextureLoader 가 바로 꺼내 쓴다
        }
      }
      const { T, GLTFLoader, Meshopt } = await loadThree();
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(Meshopt as never);
      const tl = new T.TextureLoader();
      const tex = (mod: number | undefined, color: boolean) =>
        mod ? tl.loadAsync(Asset.fromModule(mod).uri).then((t) => texSetup(T, t, color)).catch(() => null) : Promise.resolve(null);
      const glb = early.then((buf) => (buf ? loader.parseAsync(buf, '') : loader.loadAsync(asset.uri)));
      const [gltf, normal, ao, cloth] = await Promise.all([
        glb, tex(src.normal, false), tex(src.ao, false), tex(src.cloth, true),
      ]);
      return prepareModel(T, gltf.scene, { normal, ao, cloth });
    })();
    p.catch(() => models.delete(sex));
    models.set(sex, p);
  }
  return p;
}

function makeRenderer(T: THREE, canvas?: HTMLCanvasElement, keep = false) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: keep, powerPreference: 'low-power' });
  styleRenderer(T, r, getThemeMode() === 'light');
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  return r;
}

// ─── 스냅샷 (작은 아바타) ──────────────────────────────────────────────────

const shots = new Map<string, string>();
const SHOT_LIMIT = 80;
let shooter: { r: import('three').WebGLRenderer; stages: Map<Sex, Stage> } | null = null;
let queue: Promise<unknown> = Promise.resolve();

/**
 * 찍은 사진을 브라우저에도 몇 장 남긴다(검수 2 — 다시 열 때 3D 를 기다리는 2초 빈 자리 대신 지난번 사진이 바로 보이게).
 * 모델을 바꾸면 SHOT_VER 를 올린다. 저장이 막힌 브라우저(사생활 보호 창)에서는 그냥 메모리만 쓴다.
 */
const SHOT_VER = 'm1';
const DISK_LIMIT = 10;
const DISK_INDEX = `mt-shot-index:${SHOT_VER}`;
function diskGet(key: string): string | undefined {
  try { return window.localStorage.getItem(`mt-shot:${SHOT_VER}:${key}`) ?? undefined; } catch { return undefined; }
}
function diskSet(key: string, url: string): void {
  try {
    const ls = window.localStorage;
    const idx: string[] = JSON.parse(ls.getItem(DISK_INDEX) ?? '[]').filter((k: string) => k !== key);
    idx.push(key);
    while (idx.length > DISK_LIMIT) ls.removeItem(`mt-shot:${SHOT_VER}:${idx.shift()}`);
    ls.setItem(`mt-shot:${SHOT_VER}:${key}`, url);
    ls.setItem(DISK_INDEX, JSON.stringify(idx));
  } catch { /* 저장 공간이 없거나 막힘 */ }
}

export function cachedSnapshot(key0: string): string | undefined {
  const key = `${key0}|${getThemeMode() === 'light' ? 'L' : 'D'}`;
  const hit = shots.get(key);
  if (hit) return hit;
  const disk = diskGet(key);
  if (disk) shots.set(key, disk);
  return disk;
}

/** 좌표의 몸을 yaw(라디안, 기본 3/4 각도)에서 찍은 PNG data URL — 밝은 · 어두운 화면은 노출이 달라 따로 찍는다 */
export function snapshot(sex: Sex, c: Coord, w: number, h: number, key0: string, yaw = DEFAULT_YAW, shape?: Shape): Promise<string> {
  const light = getThemeMode() === 'light';
  const key = `${key0}|${light ? 'L' : 'D'}`;
  const hit = shots.get(key) ?? diskGet(key);
  if (hit) return Promise.resolve(hit);
  const job = queue.then(async () => {
    const again = shots.get(key);
    if (again) return again;
    const m = await loadModel(sex);
    if (!shooter) shooter = { r: makeRenderer(m.T, undefined, true), stages: new Map() };
    let st = shooter.stages.get(sex);
    if (!st) {
      st = buildStage(m, w / h);
      shooter.stages.set(sex, st);
    }
    shooter.r.toneMappingExposure = light ? EXPOSURE.light : EXPOSURE.dark;
    shooter.r.setSize(w, h, false);
    frame(st.camera, st.height, w / h);
    st.pivot.rotation.y = yaw;
    applyMorph(st, morphFor(sex, c, shape));
    shooter.r.render(st.scene, st.camera);
    const url = shooter.r.domElement.toDataURL('image/png');
    shots.set(key, url);
    diskSet(key, url);
    if (shots.size > SHOT_LIMIT) shots.delete(shots.keys().next().value as string);
    return url;
  });
  queue = job.catch(() => {});
  return job;
}

// ─── 살아 있는 뷰어 (큰 아바타) ─────────────────────────────────────────────

export interface Viewer {
  setCoord(c: Coord, ms?: number, shape?: Shape): void;
  setYaw(y: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
}

export async function mountViewer(
  host: HTMLElement,
  opts: { sex: Sex; coord: Coord; shape?: Shape; w: number; h: number; yaw?: number; onYaw?: (y: number) => void; intro?: boolean; breathe?: boolean },
): Promise<Viewer> {
  const m = await loadModel(opts.sex);
  const { T } = m;
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.touchAction = 'pan-y'; // 세로 스크롤은 페이지가, 가로 드래그는 회전
  canvas.style.cursor = 'grab';
  host.appendChild(canvas);
  const r = makeRenderer(T, canvas);
  r.setSize(opts.w, opts.h, false);
  const st = buildStage(m, opts.w / opts.h);

  const drv = makeDriver(st, morphFor(opts.sex, opts.coord, opts.shape), {
    draw: () => r.render(st.scene, st.camera), yaw: opts.yaw, intro: opts.intro, onYaw: opts.onYaw, breathe: opts.breathe,
  });
  let dragging = false;

  let lastX = 0;
  let startX = 0;
  let startY = 0;
  let decided = false;
  const down = (e: PointerEvent) => {
    lastX = startX = e.clientX;
    startY = e.clientY;
    decided = false;
    dragging = true;
    canvas.style.cursor = 'grabbing';
    canvas.setPointerCapture?.(e.pointerId);
    drv.grab();
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    if (!decided) {
      // 세로로 더 움직였으면 스크롤 — 회전하지 않는다
      if (Math.abs(e.clientY - startY) > Math.abs(e.clientX - startX) + 4) {
        dragging = false;
        canvas.style.cursor = 'grab';
        drv.release();
        return;
      }
      if (Math.abs(e.clientX - startX) > 3) decided = true;
    }
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    drv.drag(dx);
  };
  const up = () => {
    if (!dragging) return;
    dragging = false;
    canvas.style.cursor = 'grab';
    drv.release();
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', up);
  drv.kick();

  return {
    setCoord(c, ms = 600, shape) {
      drv.setMorph(morphFor(opts.sex, c, shape), ms);
    },
    setYaw(y) {
      drv.setYaw(y);
    },
    resize(w, h) {
      r.setSize(w, h, false);
      frame(st.camera, st.height, w / h);
      drv.kick();
    },
    dispose() {
      drv.dispose();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', up);
      r.dispose();
      r.forceContextLoss();
      canvas.remove();
    },
  };
}
