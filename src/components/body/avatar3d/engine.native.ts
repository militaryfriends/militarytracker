/**
 * 3D 아바타 렌더러 (iOS · Android, three.js + expo-gl).
 *  · 모델: assets/avatar/avatar_{m|f}_native.glb + 텍스처(jpg) — 웹 모델과 같은 메시 · 모프지만 meshopt 압축이 없다
 *    (meshopt 해제는 WebAssembly 인데 Hermes 에는 없다). 정점만 양자화(KHR_mesh_quantization, 약 1MB).
 *  · GLView 하나 = GL 컨텍스트 하나. 정지 아바타도 GLView 로 한 번 그리고 멈춘다(바뀔 때만 다시 그림).
 *  · 한 번이라도 GL 초기화가 실패하면 그 뒤로는 2D 로 그린다(broken) — 3D 때문에 화면이 깨지지 않게.
 * 장면 · 조명 · 움직임은 웹과 같은 stage.ts.
 */
import { getThemeMode } from '../../../theme/tokens';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import type { Coord, Sex } from '../../../utils/bodyComp';
import { MODEL_SEXES, morphFor, type Shape } from './morph';
import { buildStage, CLOTH_COLOR, makeDriver, prepareModel, styleRenderer, texSetup, toFloat32, type Loaded, type THREE } from './stage';
import { ensureTextDecoder } from './textDecoder';
import { t as tx } from '../../../i18n';
import { reportProblem } from '../../../services/observe';

const MODEL_SRC: Partial<Record<Sex, number>> = {
  male: require('../../../../assets/avatar/avatar_m_native.glb'),
  female: require('../../../../assets/avatar/avatar_f_native.glb'),
};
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

/**
 * 앱의 텍스처 — expo-gl 은 HTMLImage 가 없고 gl.texImage2D · texSubImage2D 에 { localUri } 를 주면 파일을 직접 푼다
 * (expo-gl common/EXGLImageUtils.cpp). 그래서 three 에는 "데이터 텍스처"로 넘겨 그 객체를 그대로 GL 에 보내게 한다
 * (expo-three 와 같은 방식). 크기는 에셋이 알려 준 값 — 파일과 같아야 한다.
 */
async function nativeTexture(T: THREE, mod: number | undefined, color: boolean, spare: string) {
  if (!mod) return null;
  const asset = Asset.fromModule(mod);
  if (!asset.width || !asset.height) return null;
  const t = new T.Texture();
  (t as unknown as { isDataTexture: boolean }).isDataTexture = true;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  const n = parseInt(spare.slice(1), 16);
  const tex: FileTexture = { t, asset, spare: new Uint8Array([n >> 16, (n >> 8) & 255, n & 255, 255]) };
  await refreshTexture(tex);
  fileTextures.push(tex);
  return texSetup(T, t, color);
}

/**
 * 반바지가 새까맣게 나오던 것(2027-01-01 대표 화면, 가상 폰에서 재현).
 * 안드로이드는 텍스처 파일을 앱의 **임시 저장**(cache)에 풀어 두는데, 저장 공간이 모자라거나 폰 정리 기능이 돌면 앱이 켜져 있어도 그 파일을 지운다.
 * 몸(정점)은 메모리에 남아 있지만 텍스처는 3D 화면을 열 때마다 파일에서 다시 읽는다 → 없는 파일을 읽어도 expo-gl 은 오류 없이 빈 그림(검정, 때로는 얼룩)을 올린다.
 * → 3D 화면을 열 때마다 파일이 있는지 보고, 없으면 다시 풀어 둔다. 그래도 안 되면(공간이 없을 때) 검정 대신 한 가지 색(spare)으로 그린다.
 */
interface FileTexture { t: import('three').Texture; asset: Asset; spare: Uint8Array }
const fileTextures: FileTexture[] = [];
async function refreshTexture({ t, asset, spare }: FileTexture) {
  let uri: string | null = null;
  try {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    // file:// 가 아닌 주소(빌드에 박힌 그림 이름)도 expo-gl 은 못 읽는다 — 같이 다시 푼다
    const ready = () => asset.downloaded && !!asset.localUri?.startsWith('file://') && new File(asset.localUri).size > 0;
    await asset.downloadAsync();
    if (!ready()) {
      asset.downloaded = false;
      await asset.downloadAsync();
    }
    if (ready()) uri = asset.localUri;
  } catch { /* 아래에서 한 가지 색으로 */ }
  t.image = uri ? { data: { localUri: uri }, width: asset.width, height: asset.height } : { data: spare, width: 1, height: 1 };
}

let broken = false;
let brokenWhy: string | null = null;

/**
 * 안드로이드 스토어 빌드와 expo-gl (2026-11-15 원인 확인).
 * SDK 58 템플릿은 릴리스 빌드에서 R8(코드 줄이기 · 이름 바꾸기)이 기본으로 켜진다. expo-gl 은 네이티브(C++)에서
 * 자바 `GLContext.flush()` 를 **이름으로** 찾는데(EXGLJniApi.cpp GetMethodID) 지켜 주는 규칙이 없어 이름이 바뀌고,
 * 첫 GL 컨텍스트를 준비하는 순간 앱이 통째로 죽는다(JS 의 try/catch 로 못 잡는다). iOS · Expo Go · 개발 빌드는 해당 없음.
 * 고친 것은 빌드 설정이다 — app.json 의 expo-build-properties(R8 끔 + expo.modules.gl 지키기). 그 설정으로 만든 빌드에는
 * app.json `extra.nativeRev` 2 가 들어 있다(빌드에 묻힌 설정 — 코드 푸시로는 안 바뀐다).
 * → 안드로이드에서 nativeRev 가 2 보다 작은 빌드는 3D 를 아예 띄우지 않는다(죽지 않고 자리 표시만).
 * 네이티브 설정을 또 바꿔야 하면 app.json 의 nativeRev 와 여기 NEED_NATIVE_REV 를 같이 올린다.
 */
const NEED_NATIVE_REV = 2;
type NativeConst = { manifest?: unknown; deviceName?: string; systemVersion?: string; executionEnvironment?: string };
function nativeConst(): NativeConst {
  try {
    return (requireOptionalNativeModule('ExponentConstants') as NativeConst | null) ?? {};
  } catch {
    return {};
  }
}
/** 빌드에 묻힌 app.json 의 extra.nativeRev (코드 푸시를 받아도 그 빌드의 값 그대로) */
function nativeRev(): number {
  try {
    const raw = nativeConst().manifest;
    const cfg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { extra?: { nativeRev?: number } } | null;
    return Number(cfg?.extra?.nativeRev) || 0;
  } catch {
    return 0;
  }
}
const NATIVE_REV = nativeRev();
if (Platform.OS === 'android' && !__DEV__ && nativeConst().executionEnvironment !== 'storeClient' && NATIVE_REV < NEED_NATIVE_REV) {
  broken = true;
  brokenWhy = '이 안드로이드 빌드는 3D 를 그릴 수 없습니다. 새 빌드로 업데이트하면 켜집니다';
}

export const native3D = (sex: Sex) => !broken && MODEL_SEXES.includes(sex) && !!MODEL_SRC[sex];
export function markBroken(e?: unknown) {
  if (!broken && __DEV__) console.warn('[avatar3d] 3D 를 끄고 자리 표시로 그립니다', e);
  if (!broken) {
    brokenWhy = e instanceof Error ? e.message : e == null ? 'unknown' : String(e);
    reportProblem(e ?? 'unknown', 'avatar3d'); // 한 번 켤 때 한 번만 — 그 뒤로는 3D 를 부르지 않는다
  }
  broken = true;
}
/** 3D 를 끈 이유(처음 실패한 오류 메시지) — 없으면 null. MY 탭 아래에 작게 보여 준다(기기 진단용) */
export const avatar3DError = () => brokenWhy;

/**
 * 3D 때문에 앱이 꺼지는 기기를 스스로 알아챈다 (2026-11-15, 안드로이드 내부 테스트에서 로그인 뒤 튕김).
 * GL 쪽에서 죽으면 JS 의 try/catch 로는 못 잡는다 — 다음 실행도 같은 화면에서 또 죽어 앱에 못 들어간다.
 *  · 3D 를 처음 띄우기 직전에 '시도 중' 을 적고, 무사히 그리고 2.5초가 지나면 '정상' 으로 바꾼다.
 *  · 다음 실행에 '시도 중' 이 두 번 연달아 남아 있으면 = 두 번 죽었다 → 이 기기에서는 3D 를 끈다(자리 표시만 보인다).
 *  · 어디까지 갔다 죽었는지(glStage)도 같이 적어 두어, 꺼진 이유 옆에 마지막 단계 · 기기 이름이 나온다.
 *  · 3D 코드를 고치면 GUARD_VER 를, 네이티브 빌드가 바뀌면 nativeRev 를 올린다 — 꺼 둔 기기도 한 번 다시 시도한다.
 * 3D 화면은 glGuard() 가 true 를 준 뒤에만 GLView 를 만든다.
 */
const GUARD_KEY = 'mt-gl-guard';
const STAGE_KEY = 'mt-gl-stage';
// '3' (12/24): 3D 준비 중에 화면을 넘기면 앱 전체가 빈 화면이 되던 것을 고침(safeGL.ts) — 그 일로 강제 종료가 두 번 이어져 꺼진 기기도 한 번 다시 시도
const GUARD_VER = '3';
const GUARD_REV = `${GUARD_VER}-${NATIVE_REV}`;
const GUARD_MSG = '이전 실행에서 3D 를 그리다 앱이 종료되어 이 기기에서는 3D 를 껐습니다';
let guard: Promise<boolean> | null = null;
let stageDone = false;
/** 3D 를 띄우는 단계 기록 — view → context → model → renderer → frame. 무사히 끝난 뒤에는 적지 않는다 */
export async function glStage(stage: string): Promise<void> {
  if (stageDone) return;
  try { await AsyncStorage.setItem(STAGE_KEY, stage); } catch { /* 진단용 — 실패해도 그대로 간다 */ }
}
export function glGuard(): Promise<boolean> {
  if (!guard) {
    guard = (async () => {
      try {
        const [st, rev, nStr] = ((await AsyncStorage.getItem(GUARD_KEY)) ?? '').split(':');
        const same = rev === GUARD_REV;
        const n = same && st === 'trying' ? Number(nStr) || 0 : 0;
        if ((same && st === 'off') || n >= 2) {
          if (st !== 'off') await AsyncStorage.setItem(GUARD_KEY, `off:${GUARD_REV}:${n}`);
          const at = (await AsyncStorage.getItem(STAGE_KEY).catch(() => null)) ?? '?';
          const c = nativeConst();
          markBroken(new Error(tx('{GUARD_MSG} (단계 {at} · {v} · OS {v2} · 빌드 {NATIVE_REV})', { GUARD_MSG, at, v: c.deviceName ?? '?', v2: c.systemVersion ?? '?', NATIVE_REV })));
          return false;
        }
        await AsyncStorage.setItem(GUARD_KEY, `trying:${GUARD_REV}:${n + 1}`);
        await glStage('view');
        return true;
      } catch {
        return true;
      }
    })();
  }
  return guard;
}
let guardSettled = false;
/** 3D 를 한 번 무사히 그렸다 — 조금 뒤에도 살아 있으면 '정상' 으로 적는다 */
export function glGuardOk() {
  if (guardSettled) return;
  guardSettled = true;
  setTimeout(() => {
    stageDone = true;
    AsyncStorage.setItem(GUARD_KEY, `ok:${GUARD_REV}:0`).catch(() => {});
  }, 2500);
}

/**
 * three r163+ 는 `context instanceof WebGLRenderingContext` 면 "WebGL 1 은 지원 안 함" 으로 멈춘다.
 * expo-gl(SDK 57)은 WebGL2 컨텍스트가 스펙대로 WebGLRenderingContext 를 상속해 이 검사에 걸린다 →
 * 렌더러를 만드는 동안만 전역 WebGLRenderingContext 를 치워 둔다(three 는 생성자에서만 이 이름을 본다).
 * 진짜 WebGL1(GLES 2) 기기는 supportsWebGL2 로 먼저 걸러 2D 로 보낸다.
 */
function makeRenderer(T: THREE, gl: ExpoWebGLRenderingContext, canvas: HTMLCanvasElement) {
  if ((gl as unknown as { supportsWebGL2?: boolean }).supportsWebGL2 === false) {
    throw new Error('GLES 3 미지원 기기');
  }
  const g = globalThis as unknown as { WebGLRenderingContext?: unknown };
  const saved = g.WebGLRenderingContext;
  g.WebGLRenderingContext = undefined;
  try {
    return new T.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: false, alpha: true });
  } finally {
    g.WebGLRenderingContext = saved;
  }
}

// three 는 처음 3D 를 그릴 때 불러온다(앱 시작을 늦추지 않게)
const three = (): THREE => require('three');

const models = new Map<Sex, Promise<Loaded>>();

/**
 * 양자화(Int16 · Int8 정규화) 정점을 한 번만 Float32 로 펴 둔다 (2026-12-03 '3D 2초 버퍼').
 * three 는 WebGL2 에서 모프 10개를 텍스처로 묶을 때 정점마다 getX/getY/getZ 를 부르는데, 정규화 속성은 부를 때마다
 * 나눗셈(denormalize)을 한다 — 몸 1.9만 정점 × 모프 10 × 위치 · 노멀 = 백만 번 넘게. 이 일을 **3D 화면을 열 때마다**
 * (GL 뷰 = 렌더러가 새로 생길 때마다) 다시 했다. 미리 Float32 로 바꿔 두면 그냥 배열 읽기가 된다.
 * 값은 getX 가 돌려주던 것과 똑같아 그려지는 몸은 같다. 메모리는 정점 데이터만큼 늘어난다(약 3MB).
 */
function dequantize(T: THREE, root: import('three').Object3D) {
  // 정점마다 getX 를 부르던 것을 배열을 바로 읽게 바꿨다(12/21, stage.toFloat32 — 값은 비트까지 같다): 앱을 켤 때마다 125만 번 부르던 함수 호출이 없어진다
  const flat = (a: import('three').BufferAttribute | import('three').InterleavedBufferAttribute) => toFloat32(T, a);
  root.traverse((o) => {
    const g = (o as import('three').Mesh).geometry as import('three').BufferGeometry | undefined;
    if (!g) return;
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name);
      if (a) g.setAttribute(name, flat(a));
    }
    const morphs = g.morphAttributes as Record<string, Parameters<typeof flat>[0][]>;
    for (const name of Object.keys(morphs)) {
      morphs[name] = morphs[name].map((a) => flat(a));
    }
  });
}

/** 3D 가 뜨기까지 걸린 시간(초, 단계별) — 관리자 MY 탭에 작게 보인다. 폰마다 어디서 느린지 재려고 둔다 */
let lastTiming: string | null = null;
export const avatar3DTiming = () => lastTiming;
/** 모델을 읽는 단계별 시간(앱 실행당 한 번) — 위 줄 끝에 붙는다 */
let modelTiming = '';
const sec = (a: number, b: number) => ((b - a) / 1000).toFixed(2);

export function loadModel(sex: Sex): Promise<Loaded> {
  let p = models.get(sex);
  if (!p) {
    p = (async () => {
      ensureTextDecoder();
      const T = three();
      const { GLTFLoader } = require('three/examples/jsm/loaders/GLTFLoader.js') as typeof import('three/examples/jsm/loaders/GLTFLoader.js');
      const t0 = Date.now();
      const asset = Asset.fromModule(MODEL_SRC[sex]!);
      await asset.downloadAsync();
      // 네이티브 모듈은 쓸 때 불러온다 — 이 모듈이 없는 옛 빌드에서도 앱이 켜지게(그때는 2D)
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      const buf = await new File(asset.localUri ?? asset.uri).arrayBuffer();
      const tRead = Date.now();
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      const tParse = Date.now();
      dequantize(T, gltf.scene);
      const tFlat = Date.now();
      const src = TEX_SRC[sex] ?? {};
      const [normal, ao, cloth] = await Promise.all([
        nativeTexture(T, src.normal, false, '#8080FF'), nativeTexture(T, src.ao, false, '#FFFFFF'), nativeTexture(T, src.cloth, true, CLOTH_COLOR),
      ]);
      const out = prepareModel(T, gltf.scene, { normal, ao, cloth });
      modelTiming = `읽기 ${sec(t0, tRead)} · 파싱 ${sec(tRead, tParse)} · 펴기 ${sec(tParse, tFlat)} · 텍스처 ${sec(tFlat, Date.now())}`; // i18n-skip — 관리자 진단
      return out;
    })();
    p.catch(() => models.delete(sex));
    models.set(sex, p);
  }
  return p;
}

export interface NativeView {
  setCoord(c: Coord, ms?: number, shape?: Shape): void;
  setYaw(y: number): void;
  grab(): void;
  drag(dx: number): void;
  release(): void;
  /** 한 번 다시 그린다 — 탭을 갔다 오면 안드로이드가 그려 둔 화면을 비워 정지 아바타가 빈칸으로 남던 것(12/11 녹화) */
  redraw(): void;
  dispose(): void;
}

/** GLView 의 컨텍스트에 몸을 그린다 */
export async function attach(
  gl: ExpoWebGLRenderingContext,
  opts: {
    sex: Sex; coord: Coord; shape?: Shape; yaw?: number; intro?: boolean; onYaw?: (y: number) => void; breathe?: boolean; mountedAt?: number;
    /** 모프를 CPU 에서 섞어 올린다(stage.Baked) — 몸이 가끔만 바뀌는 화면. 화면을 열 때마다 모프 텍스처 6MB 를 다시 만들지 않는다 */
    bake?: boolean;
    /** 첫 그림이 화면에 실제로 나온 뒤 한 번 */
    onFirst?: () => void;
  },
): Promise<NativeView> {
  const t0 = Date.now();
  await glStage('context');
  const m = await loadModel(opts.sex);
  await Promise.all(fileTextures.map(refreshTexture));
  const tModel = Date.now();
  const { T } = m;
  await glStage('model');
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  // three 는 캔버스 객체를 기대한다 — 크기 · 이벤트 자리만 있으면 된다
  const canvas = {
    width: w, height: h, clientWidth: w, clientHeight: h, style: {},
    addEventListener: () => {}, removeEventListener: () => {}, getContext: () => gl,
  } as unknown as HTMLCanvasElement;
  const r = makeRenderer(T, gl, canvas);
  styleRenderer(T, r, getThemeMode() === 'light');
  r.setPixelRatio(1);
  r.setSize(w, h, false);
  const st = buildStage(m, w / h, { bake: opts.bake });
  await glStage('renderer');
  const tRenderer = Date.now();
  let dead = false;
  let first = true;
  const drv = makeDriver(st, morphFor(opts.sex, opts.coord, opts.shape), {
    draw: () => {
      if (dead) return;
      const tDraw = first ? Date.now() : 0;
      r.render(st.scene, st.camera);
      gl.endFrameEXP();
      if (first) {
        first = false;
        const s = sec;
        const now = Date.now();
        lastTiming = tx('{s}초 (모델 {s2} · 렌더러 {s3} · 첫 그림 {s4})', { s: s(t0, now), s2: s(t0, tModel), s3: s(tModel, tRenderer), s4: s(tRenderer, now) });
        // 화면이 생긴 뒤 GL 화면을 받기까지(위 숫자에 안 잡히던 앞 구간, 12/11)
        if (opts.mountedAt) lastTiming += ` · GL 화면 준비 ${s(opts.mountedAt, t0)}`; // i18n-skip — 관리자 진단
        // 첫 그림 안에서 그리기(셰이더 컴파일 · 버퍼 올리기)만 따로 + 모델 단계별(12/21)
        lastTiming += ` · 첫 렌더 ${s(tDraw, now)}${st.baked ? ' · 굽기' : ' · GPU 모프'}`; // i18n-skip — 관리자 진단
        if (modelTiming) lastTiming += ` · [${modelTiming}]`;
        // 그리기 명령은 줄에 쌓여 따로 처리된다 — 여기까지 왔어도 화면에는 아직이다(가상 폰에서 0.3~0.4초 뒤).
        // 답을 돌려받는 호출은 앞의 일이 다 끝나야 돌아온다. 그걸 기다렸다가 알려야 자리 표시를 너무 일찍 치우지 않는다(12/25)
        gl.getError();
        opts.onFirst?.();
      }
    },
    yaw: opts.yaw, intro: opts.intro, onYaw: opts.onYaw, breathe: opts.breathe,
  });
  drv.kick();
  void glStage('frame');
  return {
    setCoord: (c, ms = 600, shape) => drv.setMorph(morphFor(opts.sex, c, shape), ms),
    setYaw: (y) => drv.setYaw(y),
    grab: () => drv.grab(),
    drag: (dx) => drv.drag(dx),
    release: () => drv.release(),
    redraw: () => drv.kick(),
    dispose() {
      dead = true;
      drv.dispose();
      r.dispose();
    },
  };
}
