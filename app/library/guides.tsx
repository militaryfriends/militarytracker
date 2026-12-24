/**
 * 팁 모음 — 홈 '오늘의 팁 › 전체 보기'. 게시한 릴스 전부, 최신 먼저(src/stores/guideFeedStore.ts).
 * 릴스를 올릴 때마다 한 편씩 늘어나므로 보이는 칸만 그린다(FlatList) — 표지 수십 장을 한꺼번에 받지 않게.
 */
import { FlatList, Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { PressableScale, PRESS_SCALE } from '../../src/ui';
import { useScreenSize } from '../../src/ui/screenSize';
import { guideGrid } from '../../src/utils/screenFit';
import { secLabel } from '../../src/data/guides';
import { useGuides } from '../../src/stores/guideFeedStore';
import { openGuide } from '../../src/utils/openGuide';
import { t } from '../../src/i18n';

export default function GuidesScreen() {
  useThemeMode();
  const goBack = useSafeBack();
  const insets = useSafeAreaInsets();
  const guides = useGuides();
  // 칸 수 · 칸 폭은 화면 폭에 맞춘다 — 좁은 폰에서 한 줄에 하나씩 떨어지고, 폴드 펼침에서 2편이 화면을 다 채우던 것(12/24, screenFit.ts)
  const { width } = useScreenSize();
  const grid = guideGrid(width);
  const cell = { flexBasis: `${grid.basis}%`, flexGrow: 1, maxWidth: `${grid.max}%` } as const;
  return (
    <Screen>
      <TopBar title="팁 모음" meta={t('{length}편', { length: guides.length })} onBack={goBack} />
      <FlatList
        key={grid.cols} // 칸 수가 바뀌면(폴드 펼침) 목록을 새로 만들어야 한다
        data={guides}
        keyExtractor={(g) => g.id}
        numColumns={grid.cols}
        columnWrapperStyle={s.row}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item: g }) => (
          <PressableScale scaleTo={PRESS_SCALE.card} style={cell}
            onPress={() => openGuide(g)} accessibilityRole="link"
            accessibilityLabel={g.sec ? t('{title}, {secLabel} 영상', { title: g.title, secLabel: secLabel(g.sec) }) : g.title}>
            <View style={s.poster}>
              {/* 안드로이드는 인터넷 그림을 원래 크기로 푼다 — 칸 크기로 줄여 푼다 */}
              <Image source={g.poster} style={s.posterImg} resizeMode="cover" resizeMethod="resize" accessibilityIgnoresInvertColors />
            </View>
            <Text noTr={!g.sec} style={s.title} numberOfLines={3}>{g.title}</Text>
            {g.sec ? <Text style={s.meta}>{secLabel(g.sec)}</Text> : null}
          </PressableScale>
        )}
      />
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  row: { gap: 10, marginBottom: 10 },
  // 그림을 칸 안에 가둔다(웹에서 Image 가 원본 크기로 그려지던 문제)
  poster: { aspectRatio: 9 / 16, borderRadius: 16, backgroundColor: colors.panel2, marginBottom: 8, overflow: 'hidden' },
  posterImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  meta: { fontSize: 11.5, color: colors.muted, marginTop: 2, marginBottom: 6 },
}));
