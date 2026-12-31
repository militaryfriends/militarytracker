/**
 * 꾹 눌러 채우는 버튼(새해 장면 1). 2초를 채우면 onDone, 떼면 되돌아온다.
 * 동작 줄이기를 켰거나 화면을 소리로 읽는 사람은 한 번 누르면 된다.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '../Text';
import { haptic } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';

const HOLD_MS = 2000;
const BACK_MS = 420;
const TICK_MS = 50;
/** 화면이 버벅여 늦게 돌아온 시간까지 누른 것으로 치지 않는다. 일찍 뗐는데 다 차거나 달이 한꺼번에 넘어가지 않게 */
const STEP_MAX_MS = 150;

export function HoldButton({ label, tapLabel, steps, onStep, onShort, onDone }: {
  /** 이미 옮긴 글. tapLabel = 한 번 누르면 되는 사람에게 */
  label: string; tapLabel: string;
  /** 채우는 동안 몇 칸으로 나눠 알리나 · 0(안 누름)부터 steps(다 참)까지 */
  steps: number; onStep: (n: number) => void;
  /** 눌렀다 바로 뗐다 : 꾹 누르는 것인 줄 모른 것 */
  onShort: () => void;
  onDone: () => void;
}) {
  useThemeMode();
  const reduce = !!useReducedMotion();
  const [reader, setReader] = useState(false);
  useEffect(() => {
    // 웹판은 늘 '켜짐' 이라고 답한다
    if (Platform.OS === 'web') return;
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setReader(on); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => { live = false; sub.remove(); };
  }, []);
  const once = reduce || reader;

  const fill = useSharedValue(0);
  const st = useRef({ v: 0, held: false, at: 0, step: 0, over: false, timer: null as ReturnType<typeof setInterval> | null });
  const cb = useRef({ onStep, onShort, onDone });
  cb.current = { onStep, onShort, onDone };
  const stop = () => { if (st.current.timer) clearInterval(st.current.timer); st.current.timer = null; };
  useEffect(() => stop, []);

  const tick = () => {
    const s = st.current;
    const now = Date.now();
    const dt = Math.min(STEP_MAX_MS, now - s.at);
    s.at = now;
    s.v = Math.max(0, Math.min(1, s.v + (s.held ? dt / HOLD_MS : -dt / BACK_MS)));
    fill.value = withTiming(s.v, { duration: TICK_MS, easing: Easing.linear });
    const n = s.v <= 0 ? 0 : Math.min(steps, Math.floor(s.v * steps) + (s.v < 1 ? 1 : 0));
    if (n !== s.step) {
      s.step = n;
      if (s.held && n < steps) haptic.select();
      cb.current.onStep(n);
    }
    if (s.v >= 1) finish();
    else if (s.v <= 0 && !s.held) stop();
  };
  const finish = () => {
    const s = st.current;
    if (s.over) return;
    s.over = true;
    stop();
    haptic.success();
    cb.current.onDone();
  };
  const down = () => {
    const s = st.current;
    if (once || s.over) return;
    s.held = true;
    s.at = Date.now();
    s.timer ??= setInterval(tick, TICK_MS);
  };
  const up = () => {
    const s = st.current;
    if (once || s.over || !s.held) return;
    s.held = false;
    if (s.v < 0.25) cb.current.onShort();
  };

  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <Pressable onPressIn={down} onPressOut={up} onPress={once ? finish : undefined} pressRetentionOffset={60}
      accessibilityRole="button" accessibilityLabel={once ? tapLabel : label} style={[s.btn, noSelect]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none"><Animated.View style={[s.fill, once && { width: '100%' }, !once && bar]} /></View>
      <Text noTr style={s.txt} maxFontSizeMultiplier={1.3} selectable={false}>{once ? tapLabel : label}</Text>
    </Pressable>
  );
}

/** 웹에서 길게 누르면 글자가 잡히거나 메뉴가 뜬다 */
const noSelect = Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'none', WebkitTouchCallout: 'none' } as object) : null;

const s = themed(() => StyleSheet.create({
  btn: { minHeight: 64, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors.redSoft, borderWidth: 1.5, borderColor: colors.red },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.red },
  txt: { fontSize: 17.5, lineHeight: 24, fontWeight: '800', color: colors.ink, textAlign: 'center' },
}));
