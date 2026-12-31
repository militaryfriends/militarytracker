/**
 * 2D 코치의 한마디(12/29 대표: "좋은아침이에요 2d 그림이 나타나서 오늘도 화이팅 해볼까요?") — 화면을 막지 않고 잠깐 나왔다가 스스로 물러난다.
 * 고르는 답(picks)은 세 개까지. 컨디션 물음만 넷('며칠 쉴게요', 12/30)이고 그때는 두 줄로 나눈다. 답을 받으면 부르는 쪽이 text 를 바꾼다(시계가 다시 돈다). 꼭 답을 받아야 하는 물음은 CoachWindow.
 *   <CoachSay text="좋은 아침이에요." bottom={useTabSpace() + 8} onClose={…} picks={[{ label: '좋아요', onPress: … }]} />
 * 절대 위치라 화면(또는 탭) 맨 바깥 View 의 마지막 자식으로 둔다.
 * 화면을 어둡게 하지 않으므로 코치는 카드 안에 앉는다 — 카드 위로 솟으면 뒤의 버튼 글자를 덮는다(12/29 관제 검수: '이대로 먹었어요').
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import TourCoach from '../TourCoach';
import { BUST, COACH_PAD, type CoachPose } from '../../utils/tourCoach';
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

/** 코치가 앉는 칸 — 그림 원본 크기(pt)에서 머리 · 어깨 · 든 손가락이 다 들어가는 만큼 */
const SEAT = { w: 116, h: BUST + COACH_PAD, right: 149 };

/** 읽을 시간 — 고르는 답이 있으면 더 기다린다 */
export const stayFor = (text: string, picks: number): number => Math.min(9000, 3200 + text.length * 80) + (picks ? 7000 : 0);

export function CoachSay({ text, quote, picks, pose = 'finger', bottom, onClose, stay }: CoachSayProps) {
  useThemeMode();
  const { width } = useWindowDimensions();
  const reduce = !!useReducedMotion();
  const w = Math.min(width, 480) - 32;
  const small = w < 340;
  const k = small ? 0.6 : 0.72;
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
      <View style={s.card}>
        <Pressable style={s.words} onPress={() => close.current('tap')} accessibilityRole="button" accessibilityLabel={quote ? `${text} ${quote}` : text} accessibilityHint={t('닫기')} accessibilityLiveRegion="polite">
          <View style={[s.seat, { width: SEAT.w * k, height: SEAT.h * k }]} pointerEvents="none">
            <View style={[s.coach, { transform: [{ scale: k }] }]}><TourCoach stand={stand} right={SEAT.right} bottom={SEAT.h} reduce={reduce} /></View>
          </View>
          <View style={s.grow}>
            <Text noTr loose={small} style={s.text} maxFontSizeMultiplier={1.4}>{text}</Text>
            {quote ? <Text noTr loose={small} style={s.quote} maxFontSizeMultiplier={1.4}>{quote}</Text> : null}
          </View>
          <Ionicons name="close" size={18} color={colors.muted} style={s.x} />
        </Pressable>
        {n ? (
          <View style={s.picks}>
            {picks!.slice(0, 4).map((p) => (
              <PressableScale key={p.label} haptic="select" style={[s.pick, n > 3 && s.half]} onPress={p.onPress} accessibilityRole="button">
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
  card: { backgroundColor: colors.panel3, borderRadius: 20, paddingHorizontal: 14, overflow: 'hidden' },
  // 코치의 어깨는 답 버튼 윗변(답이 없으면 카드 아랫변)에서 잘린다 — 그 뒤에서 올라온 것처럼 보인다
  words: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 10 },
  seat: { overflow: 'hidden' },
  coach: { position: 'absolute', left: 0, top: 0, width: SEAT.w, height: SEAT.h, transformOrigin: '0px 0px' },
  grow: { flex: 1, minWidth: 0, alignSelf: 'center', paddingTop: 4, paddingBottom: 14 },
  x: { alignSelf: 'flex-start', marginTop: 4 },
  text: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.ink },
  quote: { fontSize: 13.5, lineHeight: 20, color: colors.mid, marginTop: 6 },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 14 },
  pick: { flexGrow: 1, flexBasis: 88, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 10, backgroundColor: colors.line2 },
  half: { flexBasis: '45%' },
  pickTxt: { fontSize: 14.5, lineHeight: 20, fontWeight: '800', color: colors.ink, textAlign: 'center' },
}));
