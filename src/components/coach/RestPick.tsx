/** 며칠 쉴지 고르기(12/30 케어) — 코치 창과 설정 › 알림이 같이 쓴다. 3일 · 일주일 · 직접(최대 14일) */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { t } from '../../i18n';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale, Segmented } from '../../ui';
import { clampDays, plusDays, REST_MAX, REST_PICKS, shortDay } from '../../utils/restDays';
import { careDay } from '../../utils/todayFit';

const OPTIONS = [{ value: '3', label: '3일' }, { value: '7', label: '일주일' }, { value: 'own', label: '직접' }] as const;
type Way = (typeof OPTIONS)[number]['value'];

export function RestPick({ days, onDays }: { days: number; onDays: (n: number) => void }) {
  useThemeMode();
  const [way, setWay] = useState<Way>(REST_PICKS.includes(days) ? (String(days) as Way) : 'own');
  const pick = (w: Way) => { setWay(w); if (w !== 'own') onDays(Number(w)); };
  const step = (n: number) => onDays(clampDays(days + n));
  return (
    <View style={s.wrap}>
      <Segmented<Way> label="며칠 쉴지" options={OPTIONS} value={way} onChange={pick} />
      {way === 'own' ? (
        <View style={s.row}>
          <PressableScale haptic="select" style={s.btn} disabled={days <= 1} onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={t('하루 줄이기')}>
            <Text noTr style={[s.sign, days <= 1 && s.off]}>−</Text>
          </PressableScale>
          <Text noTr style={s.num} maxFontSizeMultiplier={1.2}>{t('{n}일', { n: days })}</Text>
          <PressableScale haptic="select" style={s.btn} disabled={days >= REST_MAX} onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={t('하루 늘리기')}>
            <Text noTr style={[s.sign, days >= REST_MAX && s.off]}>+</Text>
          </PressableScale>
        </View>
      ) : null}
      <Text noTr style={s.back}>{t('{d}에 다시 시작해요', { d: shortDay(plusDays(careDay(), days)) })}</Text>
    </View>
  );
}
const s = themed(() => StyleSheet.create({
  wrap: { paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, marginTop: 10 },
  btn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sign: { fontSize: 24, fontWeight: '600', color: colors.ink },
  off: { color: colors.panel3 },
  num: { fontFamily: FONT.num, fontSize: 30, lineHeight: 36, minWidth: 90, textAlign: 'center', color: colors.ink },
  back: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 10 },
}));
