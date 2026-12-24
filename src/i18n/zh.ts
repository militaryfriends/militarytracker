/**
 * 중국어(간체) 사전(2026-12-23) — 열쇠는 한국어 원문(src/i18n/index.ts). 영어 · 일본어 사전과 같은 묶음 · 같은 열쇠.
 * 빠진 열쇠는 한국어 그대로 보인다. 영어 사전에 열쇠를 더하면 여기도 같이 더한다(npm run i18n:check 가 잡는다).
 * 용어집 · 번역 규칙: src/i18n/zh/README.md
 */
import UI from './zh/ui.json';
import DATA from './zh/data.json';
import FORM from './zh/form.json';

export const ZH: Record<string, string> = { ...(UI as Record<string, string>), ...(DATA as Record<string, string>), ...(FORM as Record<string, string>) };
