/**
 * 오늘의 팁 — 홈 맨 아래. 오늘 할(끝냈으면 한) 운동에 맞는 릴스 한 편, 없으면 정보형(고르는 법: src/utils/guidePick.ts).
 * 글로 된 '오늘의 팁' 카드와 '오늘의 가이드'를 하나로 합쳤다(2026-12-24 대표 "오늘의 팁 이런 식으로 가도 되지 않을까") —
 * 글 카드는 바로 위 '오늘 할 일'에 있는 말을 되풀이했다. 첫 운동 전의 '얼마나 무겁게 시작할지'만 제목 밑 한 줄(note)로 남겼다.
 * 유료 'AI 코치'와 이름을 겹치지 않는다.
 */
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Text } from './Text';
import { GuideCard } from './GuideCard';
import { useTabSpace } from './TabBar';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { exByIds } from '../data/exercises';
import { useGuideFeedStore, useGuides } from '../stores/guideFeedStore';
import { dayNumber, pickTip } from '../utils/guidePick';
import { openGuide } from '../utils/openGuide';
import type { Phase } from '../utils/projection';
import { t } from '../i18n';

/**
 * 카드가 화면에 들어와 있나 — 탭 바 위로 절반 넘게 올라왔는지 잰다. scroll 은 홈의 ScrollView 에, tip 은 그 바로 아래 자식인 TodayTip 에 붙인다.
 * 스크롤 신호 간격은 16 이하로 둔다: 안드로이드는 17 이상이면 멈출 때의 마지막 신호를 버려, 끝까지 내려도 안 본 것이 된다.
 */
export function useTipInView() {
  const tabSpace = useTabSpace();
  const at = useRef({ line: Infinity, height: 0, y: 0 });
  const [seen, setSeen] = useState(false);
  const look = (v: Partial<typeof at.current>) => {
    const { line, height, y } = Object.assign(at.current, v);
    setSeen(y + height > line);
  };
  return {
    scroll: {
      onLayout: (e: LayoutChangeEvent) => look({ height: e.nativeEvent.layout.height }),
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => look({ y: e.nativeEvent.contentOffset.y }),
      scrollEventThrottle: 16,
    },
    tip: {
      seen,
      onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => look({ line: layout.y + layout.height / 2 + tabSpace }),
    },
  };
}

/** 이만큼 화면에 머물러야 본 것으로 친다 — 스쳐 지나간 것은 세지 않는다 */
const SEEN_MS = 800;

/** ids: 오늘 할 종목, done 이면 오늘 한 종목. note: 제목 밑 한 줄(첫 운동 전에만). seen · onLayout 은 useTipInView 의 것 */
export function TodayTip({ ids, done, phase, note, seen, onLayout }: {
  ids: string[]; done: boolean; phase?: Phase; note?: string; seen: boolean; onLayout: (e: LayoutChangeEvent) => void;
}) {
  useThemeMode();
  const router = useRouter();
  const guides = useGuides();
  const { ready, shown, opened, markShown } = useGuideFeedStore();
  const tip = ready ? pickTip(guides, exByIds(ids), phase, { shown, opened }) : null;
  const ig = tip?.guide.ig;
  // 카드가 맨 아래라 홈을 열기만 해서는 안 보인다 — 보인 편만 '나온 편'으로 적는다. 안 그러면 오늘 운동에 맞는 편이 안 보인 채 지나간다
  const marked = !!ig && shown[ig] === dayNumber(new Date());
  useFocusEffect(useCallback(() => {
    if (!ig || !seen || marked) return undefined;
    const timer = setTimeout(() => markShown(ig), SEEN_MS);
    return () => clearTimeout(timer);
  }, [ig, seen, marked, markShown]));
  if (!tip) return null;

  const { guide, move, part } = tip;
  const why = move ? (done ? t('오늘 한 {name}', { name: move }) : t('오늘 할 {name}', { name: move }))
    : part ? (done ? t('오늘 한 {part} 운동', { part }) : t('오늘 할 {part} 운동', { part })) : '';
  return (
    <View onLayout={onLayout}>
      <View style={s.row}>
        <Text style={s.title} accessibilityRole="header">오늘의 팁</Text>
        <PressableScale onPress={() => router.push('/library/guides')} accessibilityRole="button"
          accessibilityLabel={t('팁 전체 보기')} hitSlop={14}>
          <Text style={s.more}>전체 보기 ›</Text>
        </PressableScale>
      </View>
      {note ? <Text style={s.note}>{note}</Text> : null}
      <GuideCard guide={guide} onPress={() => { markShown(guide.ig); openGuide(guide); }} kicker={why} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12, marginTop: 6 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  more: { fontSize: 13, fontWeight: '600', color: colors.mid },
  note: { fontSize: 14, color: colors.mid, lineHeight: 22, marginBottom: 12 },
}));
