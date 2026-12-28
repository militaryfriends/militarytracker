/**
 * 요금제 마크(12/28 대표: "pro이랑 max 구독 그냥 글자 짜쳐 멋있게", "본인 요금제을 my에서 볼 수 있게끔") — 계급장 갈매기줄.
 * 프리미엄은 은색 두 줄, 맥스는 금색 세 줄. 줄 수로도 갈라져 색을 못 봐도 구분된다.
 * 잠긴 기능 옆(ProBadge)에는 회색 두 줄만: 버튼보다 튀지 않게.
 */
import { useId } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useEntitlement } from '../hooks/useEntitlement';
import { chevrons, planNote } from '../utils/planMark';
import type { PlanName as PlanId } from '../utils/subscription';
import { t as tx } from '../i18n';

type Paid = Exclude<PlanId, 'free'>;
export const PLAN_LABEL: Record<Paid, string> = { premium: '프리미엄', max: '맥스' };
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  mine: { minHeight: 44, justifyContent: 'center', alignItems: 'flex-end', marginLeft: 'auto', marginRight: 10, flexShrink: 1 },
  note: { fontSize: 11, color: colors.mid, marginTop: 1 },
}));
