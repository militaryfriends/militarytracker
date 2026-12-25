/**
 * 워치 운동 — 최근 7일 막대 + 날짜로 묶은 목록. 숫자는 전부 건강 앱에서 읽은 기록에서 계산한다.
 * 계산은 src/utils/watchWorkouts.ts(weekBars · groupByDay).
 */
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { EASE, FONT, PressableScale, Skeleton } from '../../ui';
import { fmtDate, fmtNum, t } from '../../i18n';
import {
  WATCH_KEEP, WATCH_KIND_NAME, WATCH_MAX, clockText, distanceText, durationText, groupByDay, minutesText, paceText, weekBars, weekComplete, type DayBar,
} from '../../utils/watchWorkouts';
import type { ExternalWorkout } from '../../services/health';

const DOW = ['월', '화', '수', '목', '금', '토', '일'];
const BAR_MAX = 44;
/** 운동한 날은 짧아도 점과 구별되게 */
const BAR_MIN = 7;
const BAR_NONE = 2;

export function WatchSection({ rows, hearts, busy, onImport }: {
  /** null = 읽는 중 */
  rows: ExternalWorkout[] | null;
  /** 운동 id → 평균 심박 */
  hearts: Record<string, number>;
  busy: boolean;
  onImport: () => void;
}) {
  useThemeMode();
  const now = new Date();
  // 막대 · 합계는 읽어 온 것 전부로 세고, 목록에는 최근 WATCH_MAX 개만 보인다
  const week = rows && weekComplete(rows, now, WATCH_KEEP) ? weekBars(rows, now) : null;
  const list = rows ? rows.slice(0, WATCH_MAX) : [];
  return (
    <View>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">워치 운동</Text>
        {week?.count ? (
          <Text style={s.sum} numberOfLines={1}>{t('최근 7일 {n}번 · {time}', { n: week.count, time: minutesText(week.min) })}</Text>
        ) : null}
      </View>
      {!rows ? (
        <View style={s.wait}>
          <Skeleton height={44} radius={8} />
          <Skeleton height={44} radius={8} />
        </View>
      ) : rows.length ? (
        <>
          {week?.count ? <Bars days={week.days} count={week.count} /> : null}
          {groupByDay(list, now).map((g) => (
            <View key={g.ago} style={s.group}>
              <Text style={s.day} accessibilityRole="header">
                {g.ago === 0 ? '오늘' : g.ago === 1 ? '어제' : fmtDate(g.rows[0].start, { month: 'long', day: 'numeric' })}
              </Text>
              {g.rows.map((w, i) => <Row key={w.id} w={w} heart={hearts[w.id]} first={i === 0} />)}
            </View>
          ))}
        </>
      ) : (
        <>
          <Text style={s.empty}>워치로 운동하면 여기에 자동으로 떠요</Text>
          <PressableScale style={s.btn} onPress={onImport} disabled={busy} dimDisabled={false} accessibilityRole="button"
            accessibilityLabel={t('워치 운동 가져오기')} accessibilityState={{ disabled: busy, busy }}>
            {busy ? <ActivityIndicator size="small" color={colors.mid} /> : <Text style={s.btnTxt}>워치 운동 가져오기</Text>}
          </PressableScale>
        </>
      )}
    </View>
  );
}

function Bars({ days, count }: { days: DayBar[]; count: number }) {
  useThemeMode();
  const top = Math.max(1, ...days.map((d) => d.min));
  return (
    <View style={s.bars} accessible accessibilityRole="image" accessibilityLabel={t('최근 7일 운동 {n}번', { n: count })}>
      {days.map((d, i) => (
        <View key={d.ago} style={s.col}>
          <View style={s.slot}>
            <Bar order={i} today={d.ago === 0}
              height={d.min > 0 ? Math.max(BAR_MIN, Math.round((BAR_MAX * d.min) / top)) : BAR_NONE} />
          </View>
          <Text style={[s.dow, d.ago === 0 && s.dowToday]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{DOW[d.dow]}</Text>
        </View>
      ))}
    </View>
  );
}

function Bar({ height, today, order }: { height: number; today: boolean; order: number }) {
  useThemeMode();
  const reduce = useReducedMotion();
  const h = useSharedValue(reduce ? height : BAR_NONE);
  useEffect(() => {
    h.value = reduce ? height : withDelay(30 * order, withTiming(height, { duration: 420, easing: EASE.out }));
  }, [height, order, reduce, h]);
  const grow = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[s.bar, today && s.barToday, grow]} />;
}

function Row({ w, heart, first }: { w: ExternalWorkout; heart?: number; first: boolean }) {
  useThemeMode();
  const meta = [
    clockText(w.start),
    distanceText(w.distanceM),
    paceText(w),
    w.kcal ? `${fmtNum(Math.round(w.kcal))}kcal` : null,
    heart ? t('심박 {n}', { n: heart }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={[s.row, first && s.rowFirst]} accessible>
      <View style={s.rowTop}>
        <Text style={s.name} numberOfLines={1}>{WATCH_KIND_NAME[w.kind]}</Text>
        <Time text={durationText(w)} />
      </View>
      <Text style={s.meta} numberOfLines={1}>{meta}</Text>
    </View>
  );
}

/** '1시간 5분' — 숫자만 크게(숫자 글꼴에는 한글이 없다) */
function Time({ text }: { text: string }) {
  useThemeMode();
  return (
    <Text style={s.time} numberOfLines={1}>
      {text.split(/(\d+)/).filter(Boolean).map((p, i) => <Text key={i} style={/\d/.test(p) ? s.timeNum : s.timeUnit}>{p}</Text>)}
    </Text>
  );
}

const s = themed(() => StyleSheet.create({
  // 좁은 화면 · 긴 말(영어 320 폭)에서는 합계가 제목 아래 줄로 내려간다. 예전엔 제목이 두 줄이 되고 합계가 잘렸다(12/25)
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  title: { fontSize: 19, lineHeight: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, flexShrink: 0 },
  sum: { fontSize: 12, lineHeight: 18, color: colors.mid, flexShrink: 1 },
  wait: { gap: 10, marginTop: 14 },

  bars: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  col: { width: 32, alignItems: 'center' },
  slot: { height: BAR_MAX, justifyContent: 'flex-end' },
  // panel3 는 검정 바탕에서 거의 안 보인다 — 한 단계 밝은 회색
  bar: { width: 7, borderRadius: 3.5, backgroundColor: colors.line2 },
  barToday: { backgroundColor: colors.ink },
  dow: { fontSize: 11, lineHeight: 14, color: colors.muted, marginTop: 8 },
  dowToday: { color: colors.ink, fontWeight: '700' },

  group: { marginTop: 24 },
  day: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.muted },
  row: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 13 },
  rowFirst: { borderTopWidth: 0, paddingTop: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  name: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  time: { fontSize: 20, lineHeight: 26, color: colors.ink, flexShrink: 0 },
  timeNum: { fontFamily: FONT.num, fontSize: 21, color: colors.ink },
  timeUnit: { fontSize: 12, fontWeight: '600', color: colors.mid },
  // 오른쪽 시간 밑까지 한 줄을 다 쓴다 — 320 폭에서도 심박까지 덜 잘리게
  meta: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 1 },

  empty: { fontSize: 14, lineHeight: 21, color: colors.mid, marginTop: 10 },
  btn: {
    alignSelf: 'flex-start', minHeight: 44, minWidth: 140, paddingHorizontal: 16, marginTop: 14, borderRadius: 12,
    borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center',
  },
  btnTxt: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
}));
