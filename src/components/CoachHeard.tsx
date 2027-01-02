/** 말풍선 아래 한 줄(12/29) — 그 말에서 코치가 들은 것. 누르면 코치 창이 열리고, 담은 뒤에는 '식단에 담았어요 · 되돌리기'가 된다 */
import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { useAppStore } from '../stores/appStore';
import { openAsk } from '../stores/coachAskStore';
import { useToday } from '../hooks/useToday';
import { useCareDay } from '../hooks/useCareDay';
import { askNowCtx, canUndoKit, canUndoMeal, canUndoMove, canUndoStyle, undoMealNote, undoMoveNote, undoProfileNote, undoStyleNote } from '../services/coachDo';
import { alive, type CoachNote } from '../utils/coachBook';
import { quietChat } from '../utils/coachAsk';
import { saySorry } from '../utils/sorry';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { t, tr } from '../i18n';

const todo = (n: CoachNote): string => ({
  meal: t('식단에 담기'), move: t('루틴에 반영하기'), weight: t('오늘 체중에 적기'), avoid: t('못 먹는 음식에 넣기'), kit: t('가진 기구 고치기'), style: t('루틴에 반영하기'),
}[n.kind]);

export function CoachHeard({ at, side }: { at: number | undefined; side: 'user' | 'coach' }) {
  useThemeMode();
  const router = useRouter();
  const all = useAppStore((s) => s.coachBook.notes);
  const [plan, only, logs, meals, weights, profile, session] = [
    useAppStore((s) => s.plan), useAppStore((s) => s.todayOnly), useAppStore((s) => s.logs), useAppStore((s) => s.meals),
    useAppStore((s) => s.weights), useAppStore((s) => s.profile), useAppStore((s) => s.session),
  ];
  const today = useToday();
  const care = useCareDay();
  // 조금 전에 위기 · 섭식 이야기를 했으면 담자는 줄을 거둔다(utils/coachAsk.quietAfter)
  const quiet = useAppStore((s) => quietChat(s.chat));
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => {
    if (!at) return [];
    const now = askNowCtx();
    return all.filter((n) => n.at === at).map((n) => ({ n, live: alive(n, now) }));
  }, [at, all, plan, only, logs, meals, weights, profile, session, today, care]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return null;
  // 한 말에서 두 끼가 나왔으면 한 창에서 같이 묻는다
  const live = quiet ? [] : rows.filter((x) => x.live);
  const lines = live.filter((x, i) => x.n.kind !== 'meal' || live.findIndex((y) => y.n.kind === 'meal') === i);
  const ids = (n: CoachNote) => (n.kind === 'meal' ? live.filter((x) => x.n.kind === 'meal').map((x) => x.n.id) : [n.id]);
  const done = rows.filter((x) => x.n.state === 'done' && (
    x.n.kind === 'meal' ? meals.some((m) => x.n.kind === 'meal' && m.createdAt === x.n.rec) : x.n.kind === 'move' ? canUndoMove(x.n) : x.n.kind === 'style' ? canUndoStyle(x.n) : x.n.kind === 'kit' && canUndoKit(x.n)
  ));
  const undo = async (n: CoachNote) => {
    if (busy) return;
    setBusy(true);
    try { if (n.kind === 'meal') await undoMealNote(n.id); else if (n.kind === 'style') undoStyleNote(n.id); else if (n.kind === 'kit') await undoProfileNote(n.id); else undoMoveNote(n.id); } catch {
      saySorry('undo');
    } finally { setBusy(false); }
  };
  return (
    <View style={side === 'user' ? s.right : s.left}>
      {lines.map(({ n }) => (
        <PressableScale key={n.id} haptic="select" style={s.row} hitSlop={4} onPress={() => { Keyboard.dismiss(); openAsk({ notes: ids(n) }); }} accessibilityRole="button">
          <Text style={s.go}>{todo(n)} ›</Text>
        </PressableScale>
      ))}
      {done.map(({ n }) => (
        <View key={n.id} style={s.row}>
          <PressableScale haptic="select" hitSlop={6} style={s.shrink} onPress={() => router.navigate(n.kind === 'meal' ? '/tabs/diet' : '/tabs/plan')} accessibilityRole="link">
            <Text style={s.go}>{n.kind === 'meal' ? t('{sl}에 담았어요', { sl: tr(meals.find((m) => m.createdAt === n.rec)?.t ?? n.slot) }) : t('루틴에 반영했어요')} ›</Text>
          </PressableScale>
          {n.kind !== 'meal' || canUndoMeal(n) ? (
            <PressableScale hitSlop={10} onPress={() => void undo(n)} disabled={busy} accessibilityRole="button">
              <Text style={s.undo}>되돌리기</Text>
            </PressableScale>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  right: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '88%', paddingRight: 6 },
  left: { alignSelf: 'flex-start', maxWidth: '88%', paddingLeft: 6 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 16 },
  shrink: { flexShrink: 1 },
  go: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
