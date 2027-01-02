/* i18n-skip-file (끼니 이름 같은 저장값과 달라 화면 글은 없다. 글은 data/coachTalk.ts) */
/**
 * 2D 코치의 일상 말(12/29) — 지금의 사실을 모으고, 고른 답을 실제 일로 잇는다. 고르는 규칙은 utils/coachDaily.ts, 글은 data/coachTalk.ts, 화면은 components/coach/CoachTalk.tsx.
 * 전부 기기 안에서만. AI 도 서버도 부르지 않는다. 오늘 운동이 바뀌는 답은 창(CoachAsk)이 무엇이 바뀌는지 보여 주고 눌러야 들어간다.
 */
import { projectNow, checkinDueIn, weekMove } from '../components/body/progress';
import { CARDIO_DAY_IDX } from '../data/cardio';
import { ACT_LABEL, HELLO, TALKS, type Act, type Ans, type Facts, type Pick } from '../data/coachTalk';
import { exById } from '../data/exercises';
import { dayIdsNow, daySetsNow, todayDayNow } from '../hooks/useTodayDay';
import { getLang, t, tr } from '../i18n';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { openAsk, setDone } from '../stores/coachAskStore';
import { tourWaits } from '../stores/guideStore';
import type { UserProfile, WorkoutLog } from '../types';
import { calcBodyStats } from '../utils/body';
import { normBook, type AskTab } from '../utils/coachBook';
import { tuneAsk } from '../utils/coachAsk';
import { type CareKind, careKind } from '../utils/coachCare';
import { hearTalk } from '../utils/coachEar';
import {
  answerTalk, between, careOf, freshLine, holidayOf, missTalk, oldPct, pctToldOf, pickTalk, QUOTE_DAYS, replyTo, seeTalk, softOf, toldPct, toldTalk, usedLine, yesterday, type Picked, type TalkLog,
} from '../utils/coachDaily';
import type { Lv } from '../utils/prescription';
import { pickQuote, quoteShow } from '../utils/quotePick';
import { prefsOf } from '../utils/restPref';
import { currentStreakDays, isTimed, personalBest, setScore, weekStreak } from '../utils/stats';
import { isMaxSub, isProSub, normalizeSub } from '../utils/subscription';
import { eatenOn } from '../utils/todayEaten';
import { dishOf } from '../utils/ateName';
import { avoidOf } from '../utils/myPlan';
import { daySets } from '../utils/prescription';
import { careDay, dayMinutes, fitCtx, isOn, lightDaysOf, todayOf } from '../utils/todayFit';
import { planTune, tuneInfo, type TunePlan } from '../utils/tunePlan';
import { getNudgePrefs } from './reminders';
import { carefulNow, ledgerNow, moneyFirst, moneySlot, tooSoon, weekFirst, wroteNow } from './nudgeLedger';
import { localDate } from './workoutService';
import { LOGS_KEEP } from './session';
import { monthsToday, weekRun } from '../utils/stageCheer';
import { ASSISTED } from '../utils/yearScenes';
import { cutOf, normLog } from '../utils/careLog';
import type { Joint } from '../data/joints';
import { askedWhyNow, careAnswer, careFacts, whyFacts } from './careFollow';
import { closeHurt, nameNow, noteHurt, todayBack } from './careNow';
import { EASED_BACK, WHY_HELLO } from '../data/careTalk';
import { restGap, weekKept } from '../utils/yearScenes';

const DAY = 86_400_000;
const isLift = (l: WorkoutLog) => l.dayIdx !== CARDIO_DAY_IDX && l.totalSets > 0;
const newFirst = (a: WorkoutLog, b: WorkoutLog) => (a.createdAt < b.createdAt ? 1 : -1);

/** 오늘 끝낸 운동에서 전보다 잘한 종목 하나 — 전에 한 적이 있는 것만 */
function newBest(today: readonly WorkoutLog[], before: WorkoutLog[], pr: Record<string, { date: string }> | undefined): string | null {
  for (const l of today) for (const x of l.exercises) {
    if (!x.best) continue;
    const timed = isTimed(x.id);
    const was = personalBest(before, x.id);
    // 기기에는 최근 기록만 있다 — 계정에 남은 역대 최고가 오늘 것이 아니면 새 기록이 아니다
    if (pr?.[x.id] && pr[x.id].date !== l.date) continue;
    if (was && setScore(x.best, timed) > setScore(was, timed)) return x.id;
  }
  return null;
}
/** 무게를 드는 오늘 종목인데 지난 세 번의 최고 세트가 똑같은 것 */
function sameThrice(ids: readonly string[], lifts: readonly WorkoutLog[]): string | null {
  return ids.find((id) => {
    if (isTimed(id)) return false;
    const b = lifts.flatMap((l) => l.exercises.filter((x) => x.id === id && x.best && x.best.w > 0).map((x) => x.best!)).slice(0, 3);
    return b.length === 3 && b.every((x) => x.w === b[0].w && x.r === b[0].r);
  }) ?? null;
}
/** 지난 2주 체중이 계획과 같은 쪽인가. 목표가 체중을 지키는 것이거나 너무 빠르게 빠지면 말하지 않는다 */
function trendOf(list: readonly { date: string; kg: number }[], want: number, today: string): 'with' | 'against' | null {
  const move = moveOf(list, today);
  if (!want || move === null || Math.abs(move) < 0.003 || Math.abs(move) > FAST) return null;
  return Math.sign(move) === Math.sign(want) ? 'with' : 'against';
}
/** 너무 빠른 것 : 지난 2주의 앞뒤 평균이 이보다 더 달라졌다 */
const FAST = 0.02;
function moveOf(list: readonly { date: string; kg: number }[], today: string): number | null {
  const w = list.filter((x) => { const d = between(x.date, today); return d >= 0 && d <= 14; }).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (w.length < 3 || between(w[0].date, w[w.length - 1].date) < 7) return null;
  const half = Math.floor(w.length / 2);
  const avg = (xs: typeof w) => xs.reduce((a, x) => a + x.kg, 0) / xs.length;
  const a = avg(w.slice(0, half)), b = avg(w.slice(-half));
  return (b - a) / a;
}

/** 오늘 든 무게가 작년 기록의 최고 무게를 넘었나. 작년에 그 종목을 한 적이 있어야 한다 */
function overLastYear(mine: readonly WorkoutLog[], before: readonly WorkoutLog[], id: string | null): boolean {
  const top = (ls: readonly WorkoutLog[]) => Math.max(0, ...ls.flatMap((l) => l.exercises.filter((x) => x.id === id).map((x) => x.best?.w ?? 0)));
  const last = top(before.filter((l) => l.date < '2027-01-01'));
  return !!id && !ASSISTED.has(id) && last > 0 && top(mine) > last && top(mine) > top(before);
}
const nameOf = (id: string): string => tr(exById(id)?.n ?? '');

export function factsNow(at: number = Date.now()): Facts | null {
  const s = useAppStore.getState();
  const { user } = useAuthStore.getState();
  if (!user) return null;
  const now = new Date(at);
  const today = careDay(at);
  const date = localDate(now);
  const log: TalkLog = normBook(s.coachBook).talk;
  const lifts = s.logs.filter(isLift).sort(newFirst);
  // 자정을 넘겨 끝낸 운동도 오늘 것이다(새벽 4시까지). 멀리 옮겨 간 회원의 어제 운동은 날짜가 같아 보여도 아니다
  const isToday = (l: WorkoutLog) => at - Date.parse(l.createdAt) < 20 * 3_600_000 && (l.date === date || careDay(Date.parse(l.createdAt)) === today);
  const mine = lifts.filter(isToday);
  const before = lifts.filter((l) => !mine.includes(l));
  const moved = s.logs.filter((l) => !mine.includes(l)).sort(newFirst)[0];
  const done = mine.length > 0;
  const { idx } = todayDayNow();
  const day = s.plan?.days[idx];
  const ids = day ? dayIdsNow(idx) : [];
  const care = todayOf(s.care, today);
  const level = (s.profile?.level ?? 2) as Lv;
  const mins = day ? dayMinutes(ids, level, prefsOf(s.restByUser, s.ownerUid), daySets(day)) : 0;
  const last = done ? mine[0] : null;
  const planned = last && s.plan?.days[last.dayIdx]?.name === last.dayName ? s.plan.days[last.dayIdx].ids.length : 0;
  const eaten = eatenOn(s.meals, user.uid, date);
  const mineToday = s.meals.filter((m) => m.date === date && m.userId === user.uid);
  const avoid = avoidOf(s.profile?.allergy);
  const dish = (slot: string) => dishOf(mineToday.filter((m) => m.t === slot).flatMap((m) => m.items), avoid, tr, getLang());
  const body = calcBodyStats(s.profile, s.weights, s.project);
  const weights = s.weights.filter((w) => w.userId === user.uid);
  const weighed = weights.length ? Math.max(0, Math.min(...weights.map((w) => between(w.date, date)))) : null;
  const pro = user.role === 'admin' || isProSub(normalizeSub(user.sub)) || isMaxSub(normalizeSub(user.sub));
  const run = s.project?.status === 'active' ? s.project : null;
  // 이번 달에 계획이 가는 쪽(감량 뒤 고정 · 증량으로 바뀌는 계획이 있다)
  const month = run ? Math.max(0, Math.floor((at - Date.parse(run.startedAt)) / DAY / 30.44) - (run.trackOffset || 0)) : 0;
  const slope = run?.track?.[month + 1] ? run.track[month + 1].weightKg - run.track[month].weightKg : 0;
  const want = Math.abs(slope) >= 0.2 ? slope : 0;
  const first = Math.min(...[user.createdAt, ...s.logs.map((l) => l.createdAt)].map((x) => Date.parse(x ?? '')).filter((x) => x > 0), at);
  const week = getNudgePrefs().week;
  const said = s.chat.filter((m) => m.role === 'user');
  const kinds = said.map((m) => ({ k: careKind(m.content), at: m.at ?? 0 }));
  // 이 기능이 생기기 전의 대화에서도 읽는다. 그 뒤로는 말할 때 적어 둔다(noteTalk)
  const kept = careOf(log, at);
  const crisis = kinds.some((x) => x.k === 'crisis' && at - x.at < 14 * DAY);
  const food = kinds.some((x) => x.k === 'eating' || x.k === 'pills');
  // 진행률로 하는 말은 계획이 가고 있는 회원에게만 : 오늘 탭이 '멈춤'이라고 하는데 코치가 '다음은 40%'라고 하지 않는다(12/30 검수)
  const prog = run && pro ? projectNow(run, s.checkins, s.weights, at) : null;
  const going = prog && !prog.ended ? prog : null;
  const followed = careFacts({ ids, mine, lifts, today });
  const said2 = whyFacts(user.uid, user.createdAt, at);
  // 위기 · 먹는 문제를 말한 지 얼마 안 된 회원에게는 시작한 이유를 묻지도 돌려주지도 않는다
  const why = crisis || food || kept.noFood ? { shook: said2.shook } : said2;
  // '흔들릴 때' 장면에서 쉬겠다고 했거나 그냥 닫은 날에는 운동하자는 말을 또 꺼내지 않는다
  const off = followed.resting || (why.shook && !done && !isOn(care));
  return {
    hour: now.getHours(), dow: now.getDay(), holiday: holidayOf(date, getLang()),
    run: weekRun(lifts.map((l) => l.date), date, s.logs.length < LOGS_KEEP, normLog(s.careLog).rests), months: monthsToday(careDay(first), today), trial: normalizeSub(user.sub).status === 'trial',
    joined: localDate(new Date(first)) === date ? 0 : between(careDay(first), today),
    // 쉬겠다고 한 동안에는 오늘 할 운동이 없는 것으로 본다 — 운동하자는 말도, 며칠 만이라는 말도 나오지 않는다(12/30)
    day: day && ids.length && !off ? tr(day.name) : null, mins: care.mins ? Math.min(care.mins, mins) : mins, moves: ids.map(nameOf),
    done, doneAgo: last ? Math.max(0, (at - Date.parse(last.createdAt)) / 3_600_000) : 0, doneName: last ? tr(last.dayName) : '',
    partial: !!last && planned > 0 && last.exercises.length * 2 < planned && !lightDaysOf(s.care).includes(last.date) && !(s.care.asks ?? []).some((x) => x.on === today)
      // 시간 · 아픈 곳 · 오늘만 바꾸기로 줄인 날은 다 한 것이다
      && !isOn(care) && s.todayOnly?.on !== today,
    total: Math.max(user.stats?.totalLogs ?? 0, lifts.length), gap: before[0] && !followed.resting && !followed.fresh ? between(before[0].date, date) : null, didYesterday: !!before[0] && between(before[0].date, date) === 1,
    week: weekStreak(lifts).filter(Boolean).length, weekAll: weekStreak(s.logs).filter(Boolean).length,
    idle: moved ? between(moved.date, date) : null, away: log.seen === today ? log.away : log.seen ? between(log.seen, today) : null, weekGoal: s.plan?.days.length ?? 0, streak: currentStreakDays(s.logs),
    offDay: !!week && week.some((x) => x !== null) && week[now.getDay()] === null,
    y27: date.startsWith('2027-01-') ? { week1: date >= '2027-01-04' && date <= '2027-01-10', overLast: overLastYear(mine, before, done ? newBest(mine, before, user.stats?.pr) : null) } : null,
    pr: ((id) => (id ? nameOf(id) : null))(done ? newBest(mine, before, user.stats?.pr) : null), stuck: ((id) => (id ? nameOf(id) : null))(sameThrice(ids, lifts)),
    slots: [...new Set(mineToday.map((m) => m.t))],
    ate: Object.fromEntries([...new Set(mineToday.map((m) => m.t))].flatMap((x) => { const n = dish(x); return n ? [[x, n]] : []; })), kcal: eaten?.kcal ?? 0, kcalGoal: body?.kcal ?? 0, protein: eaten?.p ?? 0, proteinGoal: body?.protein ?? 0,
    mealDays: new Set(s.meals.filter((m) => m.userId === user.uid && between(m.date, date) >= 1 && between(m.date, date) <= 7).map((m) => m.date)).size,
    weighed, trend: trendOf(weights, want, date),
    checkin: checkinDueIn(s.project, s.checkins, pro, at), pct: going?.pct ?? null,
    pctTold: run ? pctToldOf(log, run.startedAt, today) : null, pctDays: run ? Math.max(0, between(careDay(Date.parse(run.startedAt)), today)) : 0,
    pctHush: !!run && (weekMove(run, s.checkins, s.weights, at) < 0 || (moveOf(weights, date) ?? 0) < -FAST),
    pain: care.pain.length > 0,
    // 두 주 안에 위기로 읽힌 말을 했으면 부추기는 말은 하지 않는다(그 말 바로 뒤에는 아예 아무 말도 하지 않는다 — quietChat)
    soft: softOf(log, today) || crisis || food || kept.soft,
    noFood: crisis || food || kept.noFood,
    canChat: pro,
    ...followed, ...why, kept: weekKept(lifts.map((l) => l.date), date, s.plan?.days.length ?? 3),
    before: yesterday(log, today), like: log.like ? nameOf(log.like) || null : null, when: log.when ?? null,
  };
}

// ─── 말하기 ────────────────────────────────────────────────────────────────

export interface TalkView {
  id: string;
  /** 이미 옮긴 글 */
  text: string; quote?: string;
  picks: { label: string; a: Ans; key: string; like?: string }[];
  /** 받는 말 아래 버튼 하나 */
  act?: { label: string; do: Act };
  /** 답을 기다리는 물음 · 받는 말 */
  ask: boolean; reply: boolean;
  /** 크게 축하하는 고비 */
  big?: boolean;
}
const edit = (fn: (l: TalkLog) => TalkLog) => useAppStore.getState().editBook((b) => ({ ...b, talk: fn(b.talk) }));
const logNow = (): TalkLog => normBook(useAppStore.getState().coachBook).talk;
const band = (h: number): keyof typeof HELLO => (h >= 4 && h < 11 ? 'am' : h >= 11 && h < 14 ? 'noon' : h >= 14 && h < 18 ? 'pm' : h >= 18 && h < 22 ? 'eve' : 'night');
/** 이름은 그날 첫 인사(가끔) · 단계 축하 · 오랜만에 온 날에만, 하루 한 번까지(utils/callName.ts) */
function withName(line: string, o: { id: string; cheer?: boolean; first: boolean }): string {
  const name = nameNow(o);
  return name ? t('{name}님, {said}', { name, said: line }) : line;
}
/** 아침 첫마디가 바로 볼일이면 이틀에 한 번쯤 인사를 앞에 붙인다. 이미 인사이거나 아픈 이야기면 그대로 */
function withHello(p: Picked, line: string, f: Facts, first: boolean, today: string): string {
  if (!first || f.done || p.talk.rank < 3 || f.soft && f.before.includes('hurt') || band(f.hour) !== 'am' || /아침|안녕|새해|만난|오랜만|올해|설 |추석|돌아|반가/.test(p.line) || Date.parse(today) / DAY % 2 !== 0) return line; // i18n-skip
  return `${t(HELLO.am[0])}${/^(ja|zh)/.test(getLang()) ? '' : ' '}${line}`;
}
function quoteFor(p: Picked, f: Facts, today: string, profile: UserProfile | null): string | undefined {
  const log = logNow();
  if (getLang() !== 'ko' || !p.talk.quote || f.soft || f.pain || (log.quote && between(log.quote, today) < QUOTE_DAYS)) return undefined;
  const got = pickQuote({ at: [p.talk.quote], lv: 'mild', seed: useAuthStore.getState().user?.uid ?? '', seen: log.quotes, home: profile?.env !== 'gym', fits: (x) => x.length <= 46 });
  if (!got) return undefined;
  edit((l) => ({ ...l, quote: today, quotes: got.seen.slice(-80) }));
  return quoteShow(got.q);
}

/** 옛 판에서 진행률을 축하받은 회원은 지금 %부터 센다(utils/coachDaily.ts oldPct). 한 번만 바뀐다 */
function startPct(at: number): void {
  const { user } = useAuthStore.getState();
  const s = useAppStore.getState();
  const run = s.project?.userId === user?.uid && s.project?.status === 'active' ? s.project : null;
  if (!run || logNow().pct) return;
  const { pct } = projectNow(run, s.checkins, s.weights, at);
  const was = logNow(), next = oldPct(was, run.startedAt, pct, careDay(Date.parse(run.startedAt)), careDay(at));
  if (next !== was) edit(() => next);
}

/** 지금 이 탭에서 건넬 말. 없으면 null. 부르면 말한 것으로 적는다 */
export function talkNow(tab: AskTab, at: number = Date.now()): TalkView | null {
  startPct(at);
  const f = factsNow(at);
  const s = useAppStore.getState();
  // 오늘 탭에서 꺼낼 결제 이야기가 남았으면 인사는 그 뒤로 물러난다
  if (!f || (tab === 'home' && moneyFirst(at))) return null;
  // 방금 다른 것이 떴으면 또 말을 걸지 않는다. 운동을 막 끝낸 사람에게는 그 말을 한다. 둘러보기 · 일주일째 물음이 있는 날에도 그쪽이 먼저(12/30)
  if (!f.done && (tooSoon(at) || (tab === 'home' && (tourWaits() || weekFirst(at))))) return null;
  const today = careDay(at);
  const book = normBook(s.coachBook);
  const p = pickTalk(f, book.talk, { tab, today, now: at, autos: (book.day === today ? book.autos : 0) + moneySlot(at), cheer: ledgerNow('cheer', at) === null });
  if (!p) return null;
  const { talk } = p;
  wroteNow(talk.cheer ? 'cheer' : 'talk', true, at);
  if (talk.id === 'whyAsk') askedWhyNow(useAuthStore.getState().user?.uid ?? '', at);
  const moves = talk.pickMoves ? dayIdsNow().slice(0, 3).filter((id) => nameOf(id)) : [];
  const picks = talk.pickMoves ? moves.map((id) => ({ label: nameOf(id), a: 'like' as Ans, key: 'like', like: id }))
    : p.picks.map((x: Pick) => ({ label: t(x.label), a: x.a, key: x.re ?? x.a }));
  const ask = picks.length > 0;
  const quote = quoteFor(p, f, today, s.profile);
  s.editBook((b) => ({
    ...b, talk: toldPct(toldTalk(b.talk, { id: talk.id, line: p.line, ask, extra: p.extra }, { today, now: at }), talk.id, s.project?.startedAt ?? '', f.pct, today),
    day: today, autos: (b.day === today ? b.autos : 0) + 1, hints: b.day === today ? b.hints : 0,
  }));
  // 아픈 데를 물었으면 일주일마다 묻는 것(painOn)도 물은 것으로 친다 — 하루걸러 같은 것을 묻지 않게
  if (talk.id === 'hurtOff' || talk.id === 'hurtDay') edit((l) => ({ ...l, last: { ...l.last, painOn: today } }));
  return { id: talk.id, text: withName(withHello(p, t(p.line, { ...(talk.vars?.(f) ?? {}), ...(talk.ate ? { food: f.ate[talk.ate.slot] } : {}) }), f, book.talk.day !== today, today), { id: talk.id, cheer: talk.cheer, first: book.talk.day !== today }), ...(quote ? { quote } : {}), ...(talk.big ? { big: true } : {}), picks, ask, reply: false };
}

/** 세 번째 같은 기록인 오늘 종목(stuck 물음의 그 종목) */
function stuckNow(): string | null {
  const s = useAppStore.getState();
  return s.plan ? sameThrice(dayIdsNow(), s.logs.filter(isLift).sort(newFirst)) : null;
}

/** 이레 넘게 쉬다 온 회원에게 묻는 창의 첫 줄 : 직접 적은 시작한 이유(whyBack 과 같은 한 번으로 센다) */
export function whyHello(at: number = Date.now()): string | undefined {
  const f = factsNow(at);
  const today = careDay(at);
  const told = logNow().last.whyBack;
  if (!f?.why || f.y27 || f.soft || f.pain || f.hurtDay || f.gap === null || f.gap < restGap(f.weekGoal) || (told && between(told, today) < 30)) return undefined;
  edit((l) => toldTalk(l, { id: 'whyBack', line: WHY_HELLO }, { today, now: at }));
  return t(WHY_HELLO, { said: f.why });
}
/** 오늘 이미 운동하자고 했거나 적은 말을 돌려줬나 : 그런 날에는 '흔들릴 때' 장면(새해)을 띄우지 않는다 */
export function nudgedNow(at: number = Date.now()): boolean {
  const today = careDay(at);
  const book = normBook(useAppStore.getState().coachBook);
  return (book.day === today && book.hints > 0) || TALKS.some((x) => (x.push || x.id === 'pct50why' || x.id === 'gap21') && book.talk.last[x.id] === today);
}

/** 물음 창이 하루의 첫 말이면 창 안에 먼저 건넬 인사. 창 하나로 센다 */
export function helloNow(at: number = Date.now()): string | undefined {
  const f = factsNow(at);
  const today = careDay(at);
  const log = logNow();
  if (!f || f.joined < 1 || (log.day === today && log.n > 0)) return undefined;
  const line = freshLine(HELLO[band(f.hour)], { ...log, used: {} }, today);
  if (!line) return undefined;
  edit((l) => toldTalk(l, { id: 'hello', line }, { today, now: at }));
  return t(line);
}

/** 오늘 운동을 가볍게 · 짧게 · 다시 넣기로 바꾸면 달라지는 것. 바꿀 것이 없으면 null */
function tuneFor(act: Act | 'pain', f: Facts, on?: readonly Joint[]): TunePlan | null {
  const s = useAppStore.getState();
  if (!s.plan || s.session || f.done || f.offDay || f.hour >= 22 || f.hour < 4) return null;
  const today = todayOf(s.care, careDay());
  const mins = act === 'short' ? (f.mins > 45 ? 30 : f.mins > 25 ? 20 : null) : null;
  if (act === 'short' && !mins) return null;
  if (act === 'healed' && !today.pain.length) return null;
  const ctx = fitCtx(s.profile, prefsOf(s.restByUser, s.ownerUid), daySetsNow());
  const plan = planTune({ pain: act === 'pain' ? [...on ?? []] : [], healed: act === 'healed' ? [...on ?? today.pain] : [], light: act === 'light', mins }, {
    ids: dayIdsNow(), ctx, session: null, today, now: Date.now(), done: false,
  });
  if (!plan || act === 'pain' || act === 'healed') return plan;
  // 원래 짧은 날은 가볍게 해도 그대로다 — 바뀌는 것이 없으면 줄였다고 하지 않는다
  const x = tuneInfo(plan, { ctx, name: (id) => id });
  return x.sets.length || x.drops.length || x.swaps.length || x.adds.length ? plan : null;
}

/** 회원이 답을 눌렀다. 창으로 이어지면 null, 아니면 이어서 보일 받는 말 */
export function answerNow(v: TalkView, p: TalkView['picks'][number]): TalkView | null {
  const today = careDay();
  edit((l) => answerTalk(l, p.a, { today, now: Date.now() }, { id: v.id, like: p.like }));
  // 한 말을 끝까지 이어받는 물음의 답(12/30, services/careFollow.ts)
  const own = careAnswer(v.id, p.a, stuckNow());
  if (own.end) return null;
  if (own.ask) { openAsk({ other: own.ask }); return null; }
  const f = factsNow();
  if (!f) return null;
  if (own.light) {
    const plan = tuneFor('light', f);
    if (plan) {
      const undo = todayBack();
      useAppStore.getState().applyToday(plan.next, { cut: 'resume' });
      setDone({ text: t(EASED_BACK), undo });
      return null;
    }
  }
  if (own.pain) {
    const plan = tuneFor('pain', f, own.pain);
    const r = replyTo(p.key, logNow(), today, !!plan);
    if (r && plan) { openAsk({ other: { key: `talk:${Date.now()}`, tabs: [], kind: 'tune', plan }, hello: t(r.line) }); return null; }
  }
  // 골라 둔 아픈 곳이 없는데 "계속 피해서 해요" 라고 하거나, 끝낸 날 "다시 넣어 볼게요" 라고 하지 않는다
  const st = useAppStore.getState();
  // 물어본 곳이 지금 피하는 곳이 아니면 풀 것도 없다 — 다른 곳 피하기를 끄자고 하지 않는다
  const avoid = todayOf(st.care, today).pain;
  const still = !own.healed || own.healed.some((j) => avoid.includes(j));
  const key = p.key === 'still' && !f.pain ? 'hurt' : p.key === 'healed' && f.pain && still && !tuneFor('healed', f, own.healed) ? 'healedOff' : p.key;
  const want = replyTo(key, logNow(), today, true)?.act;
  const plan = want === 'light' || want === 'short' || (want === 'healed' && still) ? tuneFor(want, f, own.healed) : null;
  const can = want === undefined ? false
    : want === 'light' || want === 'short' || want === 'healed' ? !!plan
      : want === 'start' ? !!f.day && !f.done && !st.session
        : want === 'tune' ? !!f.day && !st.session && !own.pain : true;
  const r = replyTo(key, logNow(), today, can);
  if (!r) return null;
  edit((l) => usedLine(l, r.line, today));
  const text = t(r.line, p.like ? { ex: nameOf(p.like) } : {});
  if (plan) { openAsk({ other: { key: `talk:${Date.now()}`, tabs: [], kind: 'tune', plan, why: cutOf(p.a) }, hello: text }); return null; }
  const act = r.act && r.act !== 'light' && r.act !== 'short' && r.act !== 'healed' ? { label: t(ACT_LABEL[r.act]), do: r.act } : undefined;
  return { id: v.id, text, picks: [], ...(act ? { act } : {}), ask: false, reply: true };
}
/** 답 없이 지나갔거나 바로 닫았다. 답할 것이 없는 인사가 스스로 물러난 것은 세지 않는다 */
export function passNow(v: TalkView, by: 'time' | 'tap'): void {
  if (!v.reply && (v.ask || by === 'tap')) edit(missTalk);
}
/** 회원이 코치에게 한 말을 듣는다 — 짧은 일상 말은 답처럼 적어 다음 날 이어 묻고, 위기 · 먹는 문제로 읽힌 말은 때만 적어 한동안 부추기지 않는다 */
export function noteTalk(text: string, at: number): void {
  const k = careKind(text);
  if (k === 'crisis') { edit((l) => ({ ...l, crisis: at })); return; }
  if (k === 'eating' || k === 'pills') { edit((l) => ({ ...l, food: at })); return; }
  if (k) return;
  const j = tuneAsk(text, at, [])?.pain ?? [];
  if (j.length) noteHurt(j, at);
  const a = hearTalk(text, !!j.length);
  if (a === 'healed') closeHurt();
  if (a) edit((l) => answerTalk(l, a, { today: careDay(at), now: at }));
}
/** 이미 가려낸 말의 때만 적는다(새해 다짐처럼 대화가 아닌 자리에서 걸러낸 것) */
export function noteCare(kind: CareKind, at: number): void {
  if (kind === 'crisis') edit((l) => ({ ...l, crisis: at }));
  else if (kind === 'eating' || kind === 'pills') edit((l) => ({ ...l, food: at }));
}
/** 앱을 켠 날을 적는다(탭에 들어올 때마다 부르지만 하루에 한 번만 바뀐다) */
export function seenNow(at: number = Date.now()): void {
  const today = careDay(at);
  if (logNow().seen !== today) edit((l) => seeTalk(l, today));
}
/** 하루 안에 위기 · 먹는 문제를 말했으면 먼저 말을 걸지 않는다 — 대화를 지웠어도 */
export const hushNow = (at: number = Date.now()): boolean => careOf(logNow(), at).quiet;
/** 위기로 읽힌 말 뒤 두 주 · 먹는 문제를 말한 뒤 두 달 — 몸을 이룬 것을 축하하거나 다음 몸을 권하지 않는다(CoachMoment · OnceNote 도착 창) */
export const noCheerNow = carefulNow;
