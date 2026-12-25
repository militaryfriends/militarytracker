/** 오늘 걸음 · 활동 칼로리 — 큰 숫자 두 개. 읽힌 값만 보인다(없는 칸은 비운다) */
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, Skeleton, useCountUp } from '../../ui';
import { fmtNum, t } from '../../i18n';
import { minutesText } from '../../utils/watchWorkouts';
import { NBSP } from '../../utils/keepWords';
import type { HealthDays, HealthToday } from '../../services/health';

/** 한 덩이는 줄 안에서 갈라지지 않게, 줄은 가운뎃점에서만 바뀐다. 영어 320 폭에서 "sleep 6 / h 42 min"으로 끊겼다(12/25) */
const whole = (text: string) => text.replace(/ /g, NBSP);

/** today: undefined = 읽는 중 · null = 읽힌 값 없음 */
export function TodayStats({ today, days }: { today: HealthToday | null | undefined; days: HealthDays | null }) {
  useThemeMode();
  const more = [
    days?.stepsAvg != null ? whole(t('30일 평균 {n}걸음', { n: fmtNum(days.stepsAvg) })) : null,
    days?.sleepMin != null ? whole(t('어젯밤 잠 {time}', { time: minutesText(days.sleepMin) })) : null,
  ].filter(Boolean).join(' · ');
  const steps = today?.steps ?? null;
  const kcal = today?.activeKcal ?? null;
  return (
    <View>
      {today === undefined ? (
        <View style={s.row}>
          <View style={s.stat}><Text style={s.label}>오늘 걸음</Text><Skeleton height={30} width={96} radius={6} style={s.wait} /></View>
          <View style={s.stat}><Text style={s.label}>활동 칼로리</Text><Skeleton height={30} width={72} radius={6} style={s.wait} /></View>
        </View>
      ) : steps != null || kcal != null ? (
        <View style={s.row}>
          {steps != null ? <Stat label="오늘 걸음" value={steps} /> : null}
          {kcal != null ? <Stat label="활동 칼로리" value={kcal} unit="kcal" /> : null}
        </View>
      ) : null}
      {more ? <Text style={s.more}>{more}</Text> : null}
    </View>
  );
}

function Stat({ label, value, unit }: { label: string; value: number; unit?: string }) {
  useThemeMode();
  const shown = useCountUp(value);
  return (
    // 올라가는 중간 숫자를 읽지 않게 끝 값으로 읽어 준다
    <View style={s.stat} accessible accessibilityLabel={`${t(label)} ${fmtNum(value)}${unit ? ` ${unit}` : ''}`}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <Text style={s.num} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.3}>
        {fmtNum(shown)}{unit ? <Text style={s.unit}>{` ${unit}`}</Text> : null}
      </Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', gap: 16 },
  stat: { flex: 1 },
  label: { fontSize: 12, lineHeight: 16, color: colors.muted },
  num: { fontFamily: FONT.num, fontSize: 36, lineHeight: 42, color: colors.ink, marginTop: 2 },
  unit: { fontFamily: FONT.numSemi, fontSize: 16, color: colors.muted },
  wait: { marginTop: 8, marginBottom: 6 },
  more: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 4 },
}));
