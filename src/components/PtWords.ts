/** PT 를 화면에 적는 말 — 부위 · 날짜 · 다음 운동을 고른 까닭(utils/pt.ts) */
import { t, tr } from '../i18n';
import type { PtPart } from '../types';
import { PT_PART_LABEL, type PtPick } from '../utils/pt';
import { eulReulOf } from '../utils/josa';

export const ptParts = (parts: readonly PtPart[]): string => parts.map((p) => tr(PT_PART_LABEL[p])).join(' · ');

const agoWord = (date: string, today: string): string => {
  const n = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
  return n <= 0 ? t('오늘') : n === 1 ? t('어제') : t('{n}일 전', { n });
};

/** 다음 운동을 그렇게 고른 까닭 한 줄. 바꾼 것이 없으면 null */
export function ptWhy(p: PtPick, today: string): string | null {
  if (!p.why || !p.date) return null;
  const last = p.parts.length ? PT_PART_LABEL[p.parts[p.parts.length - 1]] : '';
  const v = { when: agoWord(p.date, today), parts: ptParts(p.parts), eul: eulReulOf(last) };
  return p.why === 'avoid' ? t('{when} PT에서 {parts}{eul} 해서, 안 겹치는 날로 골랐어요.', v)
    : p.why === 'done' ? t('{when} PT에서 {parts}{eul} 해서, 다음 차례로 넘어갔어요.', v)
    : t('{when} PT에서 {parts}{eul} 해서, 오늘은 쉬거나 가볍게 걷는 게 좋아요.', v);
}
