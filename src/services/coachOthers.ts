/**
 * 회원이 바로 적어 달라고 한 말이 아닌데 코치가 먼저 물어볼 만한 것(12/29) — 근거는 언제나 그 회원의 대화와 기록이다.
 *  · 코치가 권한 '다음 행동'을 아직 안 눌렀다          · 오늘 아픈 곳 · 시간을 말했는데 오늘 운동이 그대로다
 *  · 일주일 넘게 쉬다 돌아왔다                          · 하던 종목인데 지난 세 번 기록이 없다
 */
import { todayDayNow, dayIdsNow, daySetsNow } from '../hooks/useTodayDay';
import { CARDIO_DAY_IDX } from '../data/cardio';
import { useAppStore } from '../stores/appStore';
import type { OtherView } from '../stores/coachAskStore';
import { saidBefore, tuneAsk } from '../utils/coachAsk';
import { doneToday } from '../utils/stats';
import { careDay, fitCtx, substitute, todayOf } from '../utils/todayFit';
import { planTune, tuneInfo } from '../utils/tunePlan';
import { prefsOf } from '../utils/restPref';
import { goneEx } from '../utils/coachBook';
import { liveMove } from './coachMoves';
import { normLog } from '../utils/careLog';
import { justBack, lastRest } from '../utils/restDays';
import { localDate } from './workoutService';
import { yearNow } from './year';

const DAY = 86_400_000;
export const BACK_DAYS = 7;

export function othersNow(): OtherView[] {
  const s = useAppStore.getState();
  const out: OtherView[] = [];
  if (!s.plan || s.session) return out;
  const today = careDay();
  const { chat } = s;
  // 마지막 답의 '다음 행동'. 그 답에서 모아 둔 운동 목록이 따로 있으면 그것이 이미 묻는다
  const i = chat.length - 1;
  const last = chat[i];
  if (last?.role === 'assistant' && !last.notice && last.at && !s.coachBook.notes.some((n) => n.at === last.at)) {
    const said = saidBefore([...chat, { role: 'user', content: '' }]);
    if (liveMove(last, said)) out.push({ key: `next:${last.at}`, tabs: ['plan', 'home'], kind: 'next', at: last.at, words: last.next ?? '' });
  }
  // 오늘 한 말 가운데 가장 나중의 '운동 조절'
  const src = {
    ids: dayIdsNow(), ctx: fitCtx(s.profile, prefsOf(s.restByUser, s.ownerUid), daySetsNow()), session: null, today: todayOf(s.care, today), now: Date.now(), done: doneToday(s.logs),
  };
  for (let k = i; k >= 0 && k > i - 8; k--) {
    const m = chat[k];
    if (m.role !== 'user' || !m.at || careDay(m.at) !== today) continue;
    const ask = tuneAsk(m.content, m.at, saidBefore(chat.slice(0, k + 1)));
    if (!ask) continue;
    const plan = planTune(ask, src);
    if (plan) out.push({ key: `tune:${m.at}`, tabs: ['plan', 'home'], kind: 'tune', plan });
    break;
  }
  if (doneToday(s.logs)) return out;
  const lifts = s.logs.filter((l) => l.dayIdx !== CARDIO_DAY_IDX && l.totalSets > 0).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const days = lifts[0] ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lifts[0].date}T00:00:00Z`)) / DAY) : 0;
  // 유산소를 하고 있었으면 쉬다 온 것이 아니다
  const near = s.logs.some((l) => (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${l.date}T00:00:00Z`)) / DAY < BACK_DAYS);
  if (days >= BACK_DAYS && near) return out;
  // 쉬겠다고 말하고 쉬는 중이거나 막 돌아왔으면 코치의 말이 묻는다(data/careTalk.ts restBack)
  const rest = lastRest(normLog(s.careLog).rests, s.logs[0]?.createdAt);
  if (days >= BACK_DAYS && (justBack(rest, today) || (rest && today < rest.back))) return out;
  // 새해 '흔들릴 때' 장면에서 이미 물은 날
  const uid = s.ownerUid ?? undefined;
  if (days >= BACK_DAYS && yearNow(uid)?.shake === localDate()) return out;
  if (days >= BACK_DAYS) {
    const plan = planTune({ pain: [], healed: [], mins: null, light: true }, src);
    // 가볍게 해도 세트가 그대로인 날(원래 짧은 날)은 물을 것이 없다
    if (plan && tuneInfo(plan, { ctx: src.ctx, name: (x) => x }).sets.length) out.push({ key: `back:${lifts[0].createdAt}`, tabs: ['plan', 'home'], hint: true, kind: 'back', days, plan });
    return out;
  }
  const { idx } = todayDayNow();
  const day = s.plan.days[idx];
  const gone = src.today.pain.length ? null : goneEx(lifts, idx, day);
  const alt = gone ? substitute(gone, src.ctx, [], day.ids) : null;
  if (gone && alt) out.push({ key: `skip:${gone}`, tabs: ['plan'], hint: true, kind: 'skip', day: idx, out: gone, in: alt });
  return out;
}
