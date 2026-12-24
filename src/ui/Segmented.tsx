/**
 * 세그먼트 — 고른 칸 뒤의 판이 스프링으로 미끄러져 따라간다 (출렁임 없이, SPRING.snap) + selection 진동.
 * 화면 설정(시스템 · 라이트 · 다크), 기간 고르기 등.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../components/Text';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../theme/tokens';
import { haptic } from './haptics';
import { SPRING } from './motion';

const PAD = 4;

export function Segmented<T extends string>({
  options, value, onChange, label, fit,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /**
   * 칸이 좁을 때 두 줄로 꺾지 않고 한 줄에 맞춰 글자를 줄인다. 안 주면 칸이 넷 이상일 때 켠다 —
   * 언어 다섯 칸은 360dp 에서 'E / nglish', '简体中 / 文'로, 시간 네 칸은 320dp(접은 폴드 급)에서 '점심 / 12시'로 끊겼다(12/24 에뮬레이터).
   */
  fit?: boolean;
}) {
  useThemeMode();
  const oneLine = fit ?? options.length >= 4;
  const [width, setWidth] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const slot = width > 0 ? (width - PAD * 2) / options.length : 0;
  const x = useSharedValue(idx * slot);
  useEffect(() => {
    x.value = withSpring(idx * slot, SPRING.snap);
  }, [idx, slot, x]);
  const blob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    x.value = idx * ((w - PAD * 2) / options.length);
  };
  return (
    <View style={s.wrap} onLayout={onLayout} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {slot > 0 && <Animated.View style={[s.blob, { width: slot }, blob]} />}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            style={s.item}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              if (on) return;
              haptic.select();
              onChange(o.value);
            }}
          >
            <Text style={[s.txt, on && s.txtOn]} maxFontSizeMultiplier={1.3}
              {...(oneLine ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : null)}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: {
    flexDirection: 'row', backgroundColor: colors.panel2, borderRadius: 24, padding: PAD,
    borderWidth: 1, borderColor: colors.line,
  },
  blob: {
    position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: 20,
    backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line2,
  },
  item: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  // 두 줄로 넘어가는 긴 글자('기기 설정 (한국어)')도 가운데로(12/23)
  txt: { fontSize: 13.5, fontWeight: '600', color: colors.muted, textAlign: 'center', paddingHorizontal: 4 },
  txtOn: { color: colors.ink, fontWeight: '700' },
}));
