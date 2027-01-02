/**
 * 코치 답 아래 '운동 조절' 버튼(12/25) — 무엇을 골라 둔 채로 열지, 버튼을 띄울지, 누르면 오늘 운동이 어떻게 되는지.
 * 버튼(CoachTune)과 코치 서버에 보내는 결과(coachToday 의 tune)가 이 계산 하나를 같이 쓴다 — 버튼은 일곱 종목을 그대로 두고 휴식만 줄이는데
 * 코치는 "세 종목만 1분씩" 이라고 해서, 둘 중 무엇을 따라야 할지 알 수 없었다(실제 AI 에게 물어본 점검에서 가장 큰 흠).
 * 시트(components/TodaySheet)도 같은 fitPick 으로 계산한다. 순수 함수.
 */
import { exById } from '../data/exercises';
import { JOINTS, jointWords, type Joint } from '../data/joints';
import { t } from '../i18n';
import type { CoachAsk } from './coachAsk';
import { prescription, roundMinutes } from './prescription';
import { restFor } from './restPref';
import {
  baseItems, baseOf, doneCounts, fitToday, leftSecOf, minsFor, nowFit, timeLeft, type FitCtx, type FitItem, type FitResult, type FitSession, type Today,
} from './todayFit';

/** 지금 걸린 것 한 줄 — '40분 안에 · 무릎 피해서 · 가볍게'. 없으면 ''. 세 곳부터는 몇 곳인지만(이름을 다 적으면 뒤가 잘린다). short = 좁은 머리줄용, 두 곳부터 */
export const todayWords = (x: Today, short = false): string => [
  x.mins != null ? t('{n}분 안에', { n: x.mins }) : '',
  x.pain.length > (short ? 1 : 2) ? t('{n}곳 피해서', { n: x.pain.length }) : x.pain.length ? t('{j} 피해서', { j: jointWords(x.pain) }) : '',
  x.light ? t('가볍게') : '',
].filter(Boolean).join(' · ');

/** 시트에서 고른 값으로 오늘 운동을 맞춘다 — ctx.done 은 운동 중일 때 끝낸 세트. was = 시트를 열 때의 값 */
export function fitPick(
  /** mins: undefined = 시간은 안 건드렸다(운동 중이면 처음 정한 끝 시각을 그대로 지킨다) · null = 그대로 */
  p: { pain: readonly Joint[]; light: boolean; mins: number | null | undefined },
  o: { ids?: readonly string[]; ctx: FitCtx; session?: FitSession | null; was: Today; now: number },
): { base: FitItem[]; startMin: number | null; chosen: number | null; fit: FitResult } {
  const { session, ctx } = o;
  const base = session ? baseOf(session) : baseItems(o.ids ?? [], ctx.level, ctx.sets);
  // 운동 중에 다시 열면 '40분'이 아니라 지금 실제로 남은 시간에서 시작한다(다 썼으면 '그대로')
  const left = timeLeft(session?.fit, o.now);
  const startMin = session ? (left != null ? Math.round(left / 60) : null) : o.was.mins;
  const chosen = p.mins === undefined ? startMin : p.mins;
  // '짧게 20분' 같은 루틴은 아무것도 안 골라도 그 시간에 맞춰 시작한다
  const mins = o.ids ? minsFor(o.ids, chosen) : chosen;
  const leftSec = session && p.mins === undefined ? leftSecOf(session, ctx, session.fit?.until ?? null, o.now) : mins != null ? mins * 60 : null;
  return { base, startMin, chosen, fit: fitToday(base, ctx, { pain: p.pain, light: p.light, leftSec }) };
}

export interface TuneSrc {
  /** 다음 차례 날의 종목(운동 중이면 안 쓴다) */
  ids: readonly string[];
  ctx: FitCtx;
  session?: FitSession | null;
  /** 저장해 둔 오늘 값(todayOf) */
  today: Today;
  now: number;
  /** 오늘 운동을 이미 끝냈다 — ids 는 다음 차례 날이다 */
  done?: boolean;
}
export interface TunePlan {
  /** 시트를 이 값으로 연다 */
  next: Today;
  /** 버튼 글자 */
  label: string;
  /** 지금 오늘 운동 · 눌렀을 때 오늘 운동 */
  before: FitResult;
  after: FitResult;
}

/** 이번에 한 말로 오늘 운동을 바꿀 것이 있으면 그 계획 — 이미 그렇게 되어 있거나 바꿔도 같으면 null */
export function planTune(said: CoachAsk | null, o: TuneSrc): TunePlan | null {
  if (!said) return null;
  // 끝낸 날의 시간 · 컨디션은 바꿀 운동이 없다(둘 다 오늘만 가는 값). 아픈 곳은 다음 날에도 이어진다
  const ask: CoachAsk = o.done && !o.session ? { ...said, mins: null, light: false } : said;
  const { session, now } = o;
  const cur: Today = session?.fit ? { pain: session.fit.pain, light: session.fit.light, mins: session.fit.mins } : o.today;
  const next: Today = {
    pain: JOINTS.filter((j) => ask.pain.includes(j) || (cur.pain.includes(j) && !ask.healed.includes(j))),
    light: cur.light || ask.light,
    mins: ask.mins ?? cur.mins,
  };
  if (next.pain.join() === cur.pain.join() && next.light === cur.light && next.mins === cur.mins) return null;
  if (!session && !o.ids.length) return null;

  const was: Today = session ? { pain: session.fit?.pain ?? [], light: session.fit?.light ?? false, mins: session.fit?.mins ?? null } : cur;
  const src = { ids: session ? undefined : o.ids, ctx: session ? { ...o.ctx, done: doneCounts(session.data) } : o.ctx, session, was, now };
  const after = fitPick({ pain: next.pain, light: next.light, mins: next.mins !== was.mins ? next.mins : undefined }, src).fit;
  const before = session ? nowFit(session, src.ctx) : fitPick({ pain: was.pain, light: was.light, mins: undefined }, src).fit;
  // "60분밖에 없어요" 인데 오늘 운동이 55분이면 눌러도 바뀌는 것이 없다 — 시간 말고 다른 말이 없었으면 버튼을 띄우지 않는다
  if (ask.mins != null && !ask.pain.length && !ask.healed.length && next.light === cur.light && sameFit(before, after)) return null;

  const back = ask.healed.filter((j) => cur.pain.includes(j));
  const label = [
    todayWords({ pain: ask.pain, light: ask.light && !cur.light, mins: ask.mins }),
    back.length ? t('{j} 쓰는 종목 다시 넣기', { j: jointWords(back) }) : '',
  ].filter(Boolean).join(' · ');
  return { next, label, before, after };
}

const restOfFit = (r: FitResult, id: string, ctx: Pick<FitCtx, 'level' | 'restPrefs'>): number => {
  const e = exById(id);
  return r.rest[id] ?? (e ? restFor(ctx.restPrefs, id, prescription(e, ctx.level).rest) : 0);
};
const sameFit = (a: FitResult, b: FitResult): boolean =>
  a.items.length === b.items.length && a.items.every((x, i) => x.id === b.items[i].id && x.sets === b.items[i].sets)
  && [...new Set([...Object.keys(a.rest), ...Object.keys(b.rest)])].every((id) => a.rest[id] === b.rest[id]);

/** 화면과 같은 분 — 전체는 5분 단위, 하는 중에 10분 아래로 남으면 그대로 */
export const shownMinutes = (sec: number, doing: boolean): number => (doing && sec < 600 ? Math.max(1, Math.round(sec / 60)) : roundMinutes(sec));

/** 코치 서버에 보내는 버튼 결과(functions/src/coach/today.ts Tune) — 지금과 달라지는 것만 */
export interface CoachTuneInfo {
  label: string;
  before: number;
  after: number;
  list: string[];
  swaps: { from: string; to: string }[];
  drops: string[];
  adds: string[];
  sets: { name: string; from: number; to: number }[];
  rest: { name: string; sec: number; was: number }[];
}
export function tuneInfo(p: TunePlan, o: { ctx: FitCtx; session?: FitSession | null; name: (id: string) => string }): CoachTuneInfo {
  const done: Record<string, number> = o.session ? doneCounts(o.session.data) : {};
  const open = (r: FitResult) => r.items.filter((x) => x.sets > (done[x.id] ?? 0));
  const a = open(p.before);
  const b = open(p.after);
  const had = (id: string) => a.some((x) => x.id === id);
  const swaps = b.filter((x) => x.from && !had(x.id) && had(x.from));
  const both = b.flatMap((x) => { const w = a.find((y) => y.id === x.id); return w ? [{ id: x.id, sets: x.sets, was: w.sets }] : []; });
  return {
    label: p.label,
    before: shownMinutes(p.before.sec, !!o.session), after: b.length ? shownMinutes(p.after.sec, !!o.session) : 0,
    list: b.slice(0, 10).map((x) => o.name(x.id)),
    swaps: swaps.slice(0, 6).map((x) => ({ from: o.name(x.from!), to: o.name(x.id) })),
    drops: a.filter((x) => !b.some((y) => y.id === x.id) && !swaps.some((y) => y.from === x.id)).slice(0, 8).map((x) => o.name(x.id)),
    adds: b.filter((x) => !had(x.id) && !swaps.includes(x)).slice(0, 4).map((x) => o.name(x.id)),
    sets: both.filter((x) => x.sets !== x.was).slice(0, 10).map((x) => ({ name: o.name(x.id), from: x.was, to: x.sets })),
    rest: both.map((x) => ({ name: o.name(x.id), sec: restOfFit(p.after, x.id, o.ctx), was: restOfFit(p.before, x.id, o.ctx) })).filter((x) => x.sec > 0 && x.sec !== x.was).slice(0, 10),
  };
}
