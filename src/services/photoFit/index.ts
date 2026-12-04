/** 앱(iOS · Android)에서는 아직 없다 — 웹 관리자 시험판만(index.web.ts). */
import type { PhotoFitApi } from './types';

const no = () => Promise.reject(new Error('이 기기에서는 아직 쓸 수 없어요.'));
export const photoFit: PhotoFitApi = {
  available: false,
  pickPhoto: () => Promise.resolve(null),
  segment: no,
  loadMesh: no,
  overlay: no,
  release: () => {},
};
export type { PhotoFitApi, PhotoKind, Segmented } from './types';
