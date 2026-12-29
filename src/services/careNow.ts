/**
 * 챙긴 일을 적고 되돌리는 곳(12/30 케어). 적는 모양과 규칙은 utils/careLog.ts, 글은 data/careTalk.ts.
 * 전부 기기 안에서만 — 회원이 눌러 바뀐 뒤에만 부른다. 서버도 AI 도 부르지 않는다.
 */
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { careDay } from '../utils/todayFit';
import type { AvoidNote } from '../utils/coachBook';
import { normLog, whyNow, type SwapWhy } from '../utils/careLog';
import { saySorry } from '../utils/sorry';
import { undoProfileNote } from './coachDo';
import { savePlanEdit } from './coachMoves';

const edit = (p: Partial<ReturnType<typeof normLog>>) => useAppStore.getState().editLog((l) => ({ ...l, ...p }));
const logNow = () => normLog(useAppStore.getState().careLog);

export const noteSwap = (w: Omit<SwapWhy, 'on'>) => edit({ swap: { ...w, on: careDay() } });
/** 못 먹는 음식에 넣은 뒤 */
export const noteFood = (n: AvoidNote) => edit({ food: { on: careDay(), words: n.words, note: n.id, now: useAppStore.getState().profile?.allergy ?? '' } });

/** 오늘 운동을 바꾸기 전으로 */
export function undoToday(): void {
  const st = useAppStore.getState();
  const w = whyNow(st.careLog, st.care, careDay());
  if (!w || st.session) return;
  useAppStore.setState({ care: w.was });
  edit({ why: null });
}
/** 그 뒤 손대지 않았을 때만 되돌릴 수 있다 */
export function canUndoSwap(w: SwapWhy): boolean {
  const { plan, session, coachBook } = useAppStore.getState();
  if (session) return false;
  if (w.kind === 'skip') return !!w.was && !!w.ids && plan?.days[w.pairs[0][0]]?.ids.join() === w.ids;
  return coachBook.notes.some((n) => n.id === w.note && n.state === 'done');
}
/** 바꾼 루틴을 되돌린다 — 기구 때문에 바꾼 것이면 적어 둔 기구까지 */
export function undoSwap(): void {
  const w = logNow().swap;
  const uid = useAuthStore.getState().user?.uid;
  if (!w || !uid || !canUndoSwap(w)) return;
  if (w.kind === 'skip') {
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
