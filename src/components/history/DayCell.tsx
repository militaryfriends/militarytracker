/** 달력 한 칸 — 운동한 날은 채운 동그라미, 식단을 적은 날은 아래 점. 내 기록 달력과 내 몸 탭의 이번 주 줄이 같이 쓴다 */
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT } from '../../ui';

export function DayCell({ n, work, meal, today, picked, future }: { n: number; work: boolean; meal: boolean; today?: boolean; picked?: boolean; future?: boolean }) {
  useThemeMode();
  return (
    <View style={[s.cell, picked && s.picked]}>
      <View style={[s.ring, today && s.today, work && s.work]}>
        <Text noTr style={[s.num, today && s.numToday, work && s.numWork, future && s.numFuture]} maxFontSizeMultiplier={1.2}>{String(n)}</Text>
      </View>
      <View style={[s.dot, meal && s.meal]} />
    </View>
  );
}

/** 무슨 표시인지 — 이 기간에 며칠인지도 같이 말한다 */
export function DayLegend({ work, meal }: { work: string; meal: string }) {
  useThemeMode();
  return (
    <View style={s.legend}>
      <View style={[s.key, s.work]} /><Text style={s.legendTxt}>{work}</Text>
      <View style={[s.dot, s.meal, { marginTop: 0, marginLeft: 10 }]} /><Text style={s.legendTxt}>{meal}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  cell: { alignSelf: 'stretch', alignItems: 'center', paddingTop: 5, paddingBottom: 6, borderRadius: 12 },
  picked: { backgroundColor: colors.panel3 },
  ring: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: colors.mid },
  work: { backgroundColor: colors.ink, borderColor: colors.ink },
  num: { fontFamily: FONT.num, fontSize: 16, lineHeight: 19, color: colors.mid, fontVariant: ['tabular-nums'] },
  numToday: { color: colors.ink },
  numWork: { color: colors.bg },
  numFuture: { color: colors.muted, opacity: 0.5 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 4 },
  meal: { backgroundColor: colors.red },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  key: { width: 11, height: 11, borderRadius: 6 },
  legendTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
}));
