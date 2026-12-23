/**
 * 앱 ↔ 웹뷰(사진으로 내 몸 맞추기) 사이에 오가는 것.
 * 앱 → 웹뷰: 페이지가 뜨기 전에 `window.__MT_PF` 에 넣어 준다(주소에 싣지 않는다 — 몸 정보가 서버 기록에 남지 않게).
 * 웹뷰 → 앱: `window.ReactNativeWebView.postMessage(JSON)`.
 * 사진은 웹뷰 안에서만 처리되고 앱 · 서버로 나오지 않는다. 나오는 것은 체형 축 값과 허리 어림뿐이다.
 */
import type { Coord, Sex } from '../../utils/bodyComp';
import type { BodyShape } from '../../types';

/** 웹뷰가 여는 주소 — 운영 웹(Firebase Hosting) */
export const PHOTO_FIT_URL = 'https://military-tracker-96bdd.web.app/embed/photo-fit';

export interface PhotoFitParams {
  sex: Sex;
  cell: string;
  coord: Coord;
  bfPct: number;
  heightCm: number;
  stored: BodyShape | null;
  waistSaved: number | null;
  theme: 'dark' | 'light';
  /** 앱에서 고른 언어(2026-12-05 다국어) — 웹뷰는 기기 언어가 아니라 이 값으로 그린다 */
  lang?: 'ko' | 'en' | 'ja' | 'zh';
}

export type PhotoFitMessage =
  | { type: 'save'; shape: Required<BodyShape> }
  | { type: 'recalc'; waistCm: number }
  | { type: 'back' };

export interface PhotoFitHostProps {
  params: PhotoFitParams;
  onMessage: (m: PhotoFitMessage) => void;
}

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

/** 웹뷰가 보낸 글자 → 메시지. 모양이 다르면 null(웹 페이지가 보낸 값을 그대로 믿지 않는다) */
export function parsePhotoFitMessage(raw: string): PhotoFitMessage | null {
  let o: any;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  if (o.type === 'back') return { type: 'back' };
  if (o.type === 'recalc') {
    const w = num(o.waistCm, 40, 200);
    return w === null ? null : { type: 'recalc', waistCm: Math.round(w) };
  }
  if (o.type === 'save' && o.shape && typeof o.shape === 'object') {
    const belly = num(o.shape.belly, -0.5, 1), lower = num(o.shape.lower, -0.5, 1), musBias = num(o.shape.musBias, -1, 1);
    const shoulder = num(o.shape.shoulder, -1, 1), pelvis = num(o.shape.pelvis, -1, 1);
    if (belly === null || lower === null || musBias === null || shoulder === null || pelvis === null) return null;
    return { type: 'save', shape: { belly, lower, musBias, shoulder, pelvis } };
  }
  return null;
}
