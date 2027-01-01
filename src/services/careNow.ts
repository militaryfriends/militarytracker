/**
 * 챙긴 일을 적고 되돌리는 곳(12/30 케어). 적는 모양과 규칙은 utils/careLog.ts, 글은 data/careTalk.ts.
 * 전부 기기 안에서만 — 회원이 눌러 바뀐 뒤에만 부른다. 서버도 AI 도 부르지 않는다.
 */
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { careDay } from '../utils/todayFit';
import { CARDIO_DAY_IDX } from '../data/cardio';
import type { AvoidNote } from '../utils/coachBook';
import { normLog, whyNow, type SwapWhy } from '../utils/careLog';
import { hurtSaid } from '../utils/careFollow';
import { endRest, startRest } from '../utils/restDays';
import { weekRun } from '../utils/stageCheer';
import { callName, callsNow } from '../utils/callName';
import type { Joint } from '../data/joints';
import { trained } from '../utils/pt';
import { saySorry } from '../utils/sorry';
import { undoProfileNote } from './coachDo';
import { savePlanEdit } from './coachMoves';

const edit = (p: Partial<ReturnType<typeof normLog>>) => useAppStore.getState().editLog((l) => ({ ...l, ...p }));
const logNow = () => normLog(useAppStore.getState().careLog);

/** 바꿔 준 종목 — 두 번 해 본 날 물어보려고 */
export const noteTried = (pairs: readonly [number, string, string][]) => {
  if (pairs.length) edit({ tried: { on: careDay(), list: pairs.map(([day, from, to]) => ({ day, from, to })) } });
};
export const noteSwap = (w: Omit<SwapWhy, 'on'>) => { edit({ swap: { ...w, on: careDay() } }); noteTried(w.pairs); };
/** 아프다고 말한 곳 · 나았다고 한 곳 */
export const noteHurt = (j: readonly Joint[], at?: number) => edit({ hurt: hurtSaid(logNow().hurt, j, careDay(at)) });
/** 괜찮다고 했다 — 물어본 곳만 닫는다. 안 주면 전부 */
export const closeHurt = (j?: readonly Joint[]) => {
  const { hurt } = logNow();
  const left = hurt && j ? hurt.j.filter((x) => !j.includes(x)) : [];
  edit({ hurt: hurt && left.length ? { ...hurt, j: left } : null });
};
export const noteHeavy = (ex: string) => edit({ heavy: { on: careDay(), ex } });
export const closeTried = () => edit({ tried: null });
/** 오늘 그 종목을 가볍게 — 되돌리는 일을 돌려준다. kg 이 0 이면 그대로 하기로 한 것(다시 묻지 않는다) */
export function easeToday(kg: number): () => void {
  const was = logNow().heavy;
  edit({ heavy: was && kg > 0 ? { ...was, go: { on: careDay(), kg } } : null });
  return () => { if (kg > 0) edit({ heavy: was }); };
}
/** 못 먹는 음식에 넣은 뒤 */
export const noteFood = (n: AvoidNote) => edit({ food: { on: careDay(), words: n.words, note: n.id, now: useAppStore.getState().profile?.allergy ?? '' } });

/** 그때와 지금을 말했다 */
export const noteThen = (ex: string) => edit({ then: [...logNow().then, { ex, on: careDay() }] });
/** 코치가 부르는 이름 — 빈 글이면 부르지 않는다 */
export const setCallName = (name: string) => edit({ name });
/** 이번 말에서 부를 이름. 부르면 오늘은 부른 것으로 적는다 */
export function nameNow(o: { id: string; cheer?: boolean; first: boolean }): string {
  const log = logNow();
  const today = careDay();
  const name = callName(log.name, useAuthStore.getState().user?.displayName);
  if (!name || !callsNow({ ...o, today, called: log.called })) return '';
  edit({ called: today });
  return name;
}

/** 며칠 쉬어 간다 — 되돌리는 일을 돌려준다. 알림은 탭 화면이 이 값을 보고 다시 예약한다 */
export function pauseFor(days: number): () => void {
  const was = logNow().rests;
  edit({ rests: startRest(was, days, careDay(), Date.now()) });
  return () => edit({ rests: was });
}
/** 그만큼 쉬고 돌아온 날 운동하면 주 연속이 정말 이어지나 — 그럴 때만 그대로 두겠다고 말한다 */
export function keepsRun(days: number): boolean {
  const next = startRest(logNow().rests, days, careDay(), Date.now());
  const back = next[next.length - 1].back;
  const dates = useAppStore.getState().logs.filter((l) => l.dayIdx !== CARDIO_DAY_IDX && trained(l)).map((l) => l.date);
  return weekRun([...dates, back], back, true, next) > 1;
}
/** 쉬기를 지금 끝낸다 — 되돌리는 일을 돌려준다 */
export function restDone(): () => void {
  const was = logNow().rests;
  edit({ rests: endRest(was, careDay()) });
  return () => edit({ rests: was });
}

/** 방금 바꾼 오늘 운동을 되돌리는 일 — 바꾸기 전에 불러 둔다. 그 사이 바꾼 이름 · 쉬기는 건드리지 않는다 */
export function todayBack(): () => void {
  const { care } = useAppStore.getState();
  const { why, hurt } = logNow();
  return () => { useAppStore.setState({ care }); edit({ why, hurt }); };
}
/** 오늘 운동을 바꾸기 전으로 */
export function undoToday(): void {
  const st = useAppStore.getState();
  const w = whyNow(st.careLog, st.care, careDay());
  if (!w || st.session) return;
  useAppStore.setState({ care: w.was });
  edit({ why: null, hurt: w.hurt });
}
/** 그 뒤 손대지 않았을 때만 되돌릴 수 있다 */
export function canUndoSwap(w: SwapWhy): boolean {
  const { plan, session, coachBook } = useAppStore.getState();
  if (session) return false;
  if (w.kind !== 'kit') return !!w.was && !!w.ids && plan?.days[w.pairs[0][0]]?.ids.join() === w.ids;
  return coachBook.notes.some((n) => n.id === w.note && n.state === 'done');
}
/** 바꾼 루틴을 되돌린다 — 기구 때문에 바꾼 것이면 적어 둔 기구까지 */
export function undoSwap(): void {
  const w = logNow().swap;
  const uid = useAuthStore.getState().user?.uid;
  if (!w || !uid || !canUndoSwap(w)) return;
  if (w.kind !== 'kit') {
    savePlanEdit(uid, (p) => ({ ...p, days: p.days.map((d, i) => (i === w.pairs[0][0] ? w.was! : d)) }));
    edit({ swap: null });
  } else void undoProfileNote(w.note!).then(() => edit({ swap: null })).catch(() => saySorry('undo'));
}
export const canUndoFood = (): boolean => {
  const { profile, coachBook } = useAppStore.getState();
  const w = logNow().food;
  return !!w && (profile?.allergy ?? '') === w.now && coachBook.notes.some((n) => n.id === w.note && n.state === 'done');
};
export function undoFood(): void {
  const w = logNow().food;
  if (w && canUndoFood()) void undoProfileNote(w.note).then(() => edit({ food: null })).catch(() => saySorry('undo'));
}
