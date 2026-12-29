/** 바뀐 까닭 한 줄과 되돌리기 — 운동 탭 날 머리 아래 · 식단 탭 내 식단 아래(12/30). 새 창을 띄우지 않는다 */
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';

export function WhyLine({ text, undo, act = '되돌리기' }: { /** 이미 옮긴 글 */ text: string; undo?: () => void; act?: string }) {
  useThemeMode();
  return (
    <View style={s.row}>
      <Text noTr style={s.txt}>{text}</Text>
      {undo ? (
        <PressableScale haptic="select" hitSlop={12} onPress={undo} accessibilityRole="button">
          <Text style={s.undo}>{act}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}
const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36, marginBottom: 8 },
  txt: { flexShrink: 1, fontSize: 13, lineHeight: 19, color: colors.mid },
  undo: { fontSize: 13, fontWeight: '700', color: colors.ink },
}));
