/**
 * 코치 답 아래의 '운동 조절' 버튼(12/25) — 방금 한 말에 아픈 곳 · 나은 곳 · 시간 · 컨디션이 있을 때만 뜬다.
 * 누르면 그 값이 골라진 채로 운동 조절 시트가 열리고, [이대로 하기]를 눌러야 오늘 운동이 바뀐다. 이미 그렇게 되어 있으면 뜨지 않는다.
 * 바꾼 뒤에는 말없이 사라지지 않고 '오늘 운동에 넣었어요'가 되어 운동 탭으로 이어진다.
 * 오늘 한 말에만 뜬다. 말에서 찾는 일은 utils/coachAsk.ts(기기 안에서만), 누르면 어떻게 되는지는 utils/tunePlan.ts(코치에게도 같은 값을 보낸다).
 */
import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text } from './Text';
import { TodaySheet } from './TodaySheet';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useAppStore, useRestPrefs } from '../stores/appStore';
import { useCareDay } from '../hooks/useCareDay';
import { useDayIds, useTodayDay } from '../hooks/useTodayDay';
import { tuneAsk } from '../utils/coachAsk';
import { daySets } from '../utils/prescription';
import { doneToday } from '../utils/stats';
import { fitCtx, todayOf } from '../utils/todayFit';
import { planTune, type TunePlan } from '../utils/tunePlan';
import { t } from '../i18n';

export function CoachTune({ question, at, before }: { question: string; at?: number; before?: readonly string[] }) {
  useThemeMode();
  /** 연 순간의 계획 — 시트에서 고르는 사이 값이 바뀌어도 시트를 갈아 끼우지 않는다 */
  const [open, setOpen] = useState<TunePlan | null>(null);
  const [applied, setApplied] = useState(false);
  const today = useCareDay();
  const prev = before?.join('\n') ?? '';
  const ask = useMemo(() => tuneAsk(question, at, prev ? prev.split('\n') : []), [question, at, today, prev]);
  const care = useAppStore((s) => s.care);
  const session = useAppStore((s) => s.session);
  const plan = useAppStore((s) => s.plan);
  const logs = useAppStore((s) => s.logs);
  const profile = useAppStore((s) => s.profile);
  const prefs = useRestPrefs();
  const { idx: dayIdx } = useTodayDay();
  const day = plan?.days[dayIdx];
  const ids = useDayIds(dayIdx);
  const tune = useMemo(
    () => planTune(ask, { ids, ctx: fitCtx(profile, prefs, day?.sets), session, today: todayOf(care, today), now: Date.now(), done: doneToday(logs) }),
    [ask, ids, profile, prefs, day?.sets, session, care, today, logs],
  );
  if (!ask) return null;
  if (applied && !open) {
    return (
      <PressableScale haptic="select" style={s.btn} onPress={() => router.navigate('/tabs/plan')} accessibilityRole="button">
        <Ionicons name="checkmark" size={16} color={colors.ink} />
        <Text style={s.txt} numberOfLines={2} maxFontSizeMultiplier={1.3}>오늘 운동에 넣었어요</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </PressableScale>
    );
  }
  const show = open ?? tune;
  if (!show) return null;
  const words = show.label;
  return (
    <>
      <PressableScale haptic="select" style={s.btn} onPress={() => setOpen(show)} accessibilityRole="button" accessibilityLabel={[t('운동 조절'), words].join(' · ')}>
        <Ionicons name="options-outline" size={16} color={colors.ink} />
        <Text noTr style={s.txt} numberOfLines={2} maxFontSizeMultiplier={1.3}>{words}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </PressableScale>
      {open ? (
        <TodaySheet preset={open.next} onClose={() => setOpen(null)} onApplied={() => setApplied(true)}
          {...(session || !day || !plan ? {} : { ids, own: daySets(day), days: plan.days, dayIdx })} />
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
