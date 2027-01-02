/**
 * 코치에 넘기는 '오늘 상태'(12/25) — 코치가 앱과 다른 말을 하지 않게: 오늘 할 종목 · 바꾼 종목 · 종목별 휴식 · 남은 시간 · 하는 중인 운동.
 * 저장해 둔 아픈 곳(건강 정보)은 넘기지 않는다: 동의 글(aiConsent)과 개인정보처리방침 3절에 없는 항목이다. 왜 바꿨는지 대신 무엇으로 바꿨는지만 보낸다.
 * 버튼 글자(tune.label)의 부위는 회원이 바로 이 질문에 쓴 말이라 이미 질문으로 가는 것이다.
 * 받는 쪽은 functions/src/coach/today.ts — 옛 서버는 이 칸을 무시한다. 순수 함수.
 */
import { exById } from '../data/exercises';
import type { ExerciseSession } from '../types';
import { prescription } from './prescription';
import { restFor } from './restPref';
import type { CoachAsk } from './coachAsk';
import { baseItems, fitToday, minsFor, nowFit, type FitCtx, type SessionFit, type Today } from './todayFit';
import { planTune, shownMinutes, tuneInfo, type CoachTuneInfo } from './tunePlan';

export interface CoachToday {
  /** 오늘 운동을 이미 끝냈다 — list 는 다음 차례 */
  done?: boolean;
  light: boolean;
  mins?: number;
  est?: number;
  /** left = 남은 운동(분) · have = 정한 시각까지 실제로 남은 분(0 = 지났다). 시간을 안 골랐으면 have 가 없다 */
  doing?: { name: string; set: number; sets: number; left?: number; have?: number };
  list: string[];
  swaps: { from: string; to: string }[];
  /** 오늘만 뺀 종목 — 어깨가 아픈 가슴날은 바꾸는 것이 아니라 통째로 빼고 다른 부위를 넣는다 */
  drops: string[];
  rest: { name: string; sec: number; mine: boolean }[];
  /** 이번 말 아래에 뜨는 버튼과 눌렀을 때의 결과 — 코치가 이것과 다른 종목 · 세트 · 휴식을 말하지 않게(utils/tunePlan) */
  tune?: CoachTuneInfo;
}

export function coachToday(o: {
  ids: readonly string[];
  today: Today;
  ctx: FitCtx;
  session?: { data: ExerciseSession[]; exIdx: number; fit?: SessionFit } | null;
  now: number;
  done?: boolean;
  /** 종목 이름을 화면에 보이는 말로 */
  name: (id: string) => string;
  /** 이번에 한 말에서 찾은 것(coachAsk.tuneAsk) */
  ask?: CoachAsk | null;
}): CoachToday | undefined {
  const { session, ctx } = o;
  const t = session?.fit ? { pain: session.fit.pain, light: session.fit.light, mins: session.fit.mins } : o.today;
  const mins = session ? null : minsFor(o.ids, t.mins);
  // 하는 중이면 다시 계산하지 않는다 — 화면에 보이는 그 목록을 말해야 한다
  const r = session ? nowFit(session, ctx)
    : fitToday(baseItems(o.ids, ctx.level, ctx.sets), ctx, { pain: t.pain, light: t.light, leftSec: mins != null ? mins * 60 : null });
  if (!r.items.length) return undefined;
  const have = session?.fit?.until != null ? Math.max(0, Math.round((session.fit.until - o.now) / 60_000)) : null;
  // 화면의 '약 55분' 과 같은 값으로 — 코치만 54분이라고 하지 않게
  const min = shownMinutes(r.sec, !!session);
  const plan = planTune(o.ask ?? null, { ids: o.ids, ctx, session, today: o.today, now: o.now, done: o.done });
  const prefs = ctx.restPrefs as Record<string, unknown> | undefined;
  const restOf = (id: string) => { const e = exById(id); return r.rest[id] ?? (e ? restFor(prefs as never, id, prescription(e, ctx.level).rest) : 0); };
  const cur = session?.data[session.exIdx];
  return {
    ...(o.done && !session ? { done: true } : {}),
    light: t.light,
    ...(!session && t.mins != null ? { mins: t.mins } : {}),
    ...(session ? {} : { est: min }),
    ...(cur ? { doing: { name: o.name(cur.id), set: cur.sets.filter((x) => x.done).length, sets: cur.sets.length, left: min, ...(have != null ? { have } : {}) } } : {}),
    list: r.items.slice(0, 10).map((x) => o.name(x.id)),
    swaps: r.items.filter((x) => x.from).slice(0, 6).map((x) => ({ from: o.name(x.from!), to: o.name(x.id) })),
    drops: r.dropped.slice(0, 6).map((x) => o.name(x.id)),
    rest: r.items.slice(0, 10).map((x) => ({ name: o.name(x.id), sec: restOf(x.id), mine: !(x.id in r.rest) && typeof prefs?.[x.id] === 'number' })).filter((x) => x.sec > 0),
    ...(plan ? { tune: tuneInfo(plan, { ctx, session, name: o.name }) } : {}),
  };
}
