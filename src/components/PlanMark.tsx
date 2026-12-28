/**
 * 요금제 마크 — 네모 칸 안의 PREMIUM · MAX(12/29 대표: "구독마크는 보통 네모칸 텍스트 박스안에 텍스트 이쁘게 넣잖아 그걸로 담백하게").
 * PREMIUM 은 흰 칸, MAX 는 금색 칸. 알약 모양으로 둥글리지 않는다. 잠긴 기능 옆은 PlanLock(자물쇠 + 되는 요금제의 칸).
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { Ionicons } from '@expo/vector-icons';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useEntitlement } from '../hooks/useEntitlement';
import { planNote } from '../utils/planMark';
import type { PlanName as PlanId } from '../utils/subscription';
import { t as tx } from '../i18n';

type Paid = Exclude<PlanId, 'free'>;
export const PLAN_LABEL: Record<Paid, string> = { premium: 'PREMIUM', max: 'MAX' };
/** [칸, 글자] */
const TONE: Record<'dark' | 'light', Record<Paid, [string, string]>> = {
  dark: { premium: ['#F2F2F4', '#111113'], max: ['#E9C46A', '#1C1404'] },
  light: { premium: ['#1B1C20', '#FFFFFF'], max: ['#8A5F18', '#FFFFFF'] },
};

export function PlanTag({ plan, size = 10, style }: { plan: Paid; size?: number; style?: StyleProp<ViewStyle> }) {
  const mode = useThemeMode();
  const [bg, ink] = TONE[mode === 'light' ? 'light' : 'dark'][plan];
  return (
    <View style={[{ alignSelf: 'center', backgroundColor: bg, borderRadius: Math.round(size * 0.4), paddingHorizontal: size * 0.5, paddingVertical: size * 0.15 }, style]}>
      <Text noTr numberOfLines={1} maxFontSizeMultiplier={1.15}
        style={{ fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: '800', letterSpacing: 0.3, color: ink }}>{PLAN_LABEL[plan]}</Text>
    </View>
  );
}

/**
 * 잠긴 기능 옆의 자물쇠와 '어느 요금제에서 되는지'(12/28 대표). 처음 보는 사람도 알게 되는 요금제의 칸을 다 보인다.
 * max = MAX에만 있는 기능 · short = 자리가 좁은 버튼 안(시작하는 요금제 하나만)
 */
export const lockLabel = (max?: boolean): string => (max ? 'MAX 전용' : 'PREMIUM · MAX 전용');
export function PlanLock({ max, short, style }: { max?: boolean; short?: boolean; style?: StyleProp<ViewStyle> }) {
  useThemeMode();
  return (
    <View style={[s.lock, style]} accessible accessibilityLabel={tx(lockLabel(max))}>
      <Ionicons name="lock-closed" size={11} color={colors.mid} />
      {max ? null : <PlanTag plan="premium" />}
      {max || !short ? <PlanTag plan="max" /> : null}
    </View>
  );
}

/** 무료 플랜 줄 — 구독하면 열리는 두 요금제 */
export function PlanTags({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[s.lock, style]}><PlanTag plan="premium" /><PlanTag plan="max" /></View>;
}

/** 내 몸 위쪽 — 내 요금제. 무료면 아무것도 없다(아래쪽 '무료 플랜' 줄이 이미 있다). 누르면 구독 화면 */
export function MyPlan({ onPress }: { onPress: () => void }) {
  useThemeMode();
  const { sub, plan } = useEntitlement();
  if (plan === 'free') return null;
  const left = planNote(sub);
  const note = left === null ? '' : tx('{left}일 남음', { left });
  return (
    <PressableScale hitSlop={6} style={s.mine} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={[tx('내 요금제'), tx(PLAN_LABEL[plan]), note].filter(Boolean).join(', ')}>
      <PlanTag plan={plan} size={12} style={{ alignSelf: 'flex-end' }} />
      {note ? <Text style={s.note} numberOfLines={1}>{note}</Text> : null}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mine: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-end', marginLeft: 'auto', marginRight: 10, flexShrink: 1 },
  note: { fontSize: 11, color: colors.mid, marginTop: 3 },
}));
