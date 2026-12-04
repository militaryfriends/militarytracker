import type { Mask } from '../../utils/photoFit/features';
import type { FitMesh } from '../../utils/photoFit/mesh';
import type { Sex } from '../../utils/bodyComp';
import type { PoseHint } from '../../utils/photoFit/pose';

export type PhotoKind = 'front' | 'side';

/** 사진 한 장에서 따낸 것 — 사진 자체는 기기 밖으로 나가지 않고, 저장하지도 않는다 */
export interface Segmented {
  mask: Mask;
  /** 옷이 덮은 곳(마스크와 같은 크기, 0~1) — 분리 모델이 가려 주면 */
  cloth?: Mask;
  /** 화면에 보여 줄 잘라낸 사진(메모리 안의 주소 — 화면을 떠나면 버린다) */
  cropUrl: string;
  /** 자세 점을 찾아 사람 범위를 잘랐는가 — 못 찾았으면 발밑 얼룩을 못 걸렀을 수 있다 */
  pose: boolean;
  /** 멈추지는 않고 알려 줄 것(몸이 돌아감 · 옆 사진에서 팔을 내림) */
  hint?: PoseHint;
}

export interface PhotoFitApi {
  /** 이 기기에서 쓸 수 있는가(지금은 웹만) */
  available: boolean;
  /** 사진 고르기(파일 선택 창) — 취소하면 null */
  pickPhoto: () => Promise<Blob | null>;
  /** 사진 → 사람 윤곽. 사람을 못 찾거나 머리 · 발이 잘렸으면 이유를 담아 던진다 */
  segment: (photo: Blob, kind: PhotoKind) => Promise<Segmented>;
  /** 맞춤용 3D 몸(성별마다 한 번 읽는다) */
  loadMesh: (sex: Sex) => Promise<FitMesh>;
  /** 잘라낸 사진 위에 윤곽선을 그린 그림 주소 — lines: 맞춘 3D 몸의 윤곽(같은 크기 마스크) */
  overlay: (seg: Segmented, model?: Mask | null) => Promise<string>;
  /** 만든 그림 주소 버리기 */
  release: (url: string) => void;
}
