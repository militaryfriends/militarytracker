import { t } from '../i18n';
/** 받침에 맞춘 조사 — 한글로 끝나지 않으면(영문 · 숫자) 받침 없는 쪽 */
const lastHas = (w: string): boolean => {
  const c = w.trim().charCodeAt(w.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
};
/** 조사만(낱말은 빼고) — 다른 언어 문장에는 자리가 없어 나오지 않는다 */
export const eunNeunOf = (w: string) => (lastHas(w) ? '은' : '는'); // i18n-skip
export const iGaOf = (w: string) => (lastHas(w) ? '이' : '가'); // i18n-skip
export const eulReulOf = (w: string) => (lastHas(w) ? '을' : '를'); // i18n-skip
/** 로/으로 — 받침이 없거나 ㄹ 이면 '로' */
export const euRoOf = (w: string) => (lastHas(w) && (w.trim().charCodeAt(w.trim().length - 1) - 0xac00) % 28 !== 8 ? '으로' : '로'); // i18n-skip
export const eulReul = (w: string) => t('{w}{v}', { w, v: lastHas(w) ? '을' : '를' });
export const iGa = (w: string) => t('{w}{v}', { w, v: lastHas(w) ? '이' : '가' });
