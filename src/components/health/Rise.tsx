/**
 * 구역이 아래에서 8px 올라오며 차례로 나타난다 — order 는 위에서 몇 번째인지. 동작 줄이기면 바로 보인다.
 * 배치를 건드리는 entering 애니메이션은 쓰지 않는다(웹에서 구역이 흐름 밖으로 빠져 아래 글이 위로 올라붙었다) — 투명도와 위치만 바꾼다.
 */
import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

export function Rise({ order, style, children }: { order: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduce = useReducedMotion();
  const shown = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    shown.value = reduce ? 1 : withDelay(60 * order, withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [order, reduce, shown]);
  const rise = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 8 }] }));
  return <Animated.View style={[style, rise]}>{children}</Animated.View>;
}
