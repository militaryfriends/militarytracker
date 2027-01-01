/** 유산소 한 줄 — 운동 탭의 그날 루틴 · 종목 추가 · 운동 끝 화면이 같이 쓴다. 영상 대신 그림 한 장(영상이 없는 기구는 아이콘) */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { CardioStill } from './CardioMedia';
import { PRESS_SCALE, PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { cardioMinutes, cardioSets, cardioTitle, type CardioRoutine, type CardioStep } from '../data/cardio';
import { t, tr } from '../i18n';

/** "30분 · 경사 12 · 시속 4.8" */
export const cardioMeta = (steps: readonly CardioStep[]): string =>
  [t('{min}분', { min: cardioMinutes({ steps: [...steps] }) }), cardioSets(steps, tr)].join(' · ');

export function CardioRow({ c, steps, tag, note, right, line, onPress }: {
  c: CardioRoutine; steps: readonly CardioStep[]; tag?: string; note?: string | null; right?: ReactNode; /** 위에 금을 긋나 */ line?: boolean; onPress?: () => void;
}) {
  useThemeMode();
  const body = (
    <>
      <CardioStill machine={c.machine} style={s.pic} />
      <View style={s.txt}>
        <View style={s.nameRow}>
          <Text style={s.name}>{cardioTitle(c)}</Text>
          {tag ? <Text style={s.tag}>{tag}</Text> : null}
        </View>
        <Text noTr style={s.meta} numberOfLines={2}>{cardioMeta(steps)}</Text>
        {note ? <Text noTr style={s.note} numberOfLines={2}>{note}</Text> : null}
      </View>
      {right}
    </>
  );
  const style = [s.row, line && s.line];
  return onPress
    ? <PressableScale scaleTo={PRESS_SCALE.card} style={style} onPress={onPress} accessibilityRole="button" accessibilityLabel={[tr(cardioTitle(c)), tag ? tr(tag) : '', cardioMeta(steps)].filter(Boolean).join(', ')}>{body}</PressableScale>
    : <View style={style}>{body}</View>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 4, paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  pic: { width: 44, height: 44, borderRadius: 12 },
  txt: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 7 },
  name: { fontSize: 15, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  tag: { fontSize: 11, fontWeight: '800', color: colors.mid },
  meta: { fontSize: 12, lineHeight: 17, color: colors.mid, marginTop: 2, fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 1 },
}));
