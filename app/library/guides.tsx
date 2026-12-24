/**
 * 가이드 전체 — 오늘 탭 '오늘의 가이드 › 전체 보기'. 게시한 VO 운동 꿀팁 릴스, 최신 먼저(src/stores/guideFeedStore.ts).
 */
import { Image, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, Body, EmptyState, useSafeBack } from '../../src/components/ui';
import { PressableScale, PRESS_SCALE } from '../../src/ui';
import { useScreenSize } from '../../src/ui/screenSize';
import { guideGrid } from '../../src/utils/screenFit';
import { secLabel } from '../../src/data/guides';
import { useGuides } from '../../src/stores/guideFeedStore';
import { openGuide } from '../../src/utils/openGuide';
import { t } from '../../src/i18n';

export default function GuidesScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack();
  const guides = useGuides();
  // 칸 수 · 칸 폭은 화면 폭에 맞춘다 — 좁은 폰에서 한 줄에 하나씩 떨어지고, 폴드 펼침에서 2편이 화면을 다 채우던 것(12/24, screenFit.ts)
  const { width } = useScreenSize();
  const grid = guideGrid(width);
  const cell = { flexBasis: `${grid.basis}%`, flexGrow: 1, maxWidth: `${grid.max}%` } as const;
  return (
    <Screen>
      <TopBar title="가이드 전체" meta={t('{length}편', { length: guides.length })} onBack={goBack} />
      <Body>
        {guides.length === 0 ? <EmptyState text="영상을 준비하고 있어요." /> : null}
        <View style={s.grid}>
          {guides.map((g) => (
            <PressableScale key={g.id} scaleTo={PRESS_SCALE.card} style={cell}
              onPress={() => openGuide(g)} accessibilityRole="link"
              accessibilityLabel={g.sec ? t('{title}, {secLabel} 영상', { title: g.title, secLabel: secLabel(g.sec) }) : g.title}>
              <View style={s.poster}>
                {/* 안드로이드는 인터넷 그림을 원래 크기로 푼다 — 표지 수십 장이 한꺼번에 뜨는 화면이라 칸 크기로 줄여 푼다 */}
                <Image source={g.poster} style={s.posterImg} resizeMode="cover" resizeMethod="resize" accessibilityIgnoresInvertColors />
              </View>
              <Text style={s.title} numberOfLines={3}>{g.title}</Text>
              {g.sec ? <Text style={s.meta}>{secLabel(g.sec)}</Text> : null}
            </PressableScale>
          ))}
        </View>
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 24 },
  // 그림을 칸 안에 가둔다(웹에서 Image 가 원본 크기로 그려지던 문제)
  poster: { aspectRatio: 9 / 16, borderRadius: 16, backgroundColor: colors.panel2, marginBottom: 8, overflow: 'hidden' },
  posterImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  meta: { fontSize: 11.5, color: colors.muted, marginTop: 2, marginBottom: 6 },
}));
