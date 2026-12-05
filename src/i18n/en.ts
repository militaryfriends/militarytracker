/**
 * 영어 사전 — 열쇠는 한국어 원문(src/i18n/index.ts). 묶음별 JSON 을 합친다.
 *  ui       화면 · 공용 부품 · 서비스 문구
 *  data     종목 · 루틴 · 계획 · 체형 데이터
 *  form     종목 자세 가이드
 *  feed     피드 · 가이드 글
 * 같은 열쇠가 두 파일에 있으면 뒤 파일이 이긴다 — `npm run i18n:check` 가 겹침을 알려 준다.
 * 고칠 때: JSON 을 직접 고치거나 scripts/i18n-merge.mjs 로 번호 목록을 합친다.
 */
import UI from './en/ui.json';
import DATA from './en/data.json';
import FORM from './en/form.json';

export const EN: Record<string, string> = { ...(UI as Record<string, string>), ...(DATA as Record<string, string>), ...(FORM as Record<string, string>) };
