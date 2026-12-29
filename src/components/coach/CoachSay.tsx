/**
 * 2D 코치의 한마디(12/29 대표: "좋은아침이에요 2d 그림이 나타나서 오늘도 화이팅 해볼까요?") — 화면을 막지 않고 잠깐 나왔다가 스스로 물러난다.
 * 고르는 답(picks)은 세 개까지. 답을 받으면 부르는 쪽이 text 를 바꾼다(시계가 다시 돈다). 꼭 답을 받아야 하는 물음은 CoachWindow.
 *   <CoachSay text="좋은 아침이에요." bottom={useTabSpace() + 8} onClose={…} picks={[{ label: '좋아요', onPress: … }]} />
 * 절대 위치라 화면(또는 탭) 맨 바깥 View 의 마지막 자식으로 둔다.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import TourCoach from '../TourCoach';
import { BUST, type CoachPose } from '../../utils/tourCoach';
import { DURATION, PressableScale } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { t } from '../../i18n';

export interface SayPick { label: string; onPress: () => void }
export interface CoachSayProps {
  /** 이미 그 언어로 옮긴 글 */
  text: string;
  /** 옛말 · 동기 문장을 따로 보일 때 */
  quote?: string;
  picks?: readonly SayPick[];
  pose?: Exclude<CoachPose, 'thumb'>;
  /** 화면 아래에서 띄울 높이 */
  bottom: number;
  /** 스스로 물러날 때 · 닫았을 때. by = 회원이 직접 닫았으면 'tap' */
  onClose: (by: 'time' | 'tap') => void;
  /** 머무는 시간(ms). 비우면 글 길이로 정한다 */
  stay?: number;
}

/** 읽을 시간 — 고르는 답이 있으면 더 기다린다 */
export const stayFor = (text: string, picks: number): number => Math.min(9000, 3200 + text.length * 80) + (picks ? 7000 : 0);

export function CoachSay({ text, quote, picks, pose = 'finger', bottom, onClose, stay }: CoachSayProps) {
  useThemeMode();
  const { width } = useWindowDimensions();
  const reduce = !!useReducedMotion();
  const w = Math.min(width, 480) - 32;
  const [stand] = useState(() => ({ pose, h: BUST }));
  // 다른 앱에 다녀오면 시계를 처음부터 다시 — 안 보이는 동안 물러나 '답 없음' 이 되지 않게
  const [back, setBack] = useState(0);
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setBack((x) => x + 1); }); return () => sub.remove(); }, []);
  const close = useRef(onClose);
  close.current = onClose;
  const n = picks?.length ?? 0;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const start = () => { if (live) timer = setTimeout(() => { if ((AppState.currentState ?? 'active') === 'active') close.current('time'); }, stay ?? stayFor(text + (quote ?? ''), n)); };
    // 화면을 소리로 읽는 사람에게서는 먼저 물러나지 않는다 — 읽는 동안 사라진다
    // (웹판은 늘 '켜짐' 이라고 답해서 묻지 않는다)
    if (Platform.OS === 'web') start();
    else AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (!on) start(); }, start);
    return () => { live = false; clearTimeout(timer); };
  }, [text, quote, n, stay, back]);
  return (
    <Animated.View entering={FadeInDown.duration(DURATION.base)} exiting={FadeOut.duration(DURATION.fast)} style={[s.wrap, { width: w, bottom }]} pointerEvents="box-none">
      <View style={s.stage} pointerEvents="none"><TourCoach stand={stand} right={w - 4} bottom={BUST} reduce={reduce} /></View>
      <View style={s.card}>
        <Pressable style={s.words} onPress={() => close.current('tap')} accessibilityRole="button" accessibilityLabel={quote ? `${text} ${quote}` : text} accessibilityHint={t('닫기')} accessibilityLiveRegion="polite">
          <View style={s.grow}>
            <Text noTr style={s.text} maxFontSizeMultiplier={1.4}>{text}</Text>
            {quote ? <Text noTr style={s.quote} maxFontSizeMultiplier={1.4}>{quote}</Text> : null}
          </View>
          <Ionicons name="close" size={18} color={colors.muted} />
        </Pressable>
        {n ? (
          <View style={s.picks}>
            {picks!.slice(0, 3).map((p) => (
              <PressableScale key={p.label} haptic="select" style={s.pick} onPress={p.onPress} accessibilityRole="button">
                <Text noTr style={s.pickTxt} maxFontSizeMultiplier={1.3}>{p.label}</Text>
              </PressableScale>
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center' },
  stage: { height: BUST },
  card: { backgroundColor: colors.panel3, borderRadius: 20, paddingHorizontal: 18, paddingBottom: 16 },
  words: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 16 },
  grow: { flex: 1, minWidth: 0 },
  text: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.ink },
  quote: { fontSize: 14, lineHeight: 21, color: colors.mid, marginTop: 6 },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  pick: { flexGrow: 1, flexBasis: 88, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 10, backgroundColor: colors.line2 },
  pickTxt: { fontSize: 14.5, lineHeight: 20, fontWeight: '800', color: colors.ink, textAlign: 'center' },
}));
