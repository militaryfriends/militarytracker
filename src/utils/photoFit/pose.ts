import { t } from '../../i18n';
/**
 * 자세 점(MediaPipe Pose Landmarker, 33점)으로 사진을 미리 거르고, 사람이 있을 수 있는 범위를 정한다.
 *
 * 분리 모델은 발밑 바닥이나 그림자를 사람으로 칠할 때가 있다. 그러면 '바닥' 높이가 틀려 온몸의 비율이 어긋난다.
 * 자세 점의 발끝 높이는 그런 얼룩에 흔들리지 않으니, 그 아래 · 몸 바깥을 잘라 낸다(머리 위는 자르지 않는다 — 머리카락).
 * 멈추는 것은 머리 · 발이 안 보일 때뿐이다. 돌아선 정도 · 내린 팔은 **귀띔(hint)** 으로만 돌려준다 —
 * 자세 점은 사진마다 흔들려서(합성 그림 60장 중 5장에서 똑바로 선 정면을 '돌아섰다'고 읽었다) 이것만으로 사진을 막지 않는다.
 * 정면 · 옆이 뒤바뀐 사진은 윤곽에서 따로 걸러진다(features.ts checkFront · run.ts looksFront).
 */
export interface Lm { x: number; y: number; /** 보이는 정도 0~1 */ v: number }

const I = { nose: 0, lSh: 11, rSh: 12, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32 } as const;
const FEET = [I.lAnk, I.rAnk, I.lHeel, I.rHeel, I.lFoot, I.rFoot];

/** 어깨 너비 ÷ 몸통 길이(어깨~골반) — 정면이면 약 0.65, 완전히 옆이면 0.2 안팎 */
const FRONT_MIN = 0.45;
const SIDE_MAX = 0.4;

export type PoseHint = 'turned' | 'armsDown';
export const HINT_TEXT: Record<'front' | 'side', Partial<Record<PoseHint, string>>> = {
  front: { turned: '몸이 조금 돌아간 것 같아요. 결과가 어긋나면 카메라를 똑바로 보고 다시 찍어 주세요.' },
  side: {
    turned: '완전한 옆모습이 아닌 것 같아요. 결과가 어긋나면 어깨 한쪽만 보이게 서서 다시 찍어 주세요.',
    armsDown: '두 팔을 앞으로 나란히 들면 몸 두께를 더 잘 읽어요.',
  },
};

export interface PoseRead {
  /** 다시 찍어야 하는 이유(있으면 멈춘다) — 머리 · 발이 안 보일 때만 */
  error?: string;
  /** 멈추지는 않고 알려 줄 것 */
  hint?: PoseHint;
  /** 사람이 있을 수 있는 범위(픽셀) — 이 밖의 마스크는 지운다 */
  clip: { left: number; right: number; bottom: number };
  /** 사진 속 사람 키 어림(px) */
  heightPx: number;
}

export function readPose(kind: 'front' | 'side', lm: readonly Lm[]): PoseRead | null {
  if (lm.length < 33) return null;
  const who = kind === 'front' ? '정면' : '옆';
  const feet = FEET.map((i) => lm[i]).filter((p) => p.v >= 0.3);
  const nose = lm[I.nose];
  const none: PoseRead['clip'] = { left: -Infinity, right: Infinity, bottom: Infinity };
  if (nose.v < 0.5 || feet.length < 2) {
    return { error: t('{who} 사진에서 {v}이 잘 보이지 않아요. 머리부터 발끝까지 다 나오게 찍어 주세요.', { who, v: nose.v < 0.5 ? '얼굴' : '발' }), clip: none, heightPx: 0 };
  }
  const feetY = Math.max(...feet.map((p) => p.y));
  // 코에서 발끝까지는 키의 약 90%
  const H = (feetY - nose.y) / 0.9;
  if (!(H > 0)) return null;
  const mid = (a: number, b: number) => ({ x: (lm[a].x + lm[b].x) / 2, y: (lm[a].y + lm[b].y) / 2 });
  const sh = mid(I.lSh, I.rSh), hip = mid(I.lHip, I.rHip);
  const torso = Math.abs(hip.y - sh.y);
  const seen = lm.filter((p) => p.v >= 0.3);
  const clip = {
    left: Math.min(...seen.map((p) => p.x)) - 0.12 * H,
    right: Math.max(...seen.map((p) => p.x)) + 0.12 * H,
    bottom: feetY + 0.045 * H,
  };
  const out: PoseRead = { clip, heightPx: H };
  if (torso > 0.1 * H) {
    const turn = Math.abs(lm[I.lSh].x - lm[I.rSh].x) / torso;
    if (kind === 'front' ? turn < FRONT_MIN : turn > SIDE_MAX) out.hint = 'turned';
    else if (kind === 'side') {
      const wr = [lm[I.lWr], lm[I.rWr]].filter((p) => p.v >= 0.5);
      // 팔을 내리면 손목이 골반 높이까지 온다(어깨에서 몸통 길이만큼 아래)
      if (wr.length && Math.min(...wr.map((p) => p.y)) > sh.y + 0.45 * torso) out.hint = 'armsDown';
    }
  }
  return out;
}

/** 범위 밖의 '사람일 확률'을 0 으로 — clip 은 그림(w×h)의 칸 단위 */
export function clipConf(conf: Float32Array, w: number, h: number, clip: PoseRead['clip']): void {
  const x0 = Math.max(0, Math.ceil(clip.left)), x1 = Math.min(w, Math.floor(clip.right) + 1), y1 = Math.min(h, Math.floor(clip.bottom) + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (y >= y1) { conf.fill(0, row, row + w); continue; }
    if (x0 > 0) conf.fill(0, row, row + Math.min(w, x0));
    if (x1 < w) conf.fill(0, row + Math.max(0, x1), row + w);
  }
}
