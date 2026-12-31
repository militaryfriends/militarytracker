/**
 * 코치 '다음 행동' 카드(12/28 대표: "각 탭이 모두 유기적으로 연결") — 그 줄이 앱이 대신 할 수 있는 일이면 바로 아래 버튼 하나로 끝낸다.
 * "시티드 케이블로우 대신 덤벨로우" → [상체 A 날에서 바꾸기] → '상체 A 날에서 바꿨어요 ›  되돌리기'.
 * 코치가 스스로 루틴을 바꾸는 일은 없다. 무엇을 할 수 있는지는 utils/coachEx.ts 가 읽고, 확실하지 않으면 예전처럼 글만 보인다.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { CoachText } from './CoachText';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { undockSession } from '../stores/sessionDock';
import { useCareDay } from '../hooks/useCareDay';
import { useTodayDay } from '../hooks/useTodayDay';
import type { CoachMove, CoachMoved } from '../utils/coachEx';
import { addedWords, addWords, swappedWords, swapWords } from '../utils/dayWords';
import { applyCoachMove, liveMove, movedNow, undoCoachMove } from '../services/coachMoves';
import type { CoachMessage } from '../services/aiService';
import { t, tr } from '../i18n';

export const todoWords = (m: CoachMove, name: string): string => {
  if (m.kind === 'day') return t('오늘 {d} 하기', { d: tr(name) });
  if (m.where === 'now') return m.kind === 'swap' ? t('지금 운동에서 바꾸기') : t('지금 운동에 넣기');
  return m.kind === 'swap' ? swapWords(name) : addWords(name);
};
const doneWords = (m: CoachMoved): string => {
  if (m.kind === 'day') return t('오늘 운동은 {d}', { d: tr(m.day) });
  if (m.where === 'now') return m.kind === 'swap' ? t('지금 운동에서 바꿨어요') : t('지금 운동에 넣었어요');
  return m.kind === 'swap' ? swappedWords(m.day) : addedWords(m.day);
};

/** said: 이 답 앞에 회원이 한 말들(오래된 것부터, 마지막이 이 답의 질문) */
export function CoachNext({ msg, said }: { msg: CoachMessage; said: readonly string[] }) {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid);
  const plan = useAppStore((st) => st.plan);
  const session = useAppStore((st) => st.session);
  const care = useAppStore((st) => st.care);
  const profile = useAppStore((st) => st.profile);
  const day = useCareDay();
  const { idx: today } = useTodayDay();
  const logs = useAppStore((st) => st.logs);
  const talk = said.join('\n');
  // 계산은 지금 스토어를 읽는다 — 아래 값들이 바뀌면 다시 본다(services/coachMoves.ts, 코치 창도 같은 것을 쓴다)
  const move = useMemo(
    () => liveMove(msg, talk.split('\n')),
    [msg, talk, plan, today, session, profile, care, day, logs], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!msg.next) return null;

  const moved = msg.moved;
  const at = movedNow(msg);

  return (
    <View style={s.card}>
      <Text style={s.lbl}>다음 행동</Text>
      <CoachText style={s.txt}>{msg.next}</CoachText>
      {!uid ? null : moved && at >= 0 ? (
        <View style={s.done}>
          <PressableScale haptic="select" hitSlop={10} style={s.go} accessibilityRole="link"
            onPress={() => (moved.where === 'now' ? undockSession() : router.navigate(`/tabs/plan?day=${at}`))}>
            <Text style={s.goTxt}>{doneWords(moved)} ›</Text>
          </PressableScale>
          <PressableScale hitSlop={10} onPress={() => undoCoachMove(uid, msg)} accessibilityRole="button">
            <Text style={s.undo}>되돌리기</Text>
          </PressableScale>
        </View>
      ) : move ? (
        <PressableScale style={s.btn} onPress={() => applyCoachMove(uid, msg, move)} accessibilityRole="button">
          <Text style={s.btnTxt}>{todoWords(move, plan!.days[move.day].name)}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    alignSelf: 'flex-start', maxWidth: '88%', marginTop: 8,
    borderWidth: 1, borderColor: colors.line2, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 9,
  },
  lbl: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 0.3 },
  txt: { fontSize: 14, fontWeight: '700', color: colors.ink, lineHeight: 20, marginTop: 2 },
  btn: {
    minHeight: 44, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 14, paddingVertical: 8, marginTop: 10, marginBottom: 3,
  },
  btnTxt: { fontSize: 14, fontWeight: '700', color: colors.bg, textAlign: 'center' },
  done: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 4 },
  go: { flexShrink: 1 },
  goTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
