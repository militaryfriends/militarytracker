/**
 * 주당 운동 일수 — 1~7일을 한 줄에(12/23: 주 1일 · 주 7일 추가). 온보딩 · 내 정보가 같이 쓴다.
 * 7칸이 한 줄에 들어가게 칸 글자는 '3일'처럼 짧게 쓴다(질문 · 제목이 '일주일에'를 말한다).
 */
import { View } from 'react-native';
import { Text } from '../Text';
import { useThemeMode } from '../../theme';
import type { UserProfile } from '../../types';
import { PressableScale } from '../../ui';
import { t } from '../../i18n';
import { o } from './styles';

export const DAY_CHOICES = [1, 2, 3, 4, 5, 6, 7] as const;

export function DaysPicker({ value, onChange }: { value: UserProfile['days']; onChange: (d: UserProfile['days']) => void }) {
  useThemeMode();
  return (
    <View style={[o.chipRow, { flexWrap: 'nowrap', gap: 5 }]} accessibilityRole="radiogroup">
      {DAY_CHOICES.map((d) => (
        <PressableScale haptic="select" key={d} style={[o.chip, { flex: 1, paddingHorizontal: 0, alignItems: 'center' }, value === d && o.chipOn]}
          onPress={() => onChange(d)} accessibilityRole="radio" accessibilityState={{ selected: value === d }} accessibilityLabel={t('주 {d}일', { d })}>
          <Text style={[o.chipTxt, value === d && o.chipOnTxt]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{t('{d}일', { d })}</Text>
        </PressableScale>
      ))}
    </View>
  );
}
