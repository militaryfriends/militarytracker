/**
 * 2D 코치가 답을 기다리는 창(12/29) — 아래에서 올라오고 뒤를 어둡게 한다. 답이 필요할 때만 쓴다. 한마디는 CoachSay.
 * 탭 · 화면 위에 절대 위치로 얹는다(Modal 아님). 얹는 쪽이 할 일:
 *   <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' }} accessibilityViewIsModal><CoachWindow … /></View>
 *   그리고 usePopup(보이는지) · useCover(보이는지)(stores/popupStore.ts) — 다른 창과 겹치지 않고 밑의 화면을 읽지 않게.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import TourCoach from '../TourCoach';
import { BUST, type CoachPose } from '../../utils/tourCoach';
import { DURATION, EASE, PressableScale } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';

export interface CoachWindowProps {
  /** finger 물을 때 · nod 맞이할 때 */
  pose: Exclude<CoachPose, 'thumb'>;
  title: string;
  /** 물음 앞에 건네는 한마디(이미 옮긴 글) */
  hello?: string;
  sub?: string;
  children?: ReactNode;
  go: string;
  onGo: () => void | Promise<void>;
  /** 비우면 '나중에' */
  no?: string;
  onNo: () => void;
  /** 바깥을 누르거나 뒤로 갔다 — 대답을 안 한 것 */
  onClose: () => void;
  busy?: boolean;
  off?: boolean;
  /** 못 했을 때 그 자리에서 한 줄 */
  err?: string | null;
}

export function CoachWindow({ pose, title, hello, sub, children, go, onGo, no, onNo, onClose, busy, off, err }: CoachWindowProps) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const reduce = !!useReducedMotion();
  const w = Math.min(width, 480);
  const [stand] = useState(() => ({ pose, h: BUST }));
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => back.remove();
  }, [onClose]);
  return (
    <>
      <Animated.View entering={FadeIn.duration(DURATION.fast)} style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(DURATION.base).easing(EASE.out)} style={[s.wrap, { width: w, maxHeight: height - insets.top - 8 }]} pointerEvents="box-none">
        <View style={s.stage} pointerEvents="none"><TourCoach stand={stand} right={w - 8} bottom={BUST} reduce={reduce} /></View>
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          {hello ? <Text noTr style={s.hello}>{hello}</Text> : null}
          <Text style={s.title} accessibilityRole="header">{title}</Text>
          {sub ? <Text style={s.sub}>{sub}</Text> : null}
          <ScrollView style={s.scroll} contentContainerStyle={s.inner} bounces={false} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {err ? <Text style={s.err} accessibilityRole="alert">{err}</Text> : null}
          <PressableScale style={[s.btn, s.go, off && s.off]} onPress={() => { if (!busy && !off) void onGo(); }} disabled={busy || off} dimDisabled={false} accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }}>
            <Text style={[s.btnTxt, s.goTxt, busy && { opacity: 0 }]}>{go}</Text>
            {busy ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.onRed} /> : null}
          </PressableScale>
          <PressableScale style={[s.btn, s.no]} onPress={onNo} accessibilityRole="button">
            <Text style={[s.btnTxt, s.noTxt]}>{no ?? '나중에'}</Text>
          </PressableScale>
        </View>
      </Animated.View>
    </>
  );
}

const s = themed(() => StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  wrap: { alignSelf: 'center' },
  stage: { height: BUST },
  sheet: { flexShrink: 1, backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 24 },
  hello: { fontSize: 15, lineHeight: 22, color: colors.mid, marginBottom: 4 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 14, lineHeight: 20, color: colors.mid, marginTop: 6 },
  scroll: { flexGrow: 0, flexShrink: 1, marginTop: 10 },
  inner: { paddingBottom: 4 },
  err: { fontSize: 13, lineHeight: 19, color: colors.ink, marginTop: 10 },
  btn: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 12 },
  btnTxt: { fontSize: 15.5, fontWeight: '800', textAlign: 'center' },
  go: { marginTop: 16, backgroundColor: colors.red },
  off: { opacity: 0.4 },
  goTxt: { color: colors.onRed },
  no: { marginTop: 8, backgroundColor: colors.line2 },
  noTxt: { color: colors.ink },
}));
