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
import { PressableScale, haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { showAlert } from '../utils/alert';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { undockSession } from '../stores/sessionDock';
import { useCareDay } from '../hooks/useCareDay';
import { useTodayDay } from '../hooks/useTodayDay';
import { commitPlan } from '../services/sync';
import { kitOf } from '../data/equipment';
import { careDay, todayOf } from '../utils/todayFit';
import { coachMove, movedAt, moveFresh, type CoachMove, type CoachMoved } from '../utils/coachEx';
import { planAsk } from '../utils/coachAsk';
import { askTopic } from '../utils/coachTopic';
import { doneBy, doneToday } from '../utils/stats';
import { addExercise, removeExercise } from '../utils/planAddons';
import { swapInDay } from '../utils/planEdit';
import { addedWords, addWords, swappedWords, swapWords } from '../utils/dayWords';
import type { CoachMessage } from '../services/aiService';
import type { Plan } from '../types';
import { t, tr } from '../i18n';

const todoWords = (m: CoachMove, name: string): string => {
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
  const now = useMemo(() => session?.data.map((d) => d.id) ?? null, [session]);
  const logs = useAppStore((st) => st.logs);
  const talk = said.join('\n');
  const { ok, topic } = useMemo(() => {
    const before = talk.split('\n');
    const ask = before.pop() ?? '';
    return { ok: planAsk(ask, before), topic: askTopic([...before, ask], tr) };
  }, [talk]);
  const move = useMemo(() => {
    // 한 번 누른 답은 끝이다 — 운동이 끝나거나 그 날을 손으로 고친 뒤에 다른 버튼으로 다시 살아나지 않게
    if (!ok || msg.moved) return null;
    const m = coachMove(msg.next, {
      plan, today, now, during: !!msg.during, past: !!msg.during && msg.during !== session?.startedAt, done: !!msg.at && doneBy(logs, msg.at), want: msg.want, change: msg.change, topic, left: session?.data.filter((d) => d.sets.some((x) => !x.done)).map((d) => d.id),
      place: profile?.env ?? 'gym', kit: profile ? kitOf(profile) : undefined,
      pain: session?.fit?.pain ?? todayOf(care, day).pain, show: tr,
    });
    // 오늘 운동을 이미 끝냈으면 '오늘은 다른 날'을 권하지 않는다
    return m && moveFresh(m, msg.at, Date.now(), careDay) && !(m.kind === 'day' && doneToday(logs)) ? m : null;
  }, [msg.next, msg.want, msg.change, msg.at, msg.moved, msg.during, plan, today, now, session, profile, care, day, logs, ok, topic]);
  if (!msg.next) return null;

  const moved = msg.moved;
  const at = moved && moveFresh(moved, msg.at, Date.now(), careDay) ? movedAt(moved, { plan, today, now, run: session?.startedAt }) : -1;

  const mark = (m: CoachMoved | null) => useAppStore.getState().markCoachMove(msg, m);
  function save(fn: (p: Plan) => Plan) {
    void commitPlan(uid!, fn).then((r) => {
      // 오프라인은 알리지 않는다(기기에 남고 연결되면 올라간다) — 서버가 거절했을 때만
      if (r === 'rejected') showAlert('저장하지 못했어요', '서버가 이 변경을 받지 않았어요. 다음에 앱을 열면 서버의 루틴으로 돌아가요.');
    });
  }
  function apply(m: CoachMove) {
    const st = useAppStore.getState();
    const name = plan!.days[m.day].name;
    if (m.kind === 'day') {
      st.pickDay(m.day);
      mark({ kind: 'day', where: 'plan', day: name, ins: [], was: today, wasDay: plan!.days[today].name });
    } else if (m.kind === 'swap') {
      if (m.where === 'now') {
        const pos = now!.indexOf(m.out);
        const { startedAt: run, data } = st.session!;
        st.swapExercise(m.in, pos);
        mark({ kind: 'swap', where: 'now', day: name, ins: [m.in], out: m.out, run, sets: data[pos].sets });
      } else {
        save((p) => swapInDay(p, m.day, m.out, m.in));
        mark({ kind: 'swap', where: 'plan', day: name, ins: [m.in], out: m.out, at: m.day, ids: swapInDay(plan!, m.day, m.out, m.in).days[m.day].ids });
      }
    } else {
      const put = (p: Plan) => m.ins.reduce((q, id) => addExercise(q, m.day, id), p);
      if (m.where === 'now') {
        if (!m.ins.every((id) => st.appendExercise(id, true, m.sets))) return; // 한 번에 할 수 있는 종목 수가 찼다 — 넣었다고 하지 않는다
      } else save(put);
      mark({ kind: 'add', where: m.where, day: name, ins: m.ins, ...(m.where === 'plan' ? { at: m.day, ids: put(plan!).days[m.day].ids } : { run: st.session!.startedAt }) });
    }
    haptic.success();
  }
  function undo(m: CoachMoved) {
    const st = useAppStore.getState();
    if (m.kind === 'day') st.pickDay(m.was ?? null);
    else if (m.where === 'now') {
      if (!st.undoCoachEx(m.ins, m.out, m.sets)) {
        showAlert('이미 시작한 종목이에요', '적은 세트가 있어서 그대로 뒀어요. 운동 화면에서 바꿀 수 있어요.');
        return;
      }
    } else if (m.out) save((p) => swapInDay(p, at, m.ins[0], m.out!));
    else save((p) => m.ins.reduce((q, id) => removeExercise(q, at, q.days[at]?.ids.indexOf(id) ?? -1), p));
    mark(null);
  }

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
          <PressableScale hitSlop={10} onPress={() => undo(moved)} accessibilityRole="button">
            <Text style={s.undo}>되돌리기</Text>
          </PressableScale>
        </View>
      ) : move ? (
        <PressableScale style={s.btn} onPress={() => apply(move)} accessibilityRole="button">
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
