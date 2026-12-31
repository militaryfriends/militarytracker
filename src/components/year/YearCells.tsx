/** 나의 2027 열두 칸. 운동할 때마다 이번 달 칸이 차오르고, 이 계획이 끝나는 달에 테두리가 있다 */
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT } from '../../ui';
import { fmtDate, t } from '../../i18n';
import { filled, type YearMonths } from '../../utils/yearMonths';
import { YEAR } from '../../utils/year2027';

export const monthName = (m: number): string => fmtDate(new Date(YEAR, m - 1, 1), { month: 'long' });

export function YearCells({ months, now, reach, tall, red }: { months: YearMonths; /** 이번 달(1~12) */ now: number; /** 목표 몸에 닿는 달 */ reach: number | null; tall?: boolean; /** 그 화면에 다른 빨강이 없을 때만 */ red?: boolean }) {
  useThemeMode();
  const d = months[now];
  const say = [d ? t('{month} 운동 {n}번, 하기로 한 운동 {of}번', { month: monthName(now), n: d.n, of: d.of }) : null, reach ? t('이 계획이면 {month}에 목표 몸', { month: monthName(reach) }) : null].filter(Boolean).join(', ');
  return (
    <View style={s.row} accessible accessibilityLabel={say || t('나의 2027')}>
      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
        <View key={m} style={s.col}>
          <View style={[s.cell, tall && s.tall, m === reach && s.reach]}>
            {filled(months[m]) > 0 ? <View style={[s.fill, red && s.red, { height: `${Math.max(12, Math.round(filled(months[m]) * 100))}%` }]} /> : null}
          </View>
          <Text noTr style={[s.num, (m === now || m === reach) && s.numOn]} maxFontSizeMultiplier={1.1}>{String(m)}</Text>
        </View>
      ))}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  col: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5 },
  cell: { alignSelf: 'stretch', height: 36, borderRadius: 6, backgroundColor: colors.panel3, overflow: 'hidden', justifyContent: 'flex-end' },
  tall: { height: 52 },
  reach: { borderWidth: 2, borderColor: colors.ink },
  fill: { backgroundColor: colors.ink },
  red: { backgroundColor: colors.red },
  num: { fontFamily: FONT.num, fontSize: 12, lineHeight: 15, color: colors.muted },
  numOn: { color: colors.ink },
}));
