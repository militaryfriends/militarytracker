/**
 * 요금제 마크(12/28 대표: "pro이랑 max 구독 그냥 글자 짜쳐 멋있게", "본인 요금제을 my에서 볼 수 있게끔") — 계급장 갈매기줄.
 * 프리미엄은 은색 두 줄, 맥스는 금색 세 줄. 줄 수로도 갈라져 색을 못 봐도 구분된다.
 * 잠긴 기능 옆은 PlanLock(자물쇠 + 요금제 이름).
 */
import { useId } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Text } from './Text';
import { Ionicons } from '@expo/vector-icons';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useEntitlement } from '../hooks/useEntitlement';
import { chevrons, planNote } from '../utils/planMark';
import type { PlanName as PlanId } from '../utils/subscription';
import { t as tx } from '../i18n';

type Paid = Exclude<PlanId, 'free'>;
export const PLAN_LABEL: Record<Paid, string> = { premium: '프리미엄', max: 'MAX' };
// 밝은 화면에서는 흰 쪽이 묻혀 어두운 쪽 색을 쓴다
const TONE: Record<'dark' | 'light', Record<Paid, [string, string, string]>> = {
  dark: { premium: ['#FFFFFF', '#D3D5DB', '#8F929B'], max: ['#FFF0C4', '#E9C46A', '#B07C2A'] },
  light: { premium: ['#8F929B', '#6B6E77', '#43454C'], max: ['#C8963A', '#A87424', '#7C5212'] },
};

export function PlanMark({ plan, size = 18, color }: { plan: Paid; size?: number; color?: string }) {
  const mode = useThemeMode();
  const id = `pm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const c = TONE[mode === 'light' ? 'light' : 'dark'][plan];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {color ? null : (
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c[0]} />
            <Stop offset="0.5" stopColor={c[1]} />
            <Stop offset="1" stopColor={c[2]} />
          </LinearGradient>
        </Defs>
      )}
      <Path d={chevrons(plan === 'max' ? 3 : 2)} fill={color ?? `url(#${id})`} />
    </Svg>
  );
}

/** 마크 + 이름. 내 몸 위쪽과 설정이 같이 쓴다 */
export function PlanName({ plan, size = 15 }: { plan: Paid; size?: number }) {
  const mode = useThemeMode();
  const c = TONE[mode === 'light' ? 'light' : 'dark'][plan];
  return (
    <View style={s.row}>
      <PlanMark plan={plan} size={size + 5} />
      <Text numberOfLines={1} style={{ fontSize: size, fontWeight: '800', color: plan === 'max' ? c[1] : colors.ink }}>{PLAN_LABEL[plan]}</Text>
    </View>
  );
}

/**
 * 잠긴 기능 옆의 작은 자물쇠와 '어느 요금제부터 되는지'(12/28 대표). 계급장만으로는 처음 보는 사람이 뜻을 몰라 글로 적는다.
 * max = 맥스에만 있는 기능 · short = 자리가 좁은 버튼 안(자물쇠, 맥스면 MAX 까지)
 */
export const lockLabel = (max?: boolean): string => (max ? 'MAX 전용' : '프리미엄 · MAX 전용');
export function PlanLock({ max, short, style }: { max?: boolean; short?: boolean; style?: StyleProp<ViewStyle> }) {
  const mode = useThemeMode();
  const c = max ? TONE[mode === 'light' ? 'light' : 'dark'].max[1] : colors.mid;
  const word = short ? (max ? 'MAX' : '') : lockLabel(max);
  return (
    <View style={[s.lock, style]} accessible accessibilityLabel={tx(lockLabel(max))}>
      <Ionicons name="lock-closed" size={11} color={c} />
      {word ? <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[s.lockTxt, { color: c }]}>{word}</Text> : null}
    </View>
  );
}

/** 내 몸 위쪽 — 내 요금제. 무료면 아무것도 없다(아래쪽 '무료 플랜' 줄이 이미 있다). 누르면 구독 화면 */
export function MyPlan({ onPress }: { onPress: () => void }) {
  useThemeMode();
  const { width } = useWindowDimensions();
  const { sub, plan } = useEntitlement();
  if (plan === 'free') return null;
  const left = planNote(sub);
  const note = left === null ? '' : tx('{left}일 남음', { left });
  return (
    <PressableScale hitSlop={6} style={s.mine} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={[tx('내 요금제'), tx(PLAN_LABEL[plan]), note].filter(Boolean).join(', ')}>
      <PlanName plan={plan} size={width < 350 ? 13 : 15} />
      {note ? <Text style={s.note} numberOfLines={1}>{note}</Text> : null}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lockTxt: { fontSize: 11.5, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  mine: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-end', marginLeft: 'auto', marginRight: 10, flexShrink: 1 },
  note: { fontSize: 11, color: colors.mid, marginTop: 1 },
}));
