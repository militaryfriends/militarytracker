/**
 * 코치 답 아래의 '운동 조절' 버튼(12/25) — 방금 한 말에 아픈 곳 · 나은 곳 · 시간 · 컨디션이 있을 때만 뜬다.
 * 누르면 그 값이 골라진 채로 운동 조절 시트가 열리고, [이대로 하기]를 눌러야 오늘 운동이 바뀐다. 이미 그렇게 되어 있으면 뜨지 않는다.
 * 바꾼 뒤에는 말없이 사라지지 않고 '오늘 운동에 넣었어요'가 되어 운동 탭으로 이어진다.
 * 오늘 한 말에만 뜬다. 말에서 찾는 일은 utils/coachAsk.ts(기기 안에서만).
 */
import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text } from './Text';
import { TodaySheet, todayWords } from './TodaySheet';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { JOINTS, jointWords } from '../data/joints';
import { useAppStore } from '../stores/appStore';
import { useCareDay } from '../hooks/useCareDay';
import { askToday } from '../utils/coachAsk';
import { careKind } from '../utils/coachCare';
import { nextDayIdx } from '../utils/stats';
import { todayOf, type Today } from '../utils/todayFit';
import { t } from '../i18n';

export function CoachTune({ question, at }: { question: string; at?: number }) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const [applied, setApplied] = useState(false);
  const today = useCareDay();
  // 정해 둔 안내(위기 · 섭식 · 약 …, coachCare)로 답하는 말에는 운동 버튼을 붙이지 않는다
  const ask = useMemo(() => (careKind(question) ? null : askToday(question, at)), [question, at, today]);
  const care = useAppStore((s) => s.care);
  const session = useAppStore((s) => s.session);
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  if (!ask) return null;
  const now: Today = session?.fit ? { pain: session.fit.pain, light: session.fit.light, mins: session.fit.mins } : todayOf(care, today);
  const next: Today = {
    pain: JOINTS.filter((j) => ask.pain.includes(j) || (now.pain.includes(j) && !ask.healed.includes(j))),
    light: now.light || ask.light,
    mins: ask.mins ?? now.mins,
  };
  const same = next.pain.join() === now.pain.join() && next.light === now.light && next.mins === now.mins;
  const dayIdx = plan?.days.length ? nextDayIdx(logs, plan) : -1;
  const day = plan?.days[dayIdx];
  if (applied && !open) {
    return (
      <PressableScale haptic="select" style={s.btn} onPress={() => router.navigate('/tabs/plan')} accessibilityRole="button">
        <Ionicons name="checkmark" size={16} color={colors.ink} />
        <Text style={s.txt} numberOfLines={2} maxFontSizeMultiplier={1.3}>오늘 운동에 넣었어요</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </PressableScale>
    );
  }
  if (!open && (same || (!session && !day))) return null;
  const back = ask.healed.filter((j) => now.pain.includes(j));
  const words = [
    todayWords({ pain: ask.pain, light: ask.light && !now.light, mins: ask.mins }),
    back.length ? t('{j} 쓰는 종목 다시 넣기', { j: jointWords(back) }) : '',
  ].filter(Boolean).join(' · ');
  return (
    <>
      <PressableScale haptic="select" style={s.btn} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={[t('운동 조절'), words].join(' · ')}>
        <Ionicons name="options-outline" size={16} color={colors.ink} />
        <Text noTr style={s.txt} numberOfLines={2} maxFontSizeMultiplier={1.3}>{words}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </PressableScale>
      {open ? (
        <TodaySheet preset={next} onClose={() => setOpen(false)} onApplied={() => setApplied(true)}
          {...(session || !day || !plan ? {} : { ids: day.ids, days: plan.days, dayIdx })} />
      ) : null}
    </>
  );
}

const s = themed(() => StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, maxWidth: '100%',
    borderRadius: 12, borderWidth: 1, borderColor: colors.line2, paddingHorizontal: 14, paddingVertical: 8, marginTop: 8,
  },
  txt: { fontSize: 13.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
}));
