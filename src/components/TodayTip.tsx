/**
 * 오늘의 팁 — 홈 맨 아래. 오늘 할(끝냈으면 한) 운동에 맞는 릴스 한 편, 없으면 정보형(고르는 법: src/utils/guidePick.ts).
 * 글로 된 '오늘의 팁' 카드와 '오늘의 가이드'를 하나로 합쳤다(2026-12-24 대표 "오늘의 팁 이런 식으로 가도 되지 않을까") —
 * 글 카드는 바로 위 '오늘 할 일'에 있는 말을 되풀이했다. 유료 'AI 코치'와 이름을 겹치지 않는다.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { GuideCard } from './GuideCard';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { exByIds } from '../data/exercises';
import { useGuideFeedStore, useGuides } from '../stores/guideFeedStore';
import { dayNumber, pickTip } from '../utils/guidePick';
import { openGuide } from '../utils/openGuide';
import type { Phase } from '../utils/projection';
import { t } from '../i18n';

/** ids: 오늘 할 종목, done 이면 오늘 한 종목 */
export function TodayTip({ ids, done, phase }: { ids: string[]; done: boolean; phase?: Phase }) {
  useThemeMode();
  const router = useRouter();
  const guides = useGuides();
  const { ready, shown, opened, markShown } = useGuideFeedStore();
  const tip = ready ? pickTip(guides, exByIds(ids), phase, { shown, opened }) : null;
  const ig = tip?.guide.ig;
  const today = dayNumber(new Date());
  useEffect(() => { if (ig) markShown(ig); }, [ig, today, markShown]);
  if (!tip) return null;

  const { guide, move, part } = tip;
  const why = move ? (done ? t('오늘 한 {name}', { name: move }) : t('오늘 할 {name}', { name: move }))
    : part ? (done ? t('오늘 한 {part} 운동', { part }) : t('오늘 할 {part} 운동', { part })) : '';
  return (
    <>
      <View style={s.row}>
        <Text style={s.title} accessibilityRole="header">오늘의 팁</Text>
        <PressableScale onPress={() => router.push('/library/guides')} accessibilityRole="button"
          accessibilityLabel={t('팁 전체 보기')} hitSlop={14}>
          <Text style={s.more}>전체 보기 ›</Text>
        </PressableScale>
      </View>
      <GuideCard guide={guide} onPress={() => openGuide(guide)} kicker={why} />
    </>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12, marginTop: 6 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  more: { fontSize: 13, fontWeight: '600', color: colors.mid },
}));
