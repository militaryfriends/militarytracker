/** 날짜 고르기 — 내 기록 달력과 같은 모양. 앞날은 못 고른다. 이미 운동을 적은 날은 채운 동그라미 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE } from '../../ui';
import { addYm, monthWeeks } from '../../utils/dayBook';
import { fmtDateKo } from '../../utils/stats';
import { fmtDate, t, tr } from '../../i18n';
import { DayCell } from './DayCell';
import { DOW } from './RecordsCard';

const FIRST = '2012-01';

export function DayPick({ value, today, work, onPick }: { value: string | null; today: string; work: ReadonlySet<string>; onPick: (date: string) => void }) {
  useThemeMode();
  const [ym, setYm] = useState((value ?? today).slice(0, 7));
  const last = ym >= today.slice(0, 7), first = ym <= FIRST;
  return (
    <View style={s.box}>
      <View style={s.nav}>
        <PressableScale style={s.arrow} onPress={() => setYm(addYm(ym, -1))} disabled={first} accessibilityRole="button" accessibilityLabel={t('이전 달')}>
          <Ionicons name="chevron-back" size={20} color={colors.ink} />
        </PressableScale>
        <Text style={s.month}>{fmtDate(new Date(`${ym}-01T00:00:00`), { year: 'numeric', month: 'long' })}</Text>
        <PressableScale style={s.arrow} onPress={() => setYm(addYm(ym, 1))} disabled={last} accessibilityRole="button" accessibilityLabel={t('다음 달')}>
          <Ionicons name="chevron-forward" size={20} color={colors.ink} />
        </PressableScale>
      </View>
      <View style={s.week}>{DOW.map((x) => <Text noTr key={x} style={s.dow} maxFontSizeMultiplier={1.2}>{tr(x)}</Text>)}</View>
      {monthWeeks(ym).map((w, i) => (
        <View key={i} style={s.week}>
          {w.map((x, k) => (x ? (
            <PressableScale key={k} haptic="select" scaleTo={PRESS_SCALE.small} dimDisabled={false} style={s.slot} disabled={x > today} onPress={() => onPick(x)}
              accessibilityRole="button" accessibilityState={{ selected: x === value, disabled: x > today }} accessibilityLabel={[fmtDateKo(x), work.has(x) ? t('운동') : ''].filter(Boolean).join(', ')}>
              <DayCell n={Number(x.slice(8))} work={work.has(x)} meal={false} today={x === today} picked={x === value} future={x > today} />
            </PressableScale>
          ) : <View key={k} style={s.slot} />))}
        </View>
      ))}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { paddingBottom: 8 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -8 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { fontSize: 15.5, fontWeight: '800', color: colors.ink },
  week: { flexDirection: 'row' },
  dow: { flex: 1, textAlign: 'center', fontSize: 12, color: colors.muted, marginBottom: 2 },
  slot: { flex: 1, alignItems: 'center' },
}));
