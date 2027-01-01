import { ReactNode, useEffect, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import {
  Platform,
  View, StyleSheet, ActivityIndicator,
  ScrollView, StyleProp, ViewStyle, TextStyle,
} from 'react-native';
import { Text } from './Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../theme';
import { useTabSpace } from './TabBar';
import { FONT, PressableScale, TYPE, splitNum } from '../ui';
import { t, tr } from '../i18n';

export function Screen({ children }: { children: ReactNode }) {
  useThemeMode();
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      {children}
    </SafeAreaView>
  );
}

/**
 * 뒤로가기 — 웹에서 새로고침한 뒤엔 히스토리가 없어 router.back() 이 아무 반응이 없다.
 * 그럴 땐 홈으로 보낸다. 모든 상세 화면의 `←` 가 이 훅을 쓴다.
 */
export function useSafeBack(fallback = '/tabs/home'): () => void {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback as never);
  };
}

export function TopBar({
  title, meta, onBack, right,
}: { title: string; meta?: string; onBack?: () => void; right?: ReactNode }) {
  useThemeMode();
  return (
    <View style={s.topbar}>
      {onBack ? (
        <PressableScale
          onPress={onBack}
          hitSlop={12}
          style={s.backWrap}
          accessibilityRole="button"
          accessibilityLabel={t('뒤로, {title}', { title: tr(title) })}
        >
          <Text style={s.back}>←</Text>
          <Text style={s.backTitle} numberOfLines={1} maxFontSizeMultiplier={1.4}>{title}</Text>
        </PressableScale>
      ) : (
        <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={1.4}>{title}</Text>
      )}
      {right ?? (meta ? <Text style={s.meta} maxFontSizeMultiplier={1.3}>{meta}</Text> : null)}
    </View>
  );
}

export function Body({ children, style, tab, toEnd, toY }: { children: ReactNode; style?: StyleProp<ViewStyle>; /** 이 높이의 칸을 고치러 온 사람. 높이를 처음 알게 된 때 한 번만 옮긴다 */ toY?: number | null; /** 열 때 한 번 맨 아래를 보인다(맨 아래 칸을 고치러 온 사람) */ toEnd?: boolean; /** 탭 화면 — 떠 있는 탭만큼 아래를 비운다 */ tab?: boolean }) {
  useThemeMode();
  // 안드로이드 전체 화면(edge-to-edge)에서 맨 아래 안내문이 시스템 내비게이션 바에 가려지지 않게(10/31 피드백 7-6)
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const box = useRef<ScrollViewInstance>(null);
  const gone = useRef(!toEnd);
  const moved = useRef(false);
  useEffect(() => {
    if (toY == null || moved.current) return;
    moved.current = true;
    setTimeout(() => box.current?.scrollTo({ y: Math.max(0, toY - 8), animated: false }), 60);
  }, [toY]);
  return (
    <ScrollView
      ref={box}
      onContentSizeChange={() => { if (!gone.current) { gone.current = true; setTimeout(() => box.current?.scrollToEnd({ animated: false }), 60); } }}
      style={s.scroll}
      contentContainerStyle={[s.scrollInner, { paddingBottom: tab ? 24 + tabSpace : 40 + insets.bottom }, style]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      // 아이폰 키보드에는 내리는 키가 없다 — 화면을 밀면 닫힌다(안드로이드는 뒤로 버튼)
      keyboardDismissMode={Platform.OS === 'ios' ? 'on-drag' : 'none'}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  useThemeMode();
  return <View style={[s.card, style]}>{children}</View>;
}

/**
 * 요약 칸의 값(12/26) — 숫자는 숫자 글꼴로 크게, 붙어 온 앞말 · 단위("주 3일"의 '주' · '일', "35.4t"의 't')는 작게.
 * 숫자와 단위를 따로 그려 밑줄에 맞춘다: 한 글자 안에 섞으면 단위가 있는 칸만 줄이 높아져 옆 칸과 이름표 높이가 어긋났다.
 * 값은 이미 고른 언어로 온 것이라 다시 바꾸지 않는다(noTr).
 */
export function StatFigure({ value }: { value: string }) {
  useThemeMode();
  const [pre0, num, post0] = splitNum(value);
  // 숫자와 맞닿은 띄어쓰기는 줄 바꿈 없는 빈칸으로: 따로 그리는 글자의 끝 빈칸은 화면에서 사라진다("주 3일"이 "주3일"로 붙었다)
  const pre = pre0.replace(/ $/, '\u00A0');
  const post = post0.replace(/^ /, '\u00A0');
  return (
    <View style={s.figure}>
      {pre ? <Text noTr style={s.figureUnit} numberOfLines={1}>{pre}</Text> : null}
      <Text noTr style={s.figureNum} numberOfLines={1}>{num}</Text>
      {post ? <Text noTr style={s.figureUnit} numberOfLines={1}>{post}</Text> : null}
    </View>
  );
}

export function SectionLabel({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  useThemeMode();
  return <Text style={[s.sectionLabel, style]} accessibilityRole="header">{children}</Text>;
}

export function PrimaryBtn({
  label, onPress, loading, disabled, style,
}: { label: string; onPress: () => void; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  useThemeMode();
  const off = loading || disabled;
  return (
    <PressableScale dimDisabled={false}
      style={[s.primary, off && s.off, style]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      // 화면 읽기도 고른 언어로 — 글자(Text)는 사전을 지나지만 라벨은 안 지난다(r01pre S3-7)
      accessibilityLabel={tr(label)}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
    >
      {loading ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.primaryTxt}>{label}</Text>}
    </PressableScale>
  );
}

export function GhostBtn({
  label, onPress, loading, disabled, style, mark, markLabel,
}: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
  /** 글자 뒤의 작은 그림(구독 마크)과 그것을 읽어 줄 말 */
  mark?: ReactNode; markLabel?: string;
}) {
  useThemeMode();
  const off = loading || disabled;
  return (
    <PressableScale dimDisabled={false}
      style={[s.ghost, off && s.off, style]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={markLabel ? `${tr(label)}, ${tr(markLabel)}` : tr(label)}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
    >
      {loading ? <ActivityIndicator color={colors.mid} /> : mark ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={[s.ghostTxt, { flexShrink: 1 }]}>{label}</Text>{mark}</View>
      ) : <Text style={s.ghostTxt}>{label}</Text>}
    </PressableScale>
  );
}

/** 빈 상태 — 가능하면 다음 행동(cta)을 함께 준다 */
export function EmptyState({
  text, cta, onCta,
}: { text: string; cta?: string; onCta?: () => void }) {
  useThemeMode();
  return (
    <View style={s.empty}>
      <Text style={s.emptyTxt}>{text}</Text>
      {cta && onCta ? (
        <PressableScale style={s.emptyBtn} onPress={onCta} accessibilityRole="button">
          <Text style={s.emptyBtnTxt}>{cta}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  useThemeMode();
  return <Text style={s.notice}>{children}</Text>;
}

const s = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8, gap: 12, minHeight: 56,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, flexShrink: 1 },
  backWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minHeight: 44 },
  back: { fontSize: 20, color: colors.ink, fontWeight: '600' },
  backTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  meta: { ...TYPE.meta, color: colors.muted, flexShrink: 0 },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 16, paddingBottom: 40 },
  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  // 이름표가 13px 로 커진 만큼 위 칸과의 사이도 넓힌다(8 → 14): 아래 묶음의 머리로 읽혀야 한다
  sectionLabel: { ...TYPE.label, color: colors.muted, marginBottom: 10, marginTop: 14 },
  figure: { flexDirection: 'row', alignItems: 'baseline', height: 26, overflow: 'visible' },
  figureNum: { fontFamily: FONT.num, fontSize: 24, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  figureUnit: { fontSize: 11, lineHeight: 26, fontWeight: '600', color: colors.mid },
  // 주 버튼 = 지금 할 한 가지 — 빨강 알약(B3 레드 포인트)
  primary: {
    backgroundColor: colors.red, borderRadius: 27,
    paddingVertical: 16, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', minHeight: 54,
  },
  // 두 줄이 되면 가운데로 — 영어 · 큰 글자에서 왼쪽 벽에 붙어 나오던 것(12/25 에뮬레이터 320)
  primaryTxt: { color: colors.onRed, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  ghost: {
    borderWidth: 1, borderColor: colors.line2, borderRadius: 26,
    paddingVertical: 14, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', minHeight: 52,
  },
  ghostTxt: { color: colors.mid, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  off: { opacity: 0.4 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 16 },
  emptyTxt: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 22 },
  emptyBtn: {
    backgroundColor: colors.red, borderRadius: 26, paddingHorizontal: 20,
    paddingVertical: 12, minHeight: 44, justifyContent: 'center',
  },
  emptyBtnTxt: { color: colors.onRed, fontSize: 14, fontWeight: '700' },
  notice: { fontSize: 11, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 4 },
}));
