/**
 * 코치 글 — 글에 나온 화면 이름('종목과 자세' · 식단 탭)을 누르면 그 화면으로 간다(12/28). 찾는 일은 utils/coachPlaces.ts.
 * 이을 것이 없으면 그냥 글이다. 이름에는 옅은 밑줄만 둔다: 답을 읽는 데 방해되지 않게.
 */
import { useMemo } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { placeBits } from '../utils/coachPlaces';
import { tr } from '../i18n';

/** 이름 바로 뒤에 붙은 조사가 다음 줄로 떨어지지 않게('식단 탭 / 에서') — 보이지 않는 단어 잇기 문자(utils/keepWords.ts 와 같은 것) */
const JOIN = '\u2060';

export function CoachText({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  useThemeMode();
  const router = useRouter();
  const bits = useMemo(() => placeBits(tr(children), tr), [children]);
  if (bits.length === 1) return <Text style={style}>{children}</Text>;
  return (
    <Text style={style}>
      {bits.map((b, i) => (b.to ? (
        <Text key={i} style={s.link} accessibilityRole="link" suppressHighlighting
          onPress={() => { haptic.select(); router.navigate(b.to as never); }}>{b.t}</Text>
      ) : i && /^\S/.test(b.t) ? JOIN + b.t : b.t))}
    </Text>
  );
}

const s = themed(() => StyleSheet.create({
  link: { textDecorationLine: 'underline', textDecorationColor: colors.muted },
}));
