/**
 * '계산 근거 · 출처' 로 가는 작은 글자 링크 (2026-12-07, Apple 1.4.1).
 * 칼로리 · 단백질 · 체지방 · 예상 변화 숫자가 나오는 화면마다 그 숫자 가까이에 둔다.
 */
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

export function SourcesLink({ style, textStyle }: { style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> }) {
  useThemeMode();
  const router = useRouter();
  return (
    <PressableScale onPress={() => router.push('/sources' as never)} hitSlop={8} style={[s.wrap, style]} accessibilityRole="link">
      <Text style={[s.txt, textStyle]}>계산 근거 · 출처 보기</Text>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { alignSelf: 'flex-start', paddingVertical: 4 },
  txt: { fontSize: 12, color: colors.muted, textDecorationLine: 'underline' },
}));
