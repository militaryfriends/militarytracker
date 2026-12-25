/** 구역이 아래에서 8px 올라오며 차례로 나타난다 — order 는 위에서 몇 번째인지. 동작 줄이기면 바로 보인다 */
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

const enter = (order: number) =>
  FadeInDown.duration(220).delay(60 * order).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });

export function Rise({ order, style, children }: { order: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduce = useReducedMotion();
  return <Animated.View entering={reduce ? undefined : enter(order)} style={style}>{children}</Animated.View>;
}
