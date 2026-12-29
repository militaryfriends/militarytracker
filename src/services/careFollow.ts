/* i18n-skip-file (글은 data/careTalk.ts) */
/**
 * 끝까지 챙기기(12/30)의 바깥일 — 지금 이어받을 일이 있는지 모으고, 답을 실제 일로 잇는다. 규칙은 utils/careFollow.ts.
 * coachTalkNow.ts 가 부른다. 누르기 전에는 아무것도 바꾸지 않는다.
 */
import { EASED, type CareFacts } from '../data/careTalk';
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
import { justBack, lastRest } from '../utils/restDays';
import { normBook } from '../utils/coachBook';
import { lastSetsOf } from '../utils/stats';
import { careDay, fitCtx, lightDaysOf, substitute, todayOf } from '../utils/todayFit';
import { closeHurt, closeTried, easeToday, noteHeavy } from './careNow';

const nameOf = (id: string): string => tr(exById(id)?.n ?? '');
interface Now { ids: readonly string[]; mine: readonly WorkoutLog[]; lifts: readonly WorkoutLog[]; today: string }

/** 이어받을 일 — 종목과 부위를 그대로 돌려준다 */
function openNow({ ids, mine, lifts, today }: Now) {
  const s = useAppStore.getState();
  // 오늘 아픈 데를 이미 물었으면(어제 하신 말 · 일주일마다) 말만 바꿔 또 묻지 않는다. 이쪽이 물으면 painOn 도 오늘로 적힌다(coachTalkNow)
  const { last: told } = normBook(s.coachBook).talk;
  const asked = told.yHurt === today || (told.painOn === today && told.hurtOff !== today && told.hurtDay !== today);
  const log = normLog(s.careLog);
  const ex = log.heavy?.ex;
  const last = ex ? lastSetsOf([...lifts], ex, lightDaysOf(s.care)) : null;
  return {
    hurt: asked ? null : hurtToday(ids, todayOf(s.care, today).pain, log.hurt, today),
    tried: triedToday(log.tried, s.plan?.days ?? [], lifts, mine.flatMap((l) => l.exercises.map((x) => x.id)), today),
    heavy: heavyToday(log.heavy, ids, last?.detail, ex ? suggestStep(exById(ex)?.eq) : 0, today),
  };
}
let seen: ReturnType<typeof openNow> | null = null;

export function careFacts(n: Now): CareFacts {
  seen = openNow(n);
  const { today } = n;
  const { hurt, tried, heavy } = seen;
  const j = hurt ? jointWords(hurt.j) : '';
  const s = useAppStore.getState();
  const rest = lastRest(normLog(s.careLog).rests, s.logs[0]?.createdAt);
  const told = normBook(s.coachBook).talk.last.restBack;
  return {
    hurtDay: hurt ? { j, v: eunNeunOf(j), off: hurt.off } : null,
    tried: tried ? nameOf(tried.to) : null,
    heavy: heavy ? { ex: nameOf(heavy.ex), kg: heavy.kg } : null,
    resting: !!rest && today >= rest.from && today < rest.back,
    // 다시 시작하는 날이 쉬는 요일이거나 앱을 안 연 날이면 그 뒤 며칠 안에 한 번 묻는다
    restBack: justBack(rest, today) && !(told && told >= rest!.back),
    fresh: justBack(rest, today),
  };
}

/** 회원이 답을 골랐다. end = 여기서 끝(아래 한 줄로 알렸다) · ask = 이어서 열 창 · light = 오늘을 바로 가볍게 · pain/healed = 오늘 운동을 바꿀지 물을 부위 */
export function careAnswer(id: string, a: string, stuck: string | null): { end?: true; light?: true; ask?: OtherView; pain?: Joint[]; healed?: Joint[] } {
  const was = seen;
  if (a === 'pause') return { ask: { key: `pause:${Date.now()}`, tabs: [], kind: 'pause' } };
  if (id === 'restBack' && a === 'backLight') return { light: true };
  if (id === 'stuck' && a === 'heavy' && stuck) noteHeavy(stuck);
  if (a === 'healed') {
    const mine = id === 'hurtOff' || id === 'hurtDay' ? was?.hurt?.j : undefined;
    closeHurt(mine);
    return mine ? { healed: mine } : {};
  }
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
