/**
 * 코치 '다음 행동'을 실제로 반영하고 되돌리는 일(12/28 CoachNext 에서 나눔, 12/29) — 코치 탭의 버튼과 코치 창이 같은 길로 간다.
 * 무엇을 할 수 있는지는 utils/coachEx.ts 가 읽는다. 여기는 누른 뒤의 일만.
 */
import { todayDayNow } from '../hooks/useTodayDay';
import { kitOf } from '../data/equipment';
import { useAppStore } from '../stores/appStore';
import { exShown } from '../stores/mediaStore';
import { commitPlan } from './sync';
import type { CoachMessage } from './aiService';
import { planAsk } from '../utils/coachAsk';
import { coachMove, movedAt, moveFresh, type CoachMove, type CoachMoved } from '../utils/coachEx';
import { askTopic } from '../utils/coachTopic';
import { addExercise, removeExercise } from '../utils/planAddons';
import { swapInDay } from '../utils/planEdit';
import { doneBy, doneToday } from '../utils/stats';
import { careDay, todayOf } from '../utils/todayFit';
import { showAlert } from '../utils/alert';
import { saySorry } from '../utils/sorry';
import { haptic } from '../ui';
import type { Plan } from '../types';
import { tr } from '../i18n';

/** 그 답에서 지금 할 수 있는 일 — 없으면 null. said: 그 답 앞에 회원이 한 말들(오래된 것부터) */
export function liveMove(msg: CoachMessage, said: readonly string[]): CoachMove | null {
  // 한 번 누른 답은 끝이다 — 운동이 끝나거나 그 날을 손으로 고친 뒤에 다른 버튼으로 다시 살아나지 않게
  if (!msg.next || msg.moved) return null;
  const before = [...said];
  const ask = before.pop() ?? '';
  if (!planAsk(ask, before)) return null;
  const { plan, session, profile, care, logs } = useAppStore.getState();
  const m = coachMove(msg.next, {
    plan, today: todayDayNow().idx, now: session?.data.map((d) => d.id) ?? null, during: !!msg.during, past: !!msg.during && msg.during !== session?.startedAt, done: !!msg.at && doneBy(logs, msg.at),
    want: msg.want, change: msg.change, topic: askTopic([...before, ask], tr), left: session?.data.filter((d) => d.sets.some((x) => !x.done)).map((d) => d.id),
    place: profile?.env ?? 'gym', kit: profile ? kitOf(profile) : undefined,
    pain: session?.fit?.pain ?? todayOf(care, careDay()).pain, show: tr, shown: exShown,
  });
  // 오늘 운동을 이미 끝냈으면 '오늘은 다른 날'을 권하지 않는다
  return m && moveFresh(m, msg.at, Date.now(), careDay) && !(m.kind === 'day' && doneToday(logs)) ? m : null;
}

/** 루틴을 고쳐 저장한다 — 오프라인은 알리지 않는다(기기에 남고 연결되면 올라간다). 서버가 거절했을 때만 말한다 */
export function savePlanEdit(uid: string, fn: (p: Plan) => Plan): void {
  void commitPlan(uid, fn).then((r) => {
    if (r === 'rejected') saySorry('plan');
  });
}

/** 반영했으면 무엇을 했는지 돌려준다. 못 했으면 null */
export function applyCoachMove(uid: string, msg: CoachMessage, m: CoachMove): CoachMoved | null {
  const st = useAppStore.getState();
  const plan = st.plan;
  if (!plan?.days[m.day]) return null;
  const today = todayDayNow().idx;
  const name = plan.days[m.day].name;
  let moved: CoachMoved;
  if (m.kind === 'day') {
    st.pickDay(m.day);
    moved = { kind: 'day', where: 'plan', day: name, ins: [], was: today, wasDay: plan.days[today].name };
  } else if (m.kind === 'swap') {
    if (m.where === 'now') {
      const pos = st.session?.data.findIndex((d) => d.id === m.out) ?? -1;
      if (!st.session || pos < 0) return null;
      const { startedAt: run, data } = st.session;
      st.swapExercise(m.in, pos);
      moved = { kind: 'swap', where: 'now', day: name, ins: [m.in], out: m.out, run, sets: data[pos].sets };
    } else {
      savePlanEdit(uid, (p) => swapInDay(p, m.day, m.out, m.in));
      moved = { kind: 'swap', where: 'plan', day: name, ins: [m.in], out: m.out, at: m.day, ids: swapInDay(plan, m.day, m.out, m.in).days[m.day].ids };
    }
  } else {
    const put = (p: Plan) => m.ins.reduce((q, id) => addExercise(q, m.day, id), p);
    if (m.where === 'now') {
      if (!st.session || !m.ins.every((id) => st.appendExercise(id, true, m.sets))) return null; // 한 번에 할 수 있는 종목 수가 찼다 — 넣었다고 하지 않는다
    } else savePlanEdit(uid, put);
    moved = { kind: 'add', where: m.where, day: name, ins: m.ins, ...(m.where === 'plan' ? { at: m.day, ids: put(plan).days[m.day].ids } : { run: st.session!.startedAt }) };
  }
  useAppStore.getState().markCoachMove(msg, moved);
  haptic.success();
  return moved;
}

/** 반영한 것이 아직 그대로면 그 날 번호, 아니면 −1 */
export function movedNow(msg: CoachMessage): number {
  const { plan, session } = useAppStore.getState();
  const m = msg.moved;
  return m && moveFresh(m, msg.at, Date.now(), careDay) ? movedAt(m, { plan, today: todayDayNow().idx, now: session?.data.map((d) => d.id) ?? null, run: session?.startedAt }) : -1;
}

export function undoCoachMove(uid: string, msg: CoachMessage): boolean {
  const st = useAppStore.getState();
  const at = movedNow(msg);
  const m = msg.moved;
  if (!m || at < 0) return false;
  if (m.kind === 'day') st.pickDay(m.was ?? null);
  else if (m.where === 'now') {
    if (!st.undoCoachEx(m.ins, m.out, m.sets)) {
      showAlert('이미 시작한 종목이에요', '적은 세트가 있어서 그대로 뒀어요. 운동 화면에서 바꿀 수 있어요.');
      return false;
    }
  } else if (m.out) savePlanEdit(uid, (p) => swapInDay(p, at, m.ins[0], m.out!));
  else savePlanEdit(uid, (p) => m.ins.reduce((q, id) => removeExercise(q, at, q.days[at]?.ids.indexOf(id) ?? -1), p));
  useAppStore.getState().markCoachMove(msg, null);
  return true;
}
