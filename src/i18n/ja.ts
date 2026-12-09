/**
 * 일본어 사전(2026-12-09) — 열쇠는 한국어 원문(src/i18n/index.ts). 영어 사전(en.ts)과 같은 묶음 · 같은 열쇠.
 * 빠진 열쇠는 한국어 그대로 보인다(영어와 같은 규칙). 영어 사전에 열쇠를 더하면 여기도 같이 더한다.
 */
import UI from './ja/ui.json';
import DATA from './ja/data.json';
import FORM from './ja/form.json';

export const JA: Record<string, string> = { ...(UI as Record<string, string>), ...(DATA as Record<string, string>), ...(FORM as Record<string, string>) };
