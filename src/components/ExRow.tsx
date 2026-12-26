/**
 * 종목 한 줄 — 영상도 사진도 없는 종목은 빈 그림 칸 대신 글로 보여 준다(종목과 자세 목록 · 같은 부위 다른 종목, 12/26).
 */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale, PRESS_SCALE } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { EQUIP_LABEL, LEVEL_LABEL, PART_LABEL, type Exercise } from '../data/exercises';
import { tr } from '../i18n';

export const ExRow = memo(function ExRow({ ex, onPress, part = true }: { ex: Exercise; onPress: (id: string) => void; part?: boolean }) {
  useThemeMode();
  return (
    <LineRow
      name={ex.n}
      meta={[...(part ? [PART_LABEL[ex.part]] : []), ex.g, ex.eq.map((q) => tr(EQUIP_LABEL[q])).join('/'), LEVEL_LABEL[ex.lv]].map((x) => tr(x)).join(' · ')}
      onPress={() => onPress(ex.id)}
    />
  );
});

export function LineRow({ name, meta, onPress }: { name: string; meta: string; onPress: () => void }) {
  useThemeMode();
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={tr(name)}>
      <View style={s.body}>
        <Text style={s.name} numberOfLines={2}>{name}</Text>
        <Text noTr style={s.meta} numberOfLines={2}>{meta}</Text>
      </View>
      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 11.5, color: colors.muted, marginTop: 3, lineHeight: 16 },
}));
