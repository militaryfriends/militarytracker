/**
 * 사진으로 내 몸 맞추기 — 웹에서 사진 속 사람 윤곽 따기.
 *
 * 사진은 **이 브라우저 안에서만** 처리한다. 서버로 보내지 않고 저장하지도 않는다.
 * 내려받는 것은 모델 두 개와 그 실행 코드뿐이다(MediaPipe, Apache-2.0).
 *   · 실행 코드: jsDelivr 의 @mediapipe/tasks-vision (버전 고정)
 *   · 분리 모델: selfie_multiclass_256x256 · 자세 모델: pose_landmarker_full (Google 저장소, 버전 1 고정)
 * 지금은 관리자 시험판이라 밖에서 받아 온다. 모두에게 열기 전에 우리 호스팅으로 옮긴다(docs/claude-handoff.md).
 *
 * 순서: 자세 점(발끝 · 어깨 · 손목)으로 사진을 거르고 사람 범위를 정한다 → 사진 전체에서 사람 자리를 찾는다 →
 * 그 자리만 정사각형으로 잘라 다시 분리한다. 모델 입력이 256px 이라 한 번만 돌리면 멀리서 찍은 사진에서 사람이 100px 도 안 된다.
 * 자세 점을 못 찾으면(드물다) 분리만으로 간다 — 그때는 발밑 얼룩을 못 걸러 맞춤 판정이 '안 맞음'으로 나올 수 있다.
 */
import type { Mask } from '../../utils/photoFit/features';
import { cleanMask, maskBounds, touchesEdge } from '../../utils/photoFit/photoMask';
import { clipConf, readPose, type Lm, type PoseRead } from '../../utils/photoFit/pose';
import type { PhotoKind, Segmented } from './types';
import { t } from '../../i18n';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const POSE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';

/** 사진 전체를 볼 때의 긴 변 · 잘라낸 사람 그림의 한 변(px) */
const FULL_MAX = 1024;
/** 들고 있는 원본의 긴 변 한도 — 사람만 잘라 512px 로 다시 보므로 이 정도면 남는다 */
const SRC_MAX = 2048;
const CROP = 512;
/** 사람 네모 둘레에 두는 여백(네모 대비) */
const PAD = 1.14;

interface MPMaskLike { width: number; height: number; getAsFloat32Array: () => Float32Array }
interface SegmenterLike { segment: (img: HTMLCanvasElement) => { confidenceMasks?: MPMaskLike[]; close?: () => void } }

interface PoserLike { detect: (img: HTMLCanvasElement) => { landmarks?: { x: number; y: number; visibility?: number }[][] } }
interface Models { seg: SegmenterLike; pose: PoserLike }

let models: Promise<Models> | null = null;
function loadModels(): Promise<Models> {
  if (!models) {
    models = (async () => {
      // 번들러가 주소를 풀려 들지 않게 실행 때 가져온다
      const load = new Function('u', 'return import(u)') as (u: string) => Promise<Record<string, any>>;
      const vision = await load(`${VISION}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${VISION}/wasm`);
      // CPU: 기기 · 브라우저마다 결과가 같고, 작은 모델이라 충분히 빠르다
      const [seg, pose] = await Promise.all([
        vision.ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
          runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
        }),
        vision.PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: POSE_MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1,
        }),
      ]);
      return { seg, pose } as Models;
    })();
    models.catch(() => { models = null; });
  }
  return models;
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};

/** selfie_multiclass 의 갈래: 0 배경 · 1 머리카락 · 2 몸 피부 · 3 얼굴 피부 · 4 옷 · 5 그 밖(소지품) */
const CLASS_CLOTHES = 4;

/** 사람일 확률(= 1 − 배경일 확률) · 옷일 확률 */
function personConf(seg: SegmenterLike, img: HTMLCanvasElement, wantCloth = false): { conf: Float32Array; cloth: Float32Array | null; w: number; h: number } {
  const res = seg.segment(img);
  const bg = res.confidenceMasks?.[0];
  if (!bg) { res.close?.(); throw new Error('사진을 읽지 못했어요. 다른 사진으로 해 보세요.'); }
  const src = bg.getAsFloat32Array();
  const conf = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) conf[i] = 1 - src[i];
  const cm = wantCloth ? res.confidenceMasks?.[CLASS_CLOTHES] : undefined;
  const cloth = cm && cm.width === bg.width && cm.height === bg.height ? new Float32Array(cm.getAsFloat32Array()) : null;
  const out = { conf, cloth, w: bg.width, h: bg.height };
  res.close?.();
  return out;
}

/** 사진을 캔버스로 — 긴 변 SRC_MAX 까지만(휴대폰의 4,800만 화소 사진은 그대로 올리면 캔버스 한도를 넘는다) */
async function decode(photo: Blob): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap | HTMLImageElement;
  let url = '';
  try {
    try {
      // 휴대폰 사진의 회전 정보를 적용해서 읽는다
      bmp = await createImageBitmap(photo, { imageOrientation: 'from-image' });
    } catch {
      // 옵션을 모르는 브라우저 — <img> 로 읽는다(요즘 브라우저는 회전 정보를 알아서 적용한다)
      url = URL.createObjectURL(photo);
      const img = new Image();
      await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('decode')); img.src = url; });
      bmp = img;
    }
  } catch {
    if (url) URL.revokeObjectURL(url);
    throw new Error('사진 파일을 열지 못했어요. JPG · PNG 사진으로 해 보세요.');
  }
  const w0 = bmp instanceof HTMLImageElement ? bmp.naturalWidth : bmp.width, h0 = bmp instanceof HTMLImageElement ? bmp.naturalHeight : bmp.height;
  const q = Math.min(1, SRC_MAX / Math.max(w0, h0));
  const full = canvasOf(Math.max(1, Math.round(w0 * q)), Math.max(1, Math.round(h0 * q)));
  const g = full.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, full.width, full.height);
  if (bmp instanceof HTMLImageElement) URL.revokeObjectURL(url); else bmp.close();
  // 사진 전체를 볼 때 줄이는 배율
  (full as HTMLCanvasElement & { _k?: number })._k = Math.min(1, FULL_MAX / Math.max(full.width, full.height));
  return full;
}

const WHO: Record<PhotoKind, string> = { front: '정면', side: '옆' };

export async function segment(photo: Blob, kind: PhotoKind): Promise<Segmented> {
  const [{ seg, pose }, src] = await Promise.all([loadModels(), decode(photo)]);
  const k = (src as HTMLCanvasElement & { _k?: number })._k ?? 1;
  const small = canvasOf(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
  small.getContext('2d')!.drawImage(src, 0, 0, small.width, small.height);

  // 0) 자세 점 — 원본 픽셀 좌표로
  let read: PoseRead | null = null;
  try {
    const lm = pose.detect(small).landmarks?.[0];
    if (lm) read = readPose(kind, lm.map((p): Lm => ({ x: p.x * src.width, y: p.y * src.height, v: p.visibility ?? 0 })));
  } catch {
    read = null;
  }
  if (read?.error) throw new Error(read.error);

  // 1) 사진 전체에서 사람 자리
  const a = personConf(seg, small);
  const sx = src.width / a.w, sy = src.height / a.h;
  if (read) clipConf(a.conf, a.w, a.h, { left: read.clip.left / sx, right: read.clip.right / sx, bottom: read.clip.bottom / sy });
  const first = cleanMask(a.conf, a.w, a.h);
  const box = maskBounds(first);
  if (!box || (box.y1 - box.y0) < a.h * 0.25) {
    throw new Error(t('{WHO} 사진에서 사람을 찾지 못했어요. 머리부터 발끝까지 나오게, 조금 더 가까이에서 찍어 주세요.', { WHO: WHO[kind] }));
  }
  // 서 있는 사람은 세로로 길다 — 가로가 더 길면 사진이 누웠거나 서 있는 자세가 아니다
  if ((box.x1 - box.x0) * sx > (box.y1 - box.y0) * sy * 1.15) {
    throw new Error(t('{WHO} 사진 속 몸이 옆으로 누워 있어요. 똑바로 서서, 세로로 찍은 사진을 넣어 주세요.', { WHO: WHO[kind] }));
  }
  const edge = touchesEdge(first);
  // 자세 점으로 아래를 잘랐으면 잘린 선이 그림 끝일 수 있다 — 그때는 발끝 점이 그림 안에 있는지로 본다
  const feetCut = read ? read.clip.bottom >= src.height : edge.bottom;
  if (edge.top || feetCut) {
    throw new Error(t('{WHO} 사진에서 {v}가 잘렸어요. 머리부터 발끝까지 다 나오게 찍어 주세요.', { WHO: WHO[kind], v: edge.top ? '머리' : '발' }));
  }

  // 2) 사람 자리만 정사각형으로 잘라 다시 — 원본에서 자른다
  const bw = (box.x1 - box.x0) * sx, bh = (box.y1 - box.y0) * sy;
  const side = Math.max(bw, bh) * PAD;
  const cx = ((box.x0 + box.x1) / 2) * sx, cy = ((box.y0 + box.y1) / 2) * sy;
  const crop = canvasOf(CROP, CROP);
  const g = crop.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, CROP, CROP);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, CROP, CROP);
  const b = personConf(seg, crop, true);
  if (read) {
    // 원본 픽셀 → 잘라낸 그림의 칸
    const q = b.w / side, ox = cx - side / 2, oy = cy - side / 2;
    clipConf(b.conf, b.w, b.h, { left: (read.clip.left - ox) * q, right: (read.clip.right - ox) * q, bottom: (read.clip.bottom - oy) * (b.h / side) });
  }
  const mask = cleanMask(b.conf, b.w, b.h);
  if (!maskBounds(mask)) throw new Error(t('{WHO} 사진에서 사람을 찾지 못했어요.', { WHO: WHO[kind] }));

  const blob = await new Promise<Blob | null>((ok) => crop.toBlob(ok, 'image/jpeg', 0.85));
  return {
    mask, cropUrl: blob ? URL.createObjectURL(blob) : '', pose: !!read, hint: read?.hint,
    ...(b.cloth ? { cloth: { w: b.w, h: b.h, a: b.cloth } } : {}),
  };
}

/** 마스크의 경계(0.5 를 지나는 칸)를 색으로 칠한다 */
function strokeMask(g: CanvasRenderingContext2D, m: Mask, size: number, rgb: [number, number, number], thick: number) {
  const img = g.getImageData(0, 0, size, size);
  const at = (x: number, y: number) => {
    const mx = Math.min(m.w - 1, Math.max(0, Math.floor((x / size) * m.w)));
    const my = Math.min(m.h - 1, Math.max(0, Math.floor((y / size) * m.h)));
    return m.a[my * m.w + mx] >= 0.5;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const on = at(x, y);
    if (on === at(x + thick, y) && on === at(x, y + thick) && on === at(x - thick, y) && on === at(x, y - thick)) continue;
    const i = (y * size + x) * 4;
    img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

export async function overlay(seg: Segmented, model?: Mask | null): Promise<string> {
  const c = canvasOf(CROP, CROP);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  if (seg.cropUrl) {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('그림을 그리지 못했어요.')); img.src = seg.cropUrl; });
    g.drawImage(img, 0, 0, CROP, CROP);
  }
  // 사진에서 읽은 윤곽 = 흰 선, 맞춘 3D 몸 = 빨간 선
  strokeMask(g, seg.mask, CROP, [255, 255, 255], 1);
  if (model) strokeMask(g, model, CROP, [255, 59, 48], 1);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  return blob ? URL.createObjectURL(blob) : '';
}

