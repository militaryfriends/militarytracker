/**
 * '누를 때 진동' 저장값 읽기 — 네이티브 모듈 없이 시험할 수 있게 haptics.ts 에서 떼어 둔 부분.
 * 기본은 끔(12/23 대표 — 온보딩에서 누를 때마다 떨려 힘들다). 설정에서 켠 사람('on')만 켠다.
 */
export const HAPTICS_DEFAULT_ON = false;

export function hapticsOnFromSaved(v: unknown): boolean {
  return v === 'on' ? true : v === 'off' ? false : HAPTICS_DEFAULT_ON;
}
