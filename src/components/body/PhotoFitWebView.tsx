/** 웹에서는 쓰지 않는다(웹은 화면이 직접 돈다) — 앱은 PhotoFitWebView.native.tsx */
import type { PhotoFitHostProps } from './photoFitHost';

export const photoFitNative = false;
export function PhotoFitWebView(_: PhotoFitHostProps): null {
  return null;
}
