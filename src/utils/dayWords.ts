/** 날 이름을 넣은 말(12/28) — '하체'는 '하체 날에 넣기', '푸시데이'는 그대로 '푸시데이에 넣기'. 코치 카드 · 종목 화면이 같이 쓴다 */
import { t, tr } from '../i18n';

const isDayWord = (name: string) => /(?:날|데이)$/.test(name); // i18n-skip

export const addWords = (name: string): string =>
  (isDayWord(name) ? t('{d}에 넣기', { d: tr(name) }) : t('{d} 날에 넣기', { d: tr(name) }));
export const addedWords = (name: string): string =>
  (isDayWord(name) ? t('{d}에 넣었어요', { d: tr(name) }) : t('{d} 날에 넣었어요', { d: tr(name) }));
export const swapWords = (name: string): string =>
  (isDayWord(name) ? t('{d}에서 바꾸기', { d: tr(name) }) : t('{d} 날에서 바꾸기', { d: tr(name) }));
export const swappedWords = (name: string): string =>
  (isDayWord(name) ? t('{d}에서 바꿨어요', { d: tr(name) }) : t('{d} 날에서 바꿨어요', { d: tr(name) }));
