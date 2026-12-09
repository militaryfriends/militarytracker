/**
 * 앱 글자 — react-native 의 Text 대신 항상 이것을 쓴다(scripts/check-text.mjs 가 막는다).
 *
 * 한국어는 기본 줄바꿈이 글자 단위라 "차례예 / 요" 처럼 단어 중간이 잘린다.
 *  · 웹: app/+html.tsx 의 word-break: keep-all 이 띄어쓰기에서만 자른다.
 *  · 네이티브(iOS · Android): keepWords 가 글자 사이에 보이지 않는 '단어 잇기' 문자를 넣는다.
 *    Android 에는 keep-all 옵션이 없어서 두 플랫폼에 다 통하는 방법은 이것뿐이다.
 * 다국어: 글자가 통째로 영어 사전(src/i18n)에 있으면 여기서 바꾼다 — 화면 코드는 한국어 그대로 둔다.
 * Reanimated 의 Animated.Text 처럼 이 부품을 못 쓰는 곳은 글자에 keepWords() 를 직접 씌운다.
 */
import type { ComponentProps, ReactNode } from 'react';
import { Platform, Text as RNText } from 'react-native';
import { keepWords as glue } from '../utils/keepWords';
import { tr } from '../i18n';

/** 네이티브에서만 문자를 넣는다(웹은 CSS) */
export const keepWords = (s: string): string => (Platform.OS === 'web' ? s : glue(s));

// 글자가 통째로 사전에 있으면 고른 언어로 바꿔 그린다(src/i18n) — 그다음 한국어 줄바꿈 처리
function fix(c: ReactNode): ReactNode {
  if (typeof c === 'string') return keepWords(tr(c));
  if (Array.isArray(c)) return c.map(fix);
  return c;
}

/** noTr: 사전으로 바꾸지 않는다 — 두 언어를 나란히 보이는 언어 고르기 화면처럼 글자가 이미 그 언어일 때 */
export function Text({ children, noTr, ...rest }: ComponentProps<typeof RNText> & { noTr?: boolean }) {
  return <RNText {...rest}>{noTr ? (typeof children === 'string' ? keepWords(children) : children) : fix(children)}</RNText>;
}
