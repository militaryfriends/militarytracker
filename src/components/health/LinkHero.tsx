/**
 * 워치 ─ 앱 연결 그림 + 제목 한 줄(건강 앱 연결 화면 맨 위).
 *   off      선이 흐리고 멈춰 있다(잠김 · 연결 전)
 *   linking  점이 빠르게 흐른다(권한 창을 띄우고 기다리는 중)
 *   on       양쪽 테가 밝아지고, 점 하나가 2.4초에 한 번 천천히 건너간다
 * 동작 줄이기면 점 없이 밝기로만 상태를 보인다.
 */
import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';

const MARK = require('../../../assets/brand/m-mark.png');

const RING = 56;
const LINE = 76;
const DOT = 4;
/** 한 번 도는 시간 가운데 점이 실제로 건너가는 몫 — 나머지는 쉰다 */
const TRAVEL = { on: 0.7, linking: 1 } as const;
const CYCLE = { on: 2400, linking: 700 } as const;

export type LinkState = 'off' | 'linking' | 'on';

export function LinkHero({ state, connected, title, sub }: {
  state: LinkState;
  /** 이미 연결된 채로 권한을 더 묻는 중에도 테는 밝은 그대로 */
  connected: boolean;
  title: string;
  sub?: string;
}) {
  useThemeMode();
  const reduce = useReducedMotion();
  const lit = useSharedValue(connected ? 1 : 0);
  const flow = useSharedValue(0);

  useEffect(() => {
    const to = connected ? 1 : 0;
    lit.value = reduce ? to : withTiming(to, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [connected, reduce, lit]);

  useEffect(() => {
    cancelAnimation(flow);
    flow.value = 0;
    if (reduce || state === 'off') return;
    flow.value = withRepeat(withTiming(1, { duration: CYCLE[state], easing: Easing.linear }), -1);
    return () => cancelAnimation(flow);
  }, [state, reduce, flow]);

  const moving = state !== 'off' && !reduce;
  const travel = state === 'off' ? 1 : TRAVEL[state];
  const litStyle = useAnimatedStyle(() => ({ opacity: lit.value }));
  const dotStyle = useAnimatedStyle(() => {
    const p = Math.min(1, flow.value / travel);
    return {
      opacity: moving ? interpolate(p, [0, 0.12, 0.88, 1], [0, 1, 1, 0]) : 0,
      transform: [{ translateX: p * (LINE - DOT) }],
    };
  }, [moving, travel]);

  return (
    <View style={s.wrap}>
      <View style={s.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
        <View style={s.ring}>
          <Ionicons name="watch-outline" size={24} color={colors.muted} />
          <Animated.View style={[s.ringLit, litStyle]}>
            <Ionicons name="watch-outline" size={24} color={colors.ink} />
          </Animated.View>
        </View>
        <View style={s.track}>
          <View style={s.line} />
          <Animated.View style={[s.lineLit, litStyle]} />
          <Animated.View style={[s.dot, dotStyle]} />
        </View>
        <View style={s.ring}>
          <Image source={MARK} style={[s.mark, { tintColor: colors.muted }]} resizeMode="contain" accessible={false} />
          <Animated.View style={[s.ringLit, litStyle]}>
            <Image source={MARK} style={[s.mark, { tintColor: colors.ink }]} resizeMode="contain" accessible={false} />
          </Animated.View>
        </View>
      </View>
      <Text style={s.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>
        {title}
      </Text>
      {sub ? <Text style={s.sub}>{sub}</Text> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 20, paddingBottom: 28 },
  row: { flexDirection: 'row', alignItems: 'center' },
  ring: {
    width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  // 바깥 테두리와 겹치게 1px 밖으로
  ringLit: {
    position: 'absolute', top: -1, left: -1, width: RING, height: RING, borderRadius: RING / 2,
    borderWidth: 1, borderColor: colors.ink, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center',
  },
  // 그림 안의 M 이 가운데보다 5% 위에 있다
  mark: { width: 42, height: 42, marginTop: 4 },
  track: { width: LINE, height: RING, marginHorizontal: 6, justifyContent: 'center' },
  line: { height: 1, backgroundColor: colors.line2 },
  lineLit: { position: 'absolute', left: 0, right: 0, top: (RING - 1) / 2, height: 1, backgroundColor: colors.mid },
  dot: { position: 'absolute', left: 0, top: (RING - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.red },
  title: { fontSize: 23, lineHeight: 30, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, textAlign: 'center', marginTop: 22, alignSelf: 'stretch' },
  sub: { fontSize: 13, lineHeight: 20, color: colors.mid, textAlign: 'center', marginTop: 6 },
}));
