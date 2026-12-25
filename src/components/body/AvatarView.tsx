/**
 * 아바타 한 장.
 *  · 3D 모델이 있으면(웹 · 남성, avatar3d/) 엔진 좌표 그대로의 3D 몸 — coord 를 주면 칸 중심이 아니라 그 좌표.
 *    live 면 손으로 돌리는 뷰어(좌표가 바뀌면 몸이 서서히 변한다), 아니면 정지 이미지.
 *  · 3D 를 기다리는 동안 · 못 그릴 때는 자리 표시만(2D 프리셋 · 실루엣은 보여 주지 않는다).
 *
 * 배지: 지금(입력·측정 기반) · 예상(엔진 계산 — 항상 붙인다) · 목표(O2 에서 고른 칸).
 * 칸이 바뀌면 이전 칸 → 새 칸 0.6초 크로스페이드(같은 카메라라 자연스럽다, 명세 4-4).
 * 블러 · 가림 처리는 하지 않는다 — 결제 전에도 전부 선명하게.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '../Text';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { type Coord, type Sex } from '../../utils/bodyComp';
import { colors, themed, useThemeMode } from '../../theme';
import { Skeleton } from '../../ui';
import { Avatar3DLive, Avatar3DStill, has3D } from './avatar3d/Avatar3D';
import { cellCoord, shapeAt, type Shape } from './avatar3d/morph';
import { stillFor } from './avatar3d/stills';
import { useAppStore } from '../../stores/appStore';
import { getLang, t as tx } from '../../i18n';

export type AvatarBadge = '지금' | '예상' | '목표' | '시작' | '다음';
/** 배지 글 — '다음'은 버튼의 '다음'과 같은 글자라 외국어에서는 따로 옮긴다(次へ · 下一步 로 나오던 것, 12/25) */
const badgeText = (b: AvatarBadge): string => (b === '다음' && getLang() !== 'ko' ? tx('다음(몸)') : b);

const FADE_MS = 600;

/**
 * 3D 를 기다리는 동안 · 3D 를 못 그릴 때의 자리 — 2D 그림(프리셋 · 실루엣)은 더 이상 보여 주지 않는다(2026-11-15).
 * 느린 연결에서 2D 가 잠깐 보였다가 3D 로 바뀌는 깜빡임을 없앤다. 몸 자리만 은은하게 숨 쉰다.
 */
const Wait = memo(function Wait({ width, height, sex, cell }: { width: number; height: number; sex?: Sex; cell?: string }) {
  const mode = useThemeMode();
  // 같은 장면으로 미리 찍은 그 칸의 몸(11/29) — 3D 가 준비되면 그 위로 서서히 바뀐다. 칸 사진이 없을 때만 회색 자리
  const still = sex && cell ? stillFor(sex, cell, mode === 'light') : undefined;
  if (still) {
    // fadeDuration 0 — 안드로이드는 이미지가 기본 0.3초에 걸쳐 나타난다. 자리 표시가 늦게 뜨면 3D 를 기다리는 빈칸이 그만큼 길어 보인다
    return <Image source={still} style={{ width, height }} resizeMode="contain" fadeDuration={0} accessibilityLabel={tx('몸을 불러오는 중')} />;
  }
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tx('몸을 불러오는 중')}>
      <Skeleton width={Math.round(width * 0.42)} height={Math.round(height * 0.86)} radius={Math.round(width * 0.21)} style={{ opacity: 0.5 }} />
    </View>
  );
});

/** 한 장 (배지 없음) — 3D. 준비되기 전에는 자리 표시만 */
const Still = memo(function Still({ sex, cell, coord, shape, width, height }: { sex: Sex; cell: string; coord?: Coord; shape?: Shape; width: number; height: number }) {
  const wait = <Wait width={width} height={height} sex={sex} cell={cell} />;
  if (!has3D(sex)) return wait;
  return <Avatar3DStill sex={sex} coord={coord ?? cellCoord(cell)} shape={shape} width={width} height={height} fallback={wait} />;
});

export function AvatarView({
  sex, cell, coord, shape: shapeProp, own = false, bfPct, width, badge, style, fadeFrom, label, live = false, yawGroup, morphMs, intro,
}: {
  sex: Sex;
  cell: string;
  /** 엔진 연속 좌표 — 3D 일 때 칸 중심 대신 이 몸을 그린다 */
  coord?: Coord;
  /** 체형 축(뱃살형 · 하체형 · 어깨 너비 …) — 3D 에서만. 없으면 기본 체형. 숫자 계산에는 쓰이지 않는다. 주면 own 보다 먼저다(맞추기 미리보기) */
  shape?: Shape;
  /** 사용자 자신의 몸(지금 · 예상) — 내 몸 맞추기에서 저장한 체형을 이 좌표에 맞게 입힌다. 목표 체형 카드처럼 남의 몸에는 주지 않는다 */
  own?: boolean;
  /** 이 몸의 체지방률 — own 일 때 지도 끝(남 28% · 여 38%)을 넘는 몸을 그린다 */
  bfPct?: number;
  /** 3D 뷰어(손으로 돌리기 · 좌표가 바뀌면 몸이 변함). 3D 가 없으면 보통 아바타 */
  live?: boolean;
  yawGroup?: string;
  morphMs?: number;
  intro?: boolean;
  /** 높이는 2:3 으로 따라간다 */
  width: number;
  badge?: AvatarBadge;
  style?: StyleProp<ViewStyle>;
  /** 주면 이 칸에서 cell 로 크로스페이드하며 나타난다 (O8 카드 선택) */
  fadeFrom?: string | null;
  /** 읽어 주기용 — 예: "예상 몸, 74.1kg 체지방 13%" */
  label?: string;
}) {
  useThemeMode();
  const stored = useAppStore((st) => st.profile?.bodyShape);
  const shape = shapeProp ?? (own ? shapeAt(sex, stored, coord ?? cellCoord(cell), bfPct) : undefined);
  const height = Math.round(width * 1.5);
  // 작은 아바타는 배지가 머리를 가린다 — 아래에 글자로
  const small = width < 70;
  // 배지 글자가 머리까지 오면(영어 Projected, 320 폭) 그만큼 왼쪽으로 비킨다. 머리 왼쪽 끝은 폭의 42% 쯤이다(12/25)
  const [badgeW, setBadgeW] = useState(0);
  const badgeX = Math.max(-18, Math.min(0, Math.round(width * 0.42 - badgeW)));
  // 칸이 바뀌면 직전 칸을 아래에 깔고 새 칸을 서서히 올린다
  const [under, setUnder] = useState<string | null>(fadeFrom ?? null);
  const shown = useRef(cell);
  const p = useSharedValue(fadeFrom && fadeFrom !== cell ? 0 : 1);

  useEffect(() => {
    const from = fadeFrom ?? (shown.current !== cell ? shown.current : null);
    shown.current = cell;
    if (!from || from === cell) {
      setUnder(null);
      p.value = 1;
      return;
    }
    setUnder(from);
    p.value = 0;
    p.value = withTiming(1, { duration: FADE_MS, easing: Easing.inOut(Easing.quad) });
    const t = setTimeout(() => setUnder(null), FADE_MS + 50);
    return () => clearTimeout(t);
  }, [cell, fadeFrom, p]);

  const top = useAnimatedStyle(() => ({ opacity: p.value }));
  const is3dLive = live && has3D(sex);
  // 앱(GL)은 한 장에서 몸이 변한다 — 크로스페이드로 GL 뷰를 두 개 띄우지 않는다
  const native3d = !is3dLive && Platform.OS !== 'web' && has3D(sex);

  return (
    <View
      style={[{ width, height: small && badge ? height + 16 : height }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? tx('{v} 아바타', { v: badge ?? '' }).trim()}
    >
      {is3dLive ? (
        <View style={[s.layer, { width, height }]}>
          <Avatar3DLive sex={sex} coord={coord ?? cellCoord(cell)} shape={shape} width={width} height={height}
            morphMs={morphMs} yawGroup={yawGroup} intro={intro}
            fallback={<Wait width={width} height={height} sex={sex} cell={cell} />} />
        </View>
      ) : native3d ? (
        <View style={[s.layer, { width, height }]}>
          <Avatar3DStill sex={sex} coord={coord ?? cellCoord(cell)} shape={shape} from={fadeFrom && fadeFrom !== cell ? cellCoord(fadeFrom) : undefined}
            width={width} height={height} fallback={<Wait width={width} height={height} sex={sex} cell={cell} />} />
        </View>
      ) : (
        <>
          {under ? (
            <View style={[s.layer, { width, height }]}>
              <Still sex={sex} cell={under} width={width} height={height} />
            </View>
          ) : null}
          <Animated.View style={[s.layer, { width, height }, top]}>
            <Still sex={sex} cell={cell} coord={coord} shape={shape} width={width} height={height} />
          </Animated.View>
        </>
      )}
      {badge && small ? (
        <Text style={[s.caption, { top: height + 2 }, badge === '예상' && s.badgeEstTxt]} maxFontSizeMultiplier={1.2}>{badgeText(badge)}</Text>
      ) : badge ? (
        <View style={[s.badge, badge === '예상' && s.badgeEst, { left: badgeX }]} onLayout={(e) => setBadgeW(e.nativeEvent.layout.width)}>
          <Text style={[s.badgeTxt, badge === '예상' && s.badgeEstTxt]} maxFontSizeMultiplier={1.3}>{badgeText(badge)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0 },
  caption: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 10, fontWeight: '800', color: colors.muted },
  badge: {
    position: 'absolute', top: 0, left: 0,
    backgroundColor: colors.panel3, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.line2,
  },
  badgeTxt: { fontSize: 10.5, fontWeight: '800', color: colors.mid, letterSpacing: 0.3 },
  badgeEst: { backgroundColor: colors.inkSoft, borderColor: colors.inkLine },
  badgeEstTxt: { color: colors.ink },
}));
