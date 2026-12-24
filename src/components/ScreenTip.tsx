/**
 * 화면 안 한 줄 팁 — 화면 둘러보기(AppTour)를 건너뛴 사람에게만, 다음 날부터 화면마다 한 번. 닫으면 다시 안 뜬다.
 */
import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, haptic } from '../ui';
import { t } from '../i18n';
import { markGuide, useGuideDue, type GuideKey } from '../stores/guideStore';

export function ScreenTip({ k, text }: { k: GuideKey; text: string }) {
  useThemeMode();
  const due = useGuideDue(k);
  if (!due) return null;
  return (
    <Animated.View entering={FadeIn.duration(200)} style={s.tip}>
      <Ionicons name="bulb-outline" size={16} color={colors.ink} />
      <Text style={s.tipTxt}>{text}</Text>
      <PressableScale onPress={() => { haptic.select(); markGuide(k); }} hitSlop={15} accessibilityRole="button" accessibilityLabel={t('안내 닫기')}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  tip: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel2, borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.line,
  },
  tipTxt: { flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 19 },
}));
