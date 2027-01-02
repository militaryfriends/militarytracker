/**
 * 홈 화면 · 잠금 화면 위젯에 보일 것(12/31 대표: "위젯도 넣을거라서, 최적화된 위젯 기획하고 같이 반영").
 *
 * 위젯은 앱이 꺼져 있을 때도 떠 있는데, 그동안에는 앱 코드가 돌지 않는다. 그래서 앱이 켜져 있을 때 '언제부터 무엇을 보일지'를
 * 장면(frame)으로 미리 만들어 맡긴다: 지금 · 자정(먹은 것이 0으로) · 새벽 4시(운동 조절이 풀림) · 월요일(이번 주가 0회로) · 다시 시작하는 날.
 * 위젯 쪽(아이폰 modules/workout-live/widget/HomeWidget.swift, 안드로이드 modules/home-widget)은 계산하지 않고 시각에 맞는 장면을 그리기만 한다.
 *
 * 숫자는 오늘 탭의 '오늘 할 일'과 같은 함수에서 나온다. 여기서 따로 셈하지 않는다.
 * 식단 칸은 섭식 · 약 이야기를 한 회원에게는 거둔다(코치가 먹는 말을 먼저 꺼내지 않는 것과 같은 기준, utils/coachDaily careOf).
 */
import { t, tr } from '../i18n';
import type { BodyProject, MealRecord, Plan, UserProfile, WeightRecord, WorkoutLog } from '../types';
import { calcBodyStats } from './body';
import { normBook } from './coachBook';
import { careOf } from './coachDaily';
import { restNow, shortDay, type Rest } from './restDays';
import { lateFinish, weekStreak } from './stats';
import { daySets, roundMinutes } from './prescription';
import { baseItems, careDay, fitCtx, fitToday, minsFor, todayOf } from './todayFit';
import { PT_PART_LABEL, isPt, ptOf, weekGoalOf } from './pt';
import { todayDayOf, type PickedDay } from './todayDay';
import { eatenOn } from './todayEaten';
import { onlyIds, onlyOf, type TodayOnly } from './todayOnly';

export interface WidgetInput {
  uid: string | undefined;
  plan: Plan | null;
  logs: WorkoutLog[];
  meals: readonly MealRecord[];
  weights: WeightRecord[];
  profile: UserProfile | null | undefined;
  project: BodyProject | null | undefined;
  pickedDay?: PickedDay | null;
  /** PT 받는 요일 · PT 에 맞춰 다음 차례를 고르나(utils/pt.ts) */
  ptWeek?: (number | null)[] | null;
  ptSmart?: boolean;
  todayOnly?: TodayOnly | null;
  care?: unknown;
  restPrefs?: unknown;
  rests?: readonly Rest[];
  coachBook?: unknown;
}

export interface WidgetFrame {
  /** 이때부터(epoch ms) */
  at: number;
  /** go 할 운동 · done 끝냄 · rest 쉬어 가는 중 · none 루틴 없음 */
  mode: 'go' | 'done' | 'rest' | 'none';
  /** 작은 글씨 · 큰 글씨 · 그 아래 */
  label: string;
  title: string;
  sub: string;
  /** 이번 주(월~일) 운동한 날 — '0100100' */
  week: string;
  /** 이번 주 횟수 / 목표 */
  did: number;
  goal: number;
  /** 식단 칸. 없으면 위젯이 이번 주를 크게 보인다 */
  food: null | {
    /** 남은 칼로리 · 넘은 칼로리 */
    label: string;
    num: string;
    over: boolean;
    /** 0 ~ 1 */
    pct: number;
    /** '62 / 140g' */
    protein: string;
    proteinPct: number;
  };
}

export interface WidgetData {
  v: 1;
  /** 위젯에 늘 있는 글자 */
  words: { week: string; dow: string[]; protein: string };
  frames: WidgetFrame[];
}

const ymd = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clamp01 = (n: number): number => Math.round(Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0)) * 1000) / 1000;

/** 그 시각에 보일 장면 하나 */
export function widgetFrame(s: WidgetInput, at: number): WidgetFrame {
  const day = careDay(at);
  const today = ymd(at);
  // 자정을 넘겨 끝낸 운동은 몇 시간 동안 시작한 날의 것으로 본다(오늘 탭과 같다)
  const late = lateFinish(s.logs, at);
  const trainDay = late ? late.date : today;
  const trainDate = new Date(late ? `${late.date}T12:00:00` : at);
  const streak = weekStreak(s.logs, trainDate);
  const base = {
    at,
    week: streak.map((x) => (x ? '1' : '0')).join(''),
    did: streak.filter(Boolean).length,
    goal: weekGoalOf(s.plan?.days.length ?? s.profile?.days ?? 3, s.ptWeek),
    food: foodOf(s, at, today),
  };
  if (!s.plan?.days.length) return { ...base, mode: 'none', label: t('오늘 운동'), title: t('루틴 고르기'), sub: t('나에게 맞는 루틴부터 골라요') };

  const { idx, other } = todayDayOf({ plan: s.plan, logs: s.logs, pickedDay: s.pickedDay, ptSmart: s.ptSmart }, day);
  const d = s.plan.days[idx];
  const sets = s.logs.filter((l) => l.date === trainDay).reduce((a, l) => a + l.totalSets, 0);
  // PT 만 받은 날 — 세트 대신 한 부위로 말한다(1/1)
  const pt = s.logs.map((l) => (l.date === trainDay ? ptOf(l) : undefined)).find((x) => !!x);
  if (pt && !other && !s.logs.some((l) => l.date === trainDay && l.totalSets > 0 && !isPt(l))) {
    return { ...base, mode: 'done', label: t('오늘 운동 끝'), title: ['PT', ...pt.parts.map((p) => tr(PT_PART_LABEL[p]))].join(' · '), sub: t('다음 운동 {name}', { name: tr(d.name) }) };
  }
  if (sets > 0 && !other) {
    const did = s.logs.find((l) => l.date === trainDay && l.totalSets > 0 && !isPt(l))?.dayName;
    return { ...base, mode: 'done', label: t('오늘 운동 끝'), title: tr(did ?? d.name), sub: t('{n}세트 완료 · 다음 {name}', { n: sets, name: tr(d.name) }) };
  }
  const rest = restNow(s.rests ?? [], day, s.logs[0]?.createdAt ?? null);
  if (rest) return { ...base, mode: 'rest', label: t('쉬어 가는 중'), title: t('{d}에 다시 시작', { d: shortDay(rest.back) }), sub: t('다음 운동 {name}', { name: tr(d.name) }) };

  // 종목 수 · 분은 아픈 곳 · 시간 · 컨디션까지 얹은 값 — '시작'을 누르면 나오는 그대로
  const ids = onlyIds(d.ids, idx, onlyOf(s.todayOnly, { plan: s.plan, logs: s.logs, today: day }));
  const pick = todayOf(s.care, day);
  const ctx = fitCtx(s.profile, s.restPrefs, daySets(d));
  const mins = minsFor(ids, pick.mins);
  const fit = fitToday(baseItems(ids, ctx.level, ctx.sets), ctx, { pain: pick.pain, light: pick.light, leftSec: mins != null ? mins * 60 : null });
  return { ...base, mode: 'go', label: t('오늘 운동'), title: tr(d.name), sub: t('{n}종목 · 약 {m}분', { n: fit.items.length, m: roundMinutes(fit.sec) }) };
}

function foodOf(s: WidgetInput, at: number, today: string): WidgetFrame['food'] {
  if (!s.uid || careOf(normBook(s.coachBook).talk, at).noFood) return null;
  const st = calcBodyStats(s.profile, s.weights, s.project);
  if (!st || !(st.kcal > 0)) return null;
  const e = eatenOn(s.meals, s.uid, today) ?? { kcal: 0, p: 0 };
  const left = st.kcal - e.kcal;
  return {
    label: left < 0 ? t('넘은 칼로리') : t('남은 칼로리'),
    num: Math.abs(left).toLocaleString('en-US'),
    over: left < 0,
    pct: clamp01(e.kcal / st.kcal),
    protein: `${e.p} / ${st.protein}g`,
    proteinPct: clamp01(e.p / Math.max(1, st.protein)),
  };
}

/** 앱을 안 열어도 맞게 바뀌어야 하는 시각들 — 앞으로 보름의 자정과 새벽 4시 */
export function widgetTimes(now: number, days = 15): number[] {
  const out = [now];
  const d0 = new Date(now);
  for (let i = 0; i <= days; i++) {
    for (const h of [0, 4]) {
      const x = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i, h, 0, 0, 0).getTime();
      if (x > now) out.push(x);
    }
  }
  return out;
}

const same = (a: WidgetFrame, b: WidgetFrame): boolean => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 });

export function widgetData(s: WidgetInput, now: number = Date.now()): WidgetData {
  const frames: WidgetFrame[] = [];
  for (const at of widgetTimes(now)) {
    const f = widgetFrame(s, at);
    if (!frames.length || !same(frames[frames.length - 1], f)) frames.push(f);
  }
  return {
    v: 1,
    words: { week: t('이번 주'), dow: ['월', '화', '수', '목', '금', '토', '일'].map((x) => tr(x)), protein: t('단백질') },
    frames,
  };
}
