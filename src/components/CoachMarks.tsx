/**
 * 겹 안내(첫 진입 가이드, 12/16) — 화면을 어둡게 덮고 대상 하나만 밝게, 손가락 + 말풍선, '다음 1/3 · 건너뛰기'.
 * 대상 자리는 화면이 useGuideTarget(id) 로 알려 둔다(src/stores/guideStore.ts). 자리를 모르는 단계는 말풍선만 가운데에.
 * 동작 줄이기면 손가락이 멈춰 있다.
 */
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, haptic } from '../ui';
import { t } from '../i18n';
import { markGuide, remeasureGuide, useGuideDue, useGuideStore, type GuideKey } from '../stores/guideStore';
import { useAppLocked } from '../stores/lockStore';

/** radius · pad — 대상 카드의 모서리 · 테두리 여백에 맞춘다(기본: 탭 아이콘 같은 작은 대상용 18 · 6) */
export type MarkStep = { target: string; title: string; body?: string; radius?: number; pad?: number };

const PAD = 6;
const DIM = 'rgba(0,0,0,0.62)';

export function CoachMarks({ steps, onDone, onSkip }: { steps: MarkStep[]; onDone: () => void; onSkip: () => void }) {
  useThemeMode();
  const reduce = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();
  const [i, setI] = useState(0);
  const step = steps[i];
  const r = useGuideStore((s) => (step ? s.targets[step.target] : undefined));
  // 앱 잠금 가림막 위로 뜨지 않게(12/21 7회차 A · 시14)
  const locked = useAppLocked();
  const bob = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    bob.value = withRepeat(withSequence(withTiming(-8, { duration: 420 }), withTiming(0, { duration: 420 })), -1);
  }, [reduce, bob]);
  const finger = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  // 단계가 바뀔 때마다 대상 자리를 다시 잰다(그 사이 스크롤 · 카드가 사라지며 자리가 바뀐다)
  const target = step?.target;
  useEffect(() => {
    if (target) remeasureGuide(target);
  }, [target]);
  if (!step) return null;

  const last = i === steps.length - 1;
  const next = () => {
    haptic.select();
    if (last) onDone();
    else setI(i + 1);
  };

  // 보이는 만큼만 밝힌다 — 예전엔 대상이 화면보다 조금만 길어도(홈 '오늘 할 일' 시트) 밝히지 않고 가운데 말풍선만 떴다(12/16).
  // 말풍선 자리(약 300)를 남기고 대상 전체를 밝힌다 — 예전엔 화면 40% 에서 잘라 '오늘 할 일' 카드 아래 '오늘 식단' 줄 중간을 테두리가 지나갔다(12/21 실기기).
  // 그래도 넘치는 아주 큰 대상만 잘라 보인다. 보이는 부분이 거의 없으면 가운데 말풍선만
  const pad = step.pad ?? PAD;
  const radius = step.radius ?? 18;
  const top = r ? Math.max(r.y, 0) : 0;
  const bottom = r ? Math.min(r.y + r.h, H, top + Math.max(H * 0.4, H - 300)) : 0;
  const seen = !!r && bottom - top >= 48;
  const hole = r && seen ? { x: r.x - pad, y: top - pad, w: r.w + pad * 2, h: bottom - top + pad * 2 } : null;
  // 어두운 막의 구멍도 카드 모서리대로 둥글게 — 네모 구멍이면 둥근 카드 귀퉁이 밖이 밝게 남는다. 두꺼운 테두리 하나로 막을 그린다
  const B = W + H;
  // 대상이 화면 아래쪽이면 말풍선을 위에
  const below = hole ? hole.y + hole.h / 2 < H * 0.55 : true;
  const bubbleTop = hole ? (below ? hole.y + hole.h + 44 : undefined) : H * 0.38;
  const bubbleBottom = hole && !below ? H - hole.y + 44 : undefined;

  return (
    <Modal visible={!locked} transparent animationType="fade" statusBarTranslucent onRequestClose={onSkip}>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        {hole ? (
          <>
            <View style={[s.mask, { left: hole.x - B, top: hole.y - B, width: hole.w + B * 2, height: hole.h + B * 2, borderWidth: B, borderRadius: radius + B }]} />
            <View pointerEvents="none" style={[s.ring, { left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: radius }]} />
            <Animated.View pointerEvents="none"
              style={[s.finger, finger, { left: hole.x + hole.w / 2 - 14, top: below ? hole.y + hole.h - 6 : hole.y - 30 }]}>
              <Ionicons name="hand-left" size={28} color="#FFFFFF" style={below ? undefined : { transform: [{ rotate: '180deg' }] }} />
            </Animated.View>
          </>
        ) : <View style={[s.dim, StyleSheet.absoluteFill]} />}

        <Animated.View key={i} entering={reduce ? undefined : FadeIn.duration(180)}
          style={[s.bubble, { top: bubbleTop, bottom: bubbleBottom }]}>
          <Text style={s.title}>{step.title}</Text>
          {step.body ? <Text style={s.body}>{step.body}</Text> : null}
          <View style={s.row}>
            <PressableScale onPress={() => { haptic.select(); onSkip(); }} hitSlop={8} style={s.skip} accessibilityRole="button">
              <Text style={s.skipTxt}>건너뛰기</Text>
            </PressableScale>
            <PressableScale onPress={next} style={s.next} accessibilityRole="button"
              accessibilityLabel={last ? t('알겠어요') : t('다음, {i} / {n}', { i: i + 1, n: steps.length })}>
              <Text style={s.nextTxt}>{last ? '알겠어요' : t('다음 {i}/{n}', { i: i + 1, n: steps.length })}</Text>
            </PressableScale>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** 화면 안 한 번짜리 팁 — 닫으면 다시 안 뜬다 */
export function OnceTip({ text, onClose }: { text: string; onClose: () => void }) {
  useThemeMode();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={s.tip}>
      <Ionicons name="bulb-outline" size={16} color={colors.ink} />
      <Text style={s.tipTxt}>{text}</Text>
      <PressableScale onPress={() => { haptic.select(); onClose(); }} hitSlop={15} accessibilityRole="button" accessibilityLabel={t('안내 닫기')}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  mask: { position: 'absolute', borderColor: DIM },
  ring: { position: 'absolute', borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF' },
  finger: { position: 'absolute' },
  bubble: {
    position: 'absolute', left: 20, right: 20, backgroundColor: colors.panel, borderRadius: 22,
    padding: 18, borderWidth: 1, borderColor: colors.line,
  },
  title: { fontSize: 16.5, fontWeight: '800', color: colors.ink, lineHeight: 23 },
  body: { marginTop: 6, fontSize: 13.5, color: colors.mid, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  skip: { minHeight: 40, justifyContent: 'center' },
  skipTxt: { fontSize: 13.5, color: colors.muted, fontWeight: '600' },
  next: { height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: colors.ink, justifyContent: 'center' },
  nextTxt: { fontSize: 14, fontWeight: '700', color: colors.bg },
  tip: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel2, borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.line,
  },
  tipTxt: { flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 19 },
}));

/** 화면마다 처음 한 번 — 이 기기에서 봤으면 · 오늘 건너뛰었으면 안 뜬다 */
export function ScreenTip({ k, text }: { k: GuideKey; text: string }) {
  const due = useGuideDue(k);
  if (!due) return null;
  return <OnceTip text={text} onClose={() => markGuide(k)} />;
}
