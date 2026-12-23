/**
 * 화면 모드 고르기 규칙 — 네이티브 모듈 없이 시험할 수 있게 tokens.ts 에서 떼어 둔 부분.
 *
 * 처음 설치하면 기기 설정과 상관없이 블랙(다크)으로 시작한다(12/23 대표). 기기 설정은 '시스템'을 직접 골랐을 때만 따라간다.
 * 웹의 첫 바탕(app/+html.tsx 스크립트)도 같은 규칙이다 — 여기를 바꾸면 같이 고친다.
 */
export type ThemeMode = 'light' | 'dark';
export type ThemePref = 'system' | ThemeMode;

export const DEFAULT_THEME_PREF: ThemePref = 'dark';

/** 저장된 값 → 고른 값. 고른 적이 없거나 못 읽으면 블랙 */
export function prefFromSaved(v: unknown): ThemePref {
  return v === 'system' || v === 'light' || v === 'dark' ? v : DEFAULT_THEME_PREF;
}

/** 고른 값 → 실제 모드. 기기 설정을 알 수 없으면 다크 */
export function modeFor(pref: ThemePref, device: string | null | undefined): ThemeMode {
  if (pref !== 'system') return pref;
  return device === 'light' ? 'light' : 'dark';
}
