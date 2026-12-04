/**
 * 사진으로 내 몸 맞추기 — 마스크 두 장(정면 · 옆) → 저장할 체형(막대 값) + 허리 추정.
 *
 * 두 번 푼다.
 *  1) 자유 풀이: 살 · 근육까지 사진에 맞춘다 → 사진 속 몸의 허리둘레 추정("허리 약 N cm"). 숫자를 바꾸지 않는다 —
 *     사용자가 확인하고 '내 몸 다시 계산'에 넣었을 때만 엔진이 다시 계산한다.
 *  2) 묶은 풀이: 살 · 근육은 엔진 좌표에 묶고 배 · 하체 · 골반만 푼다 → 3D 그림의 체형 축(profile.bodyShape).
 *     어깨 · 근육 분포는 사진으로 풀지 않는다(막대로 직접) — 지금 저장값 그대로 두고 맞춘다.
 * 체지방 · 칼로리 · 기간은 여기서 정하지 않는다(CLAUDE.md: 숫자는 엔진만).
 */
import type { Coord, Sex } from '../bodyComp';
import { xlFor } from '../../components/body/avatar3d/morph';
import type { BodyShape } from '../../types';
import { frontAnchors, photoProfile, type ClothMode, type Mask, type PhotoProfile } from './features';
import { posed, type FitMesh } from './mesh';
import { fit, morphOf, type FitParams } from './solve';
import { waistCm } from './waist';

export type FitQuality = 'good' | 'fair' | 'poor';

export interface PhotoFitResult {
  /** 저장 모양(내 몸 맞추기 막대 값) — 어깨 · 근육 분포는 받은 값 그대로 */
  shape: Required<BodyShape>;
  /** 사진 속 몸의 허리둘레 추정(cm, 반올림 전). quality 가 poor 면 쓰지 않는다 */
  waistCm: number;
  quality: FitQuality;
  /** 맞춘 뒤 남은 차이(키 대비 %, 자유 풀이) */
  rmsPct: number;
  /** 사진 속 몸이 계산된 몸보다 살이 많아(+) · 적어(−) 보이는 정도(살 좌표 칸) */
  fatGap: number;
  /** 살이 적은 몸이라 배 · 하체 축을 그대로 둔 경우 */
  leanKept: boolean;
  /** 옷을 어떻게 다뤘나 — partial: 옷이 덮은 곳은 덜 반영 / full: 옷 위로 그대로 읽음(헐렁하면 그만큼 크게 나온다) */
  cloth: ClothMode;
  /** 그리기 확인용 — 묶은 풀이 값(카메라 포함) */
  pinned: FitParams;
  free: FitParams;
  profile: PhotoProfile;
}

/** 남은 차이 기준(키 대비 %) — 합성 검증에서 윤곽 0.5cm 흔들림이 약 0.5, 1cm 가 약 0.9 */
const RMS_GOOD = 0.7;
const RMS_FAIR = 1.3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const snap = (v: number) => Math.round(v * 20) / 20;
/** 막대 범위(app/project/fit.tsx GROUPS 의 양 끝) */
const RANGE = { belly: [-0.4, 1], lower: [-0.4, 1], pelvis: [-0.8, 0.8] } as const;
/** 살 좌표가 이보다 낮으면 배 · 하체 축이 거의 안 먹는다(shapeAt 의 fat 배율 0.2 미만) — 풀어도 값이 불안정해 그대로 둔다 */
const LEAN_F = 1.4;

/** 옆 사진 자리에 정면 사진이 들어왔는지 — 벌린 다리와 떼어 든 팔이 둘 다 보이면 정면이다 */
export function looksFront(m: Mask): boolean {
  const an = frontAnchors(m);
  return an.crotch !== undefined && an.pit !== undefined;
}

export function runPhotoFit(mesh: FitMesh, input: {
  sex: Sex;
  /** 엔진이 정한 지금 몸 좌표 · 체지방률 */
  coord: Coord;
  bfPct: number;
  heightCm: number;
  front: Mask;
  side: Mask;
  /** 지금 저장된 체형 — 어깨 · 근육 분포를 그대로 두고 맞춘다 */
  stored?: BodyShape | null;
  /** 옷이 덮은 곳(마스크와 같은 크기) — 분리 모델이 옷과 살을 가려 줄 때 */
  clothFront?: Mask | null;
  clothSide?: Mask | null;
}): PhotoFitResult {
  if (looksFront(input.side)) throw new Error('옆 사진 자리에 정면 사진이 들어간 것 같아요. 몸을 옆으로 돌려 찍은 사진을 넣어 주세요.');
  const profile = photoProfile(input.front, input.side, { front: input.clothFront, side: input.clothSide });
  const extra = { shoulder: input.stored?.shoulder ?? 0, musBias: input.stored?.musBias ?? 0 };

  const free = fit(mesh, profile, { extra });
  const waist = waistCm(mesh, posed(mesh, morphOf(mesh, free.params, extra)), input.heightCm);
  const quality: FitQuality = free.rmsPct <= RMS_GOOD ? 'good' : free.rmsPct <= RMS_FAIR ? 'fair' : 'poor';

  // 그림은 엔진 좌표의 몸 위에 얹는다 — 지도 끝(5)을 넘는 체지방은 고도 체지방 축으로
  const f = clamp(input.coord.f, 1, 5);
  const fPinned = f >= 5 ? 5 + xlFor(input.sex, input.bfPct) : f;
  const m = clamp(input.coord.m, 1, 5);
  const lean = f < LEAN_F;
  const pinned = fit(mesh, profile, {
    extra,
    fixed: { f: fPinned, m, ...(lean ? { belly: 0, lower: 0 } : {}) },
    starts: [{ ...free.params, f: fPinned, m }, {}],
  });

  // 그려진 값 → 저장값: 배 · 하체는 살이 빠지면 같이 줄게 저장한다(shapeAt 이 fat 배율을 곱한다)
  const fat = clamp((f - 1) / 2, 0, 1);
  const store = (k: 'belly' | 'lower', drawn: number) =>
    lean ? snap(input.stored?.[k] ?? 0) : snap(clamp(drawn / fat, RANGE[k][0], RANGE[k][1]));
  return {
    shape: {
      belly: store('belly', pinned.params.belly),
      lower: store('lower', pinned.params.lower),
      pelvis: snap(clamp(pinned.params.pelvis, RANGE.pelvis[0], RANGE.pelvis[1])),
      shoulder: extra.shoulder,
      musBias: extra.musBias,
    },
    waistCm: waist,
    quality,
    rmsPct: free.rmsPct,
    fatGap: free.params.f - fPinned,
    leanKept: lean,
    cloth: profile.cloth,
    pinned: pinned.params,
    free: free.params,
    profile,
  };
}
