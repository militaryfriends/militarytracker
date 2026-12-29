/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 끝까지 챙기기(12/30)의 바깥일 — 지금 이어받을 일이 있는지 모으고, 답을 실제 일로 잇는다. 규칙은 utils/careFollow.ts.
 * coachTalkNow.ts 가 부른다. 누르기 전에는 아무것도 바꾸지 않는다.
 */
import { EASED, EASED_BACK, type CareFacts } from '../data/careTalk';
import { exById } from '../data/exercises';
import { jointWords, type Joint } from '../data/joints';
import { t, tr } from '../i18n';
import { useAppStore } from '../stores/appStore';
import { setDone, type OtherView } from '../stores/coachAskStore';
import type { WorkoutLog } from '../types';
import { heavyToday, hurtToday, triedToday } from '../utils/careFollow';
import { normLog } from '../utils/careLog';
import { eunNeunOf } from '../utils/josa';
import { suggestStep } from '../utils/progression';
import { backToday, restNow } from '../utils/restDays';
import { lastSetsOf } from '../utils/stats';
import { careDay, fitCtx, lightDaysOf, substitute, todayOf } from '../utils/todayFit';
import { closeHurt, closeTried, easeToday, noteHeavy } from './careNow';

const nameOf = (id: string): string => tr(exById(id)?.n ?? '');
interface Now { ids: readonly string[]; mine: readonly WorkoutLog[]; lifts: readonly WorkoutLog[]; today: string }

/** 이어받을 일 — 종목과 부위를 그대로 돌려준다 */
function openNow({ ids, mine, lifts, today }: Now) {
  const s = useAppStore.getState();
  const log = normLog(s.careLog);
  const ex = log.heavy?.ex;
  const last = ex ? lastSetsOf([...lifts], ex, lightDaysOf(s.care)) : null;
  return {
    hurt: hurtToday(ids, todayOf(s.care, today).pain, log.hurt, today),
    tried: triedToday(log.tried, s.plan?.days ?? [], lifts, mine.flatMap((l) => l.exercises.map((x) => x.id)), today),
    heavy: heavyToday(log.heavy, ids, last?.detail, ex ? suggestStep(exById(ex)?.eq) : 0, today),
  };
}
let seen: ReturnType<typeof openNow> | null = null;

export function careFacts(n: Now): CareFacts {
  seen = openNow(n);
  const { hurt, tried, heavy } = seen;
  const j = hurt ? jointWords(hurt.j) : '';
  const s = useAppStore.getState();
  const { rests } = normLog(s.careLog);
  const lastAt = s.logs[0]?.createdAt;
  return {
    hurtDay: hurt ? { j, v: eunNeunOf(j), off: hurt.off } : null,
    tried: tried ? nameOf(tried.to) : null,
    heavy: heavy ? { ex: nameOf(heavy.ex), kg: heavy.kg } : null,
    resting: !!restNow(rests, today, lastAt), restBack: backToday(rests, today, lastAt),
  };
}

/** 회원이 답을 골랐다. end = 여기서 끝(아래 한 줄로 알렸다) · ask = 이어서 열 창 · pain/healed = 오늘 운동을 바꿀지 물을 부위 */
export function careAnswer(id: string, a: string, stuck: string | null): { end?: true; ask?: OtherView; pain?: Joint[]; healed?: Joint[] } {
  const was = seen;
  if (a === 'pause') return { ask: { key: `pause:${Date.now()}`, tabs: [], kind: 'pause' } };
  if (id === 'restBack' && a === 'backLight') {
    const { care, careLog, applyToday, session } = useAppStore.getState();
    if (session) return {};
    applyToday({ light: true }, { cut: 'resume' });
    setDone({ text: t(EASED_BACK), undo: () => useAppStore.setState({ care, careLog }) });
    return { end: true };
  }
  if (id === 'stuck' && a === 'heavy' && stuck) noteHeavy(stuck);
  if (a === 'healed') { closeHurt(); return id === 'hurtOff' && was?.hurt ? { healed: was.hurt.j } : {}; }
  if (id === 'hurtDay' && a === 'hurt' && was?.hurt) return { pain: was.hurt.j };
  if (id === 'heavyNext') {
    const h = was?.heavy;
    const undo = easeToday(a === 'lighter' && h ? h.kg : 0);
    if (a !== 'lighter' || !h) return {};
    setDone({ text: t(EASED, { ex: nameOf(h.ex), kg: h.kg }), undo });
    return { end: true };
  }
  if (id === 'tried' && was?.tried) {
    closeTried();
    if (a !== 'triedNo') return {};
    const { day, from, to } = was.tried;
    const s = useAppStore.getState();
    const ids = s.plan?.days[day]?.ids ?? [];
    const alt = s.session ? null : substitute(to, fitCtx(s.profile), todayOf(s.care, careDay()).pain, [...ids, from]);
    if (alt) return { ask: { key: `meh:${careDay()}:${to}`, tabs: [], kind: 'skip', day, out: to, in: alt, meh: true } };
  }
  return {};
}
