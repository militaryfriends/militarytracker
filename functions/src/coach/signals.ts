/**
 * 코치 신호 엔진 — 좋은 코치가 기록을 보고 내리는 판단을 규칙으로 옮긴 것.
 *
 * 순수 함수(입력 → 현황 · 신호 · 이번 답에서 꺼낼 것). Firestore 를 읽는 쪽은 context.ts.
 * 모델은 여기서 나온 사실만 본다 — 질문 종류와 닿는 현황 줄만(statusFor), 짚을 신호는 하나만(pickFocus).
 * 보여 주지 않은 것은 모델이 꺼낼 수 없다(판단은 코드가, 말은 AI 가).
 * 칼로리 숫자는 만들지 않는다 — 하루 목표는 앱 엔진 값 하나뿐이고(숫자는 한 곳에서만),
 * 정체가 길어지면 체크인 때 서버 엔진이 트랙을 다시 계산한다.
 * 기준값은 초안 — 평가셋(scripts/coach-eval)으로 다듬는다.
 */

import { askedExercises } from './talk';
import { suggestNext } from '../engine/progression';
import { EX_META } from './catalog';
import { bodyLines, type BodyIn } from './body';
import { checkinDue } from './checkin';
import { fastLossLimit, youngForFastCut } from '../engine/projection';
import { heldMonth } from '../engine/reach';
import { readDiet, type DietIn } from './diet';
import { CARDIO_DAY_IDX, CARDIO_Q, cardioLines, cardioLogs, cardioTodayLine, pickCardio, type CardioDone, type CardioMachine } from './cardio';

export type Phase = 'cut' | 'gain' | 'keep';

export interface SigLog {
  date: string; // YYYY-MM-DD (로컬)
  createdAt: string;
  totalSets: number;
  /** 유산소(-2) · PT(-3) · 루틴(0~) — 없으면 루틴으로 본다 */
  dayIdx?: number;
  /** 그날 루틴의 이름 */
  dayName?: string;
  /** 실제로 한 시간(초) */
  durationSec?: number;
  exercises: { id: string; best?: { w: number; r: number }; sets?: { w: number; r: number }[]; cardio?: CardioDone }[];
}

export interface SigWeight {
  date: string;
  kg: number;
  createdAt?: string;
  /** 'profile' = 온보딩 · 내 정보에서 체중을 새로 넣은 기록 — 추세는 여기서부터 다시 잰다(앱 trendWeight 와 같게) */
  src?: string;
}

export interface SigProject {
  startedAt: string;
  months: number;
  phases: { phase: Phase; from: number; to: number }[];
  /** 달마다 예상 체중 — track[i] = (i + trackOffset) 개월째 */
  track: { weightKg: number }[];
  trackOffset: number;
  startWeightKg: number;
  /** 프로젝트의 계획 방식(cut_fast · cut …) — '너무 빠름' 기준을 앱 체크인과 같게(fastLossLimit). 없으면 주 1% */
  strategy?: string | null;
  /** 체크인에서 이미 닿은 것 — 'goal' 목표 몸(reachedAt) · 'cut' 감량 목표(cutDoneAt). 앱 식단(engine/reach nutritionPoint)처럼 그 단계를 '유지'로 본다(12/25) */
  done?: 'goal' | 'cut' | null;
  /** 체크인으로 확인한 달(engine/reach seenMonth) — 그 뒤로는 더 먹는 단계로 넘어가지 않는다 */
  seen?: number;
}

export interface SignalInput {
  now: number;
  /** 회원이 있는 곳의 오늘 날짜(YYYY-MM-DD, coach/clock.ts) — 기록의 날짜가 기기 달력이라 같은 달력으로 센다(12/25). 없으면 한국 날짜 */
  today?: string;
  /** 주당 목표 운동 일수 (플랜 일수 → 프로필 days → 3) */
  targetDays: number;
  /** 프로젝트가 없을 때의 방향 — profile.strategy / goal 에서 */
  fallbackPhase: Phase;
  /** 프로젝트가 없을 때의 계획 방식(profile.strategy) — '너무 빠름' 기준용. 없으면 주 1% */
  fallbackStrategy?: string | null;
  logs: SigLog[];
  weights: SigWeight[];
  project: SigProject | null;
  /** 진행 중인 프로젝트에서 서버 판정(reportId)을 받은 마지막 체크인의 시각 — 앱 홈 카드가 세는 것과 같은 체크인(context.ts) */
  lastCheckinAt: string | null;
  /** 그 체크인의 개월(monthIndex) — 마지막 달 체크인을 했는지(기간 끝) 볼 때 쓴다. 없으면 0 */
  lastCheckinMonth?: number;
  /** 종목 id → 이름 (앱이 보낸다, 글자만). 없으면 서버 종목표(EX_META)의 한국어 이름 */
  exNames: Record<string, string>;
  /** 이 회원이 루틴에서 그 종목을 하는 세트 수(record.setsFor) — 없으면 종목 표의 수. 표의 수를 '목표' 로 적어 회원이 정한 4세트를 3세트라고 말했다(1/3) */
  setsOf?: (id: string) => number | null;
  /** 프로필의 장소 · 가진 기구(12/14) — 없으면 줄을 안 만든다 */
  kit?: { env?: string | null; equip?: string[] | null } | null;
  /** 유산소(2027-01-01) — 나이(최대 감량 여부) · 요일 루틴에 회원이 넣거나 뺀 유산소 */
  cardio?: { age?: number | null; height?: number | null; weight?: number | null; days?: { name: string; cardio?: string[] }[] | null } | null;
  /** 프로필의 신경 쓰이는 부위(chest · back …) */
  focusParts?: string[] | null;
  /** 몸 구성 — 분석 · 프로젝트 · 체크인(12/14, coach/body.ts) */
  body?: BodyIn | null;
  /** 먹은 것 기록(12/25, coach/diet.ts) — 회원이 '코치가 식단 기록 보기'를 켰을 때만 온다 */
  diet?: DietIn | null;
}

export type SignalKey =
  | 'fast_loss' | 'off_track' | 'missed' | 'plateau' | 'fast_gain' | 'checkin_due' | 'pr' | 'streak' | 'no_weight' | 'journey'
  | 'under_kcal' | 'over_kcal' | 'low_protein' | 'diet_ok';

export interface Signal {
  key: SignalKey;
  /** 클수록 먼저 */
  priority: number;
  /** 판정 한 줄 (숫자 포함 — AI 는 이 숫자만 인용) */
  text: string;
  /** 이 신호가 답의 중심일 때 코치가 할 일 */
  action: string;
  /**
   * 완성된 한 문장 — 문제 신호는 답 끝에 서버가 붙이는 말(mention), 성과 신호는 응원 한 줄(cheer).
   * 모델에게 "끝에 한 문장으로만" 을 시키면 원인 분석 · 추가 지시가 따라붙어서, 문장을 코드가 쓴다.
   */
  say: string;
  /** say 의 영어판(2026-12-05 다국어, coach/en.ts) */
  sayEn?: string;
  /** say 의 일본어판(2026-12-09, coach/ja.ts) */
  sayJa?: string;
  /** say 의 중국어(간체)판(2026-12-23, coach/zh.ts) */
  sayZh?: string;
}

/** 현황 줄 — 묶음(g)으로 질문 종류에 맞는 것만 모델에 준다 */
export type StatusGroup = 'phase' | 'week' | 'lifts' | 'habit' | 'weight' | 'plan' | 'project'
  | 'body' | 'kit' | 'trend' | 'strength' | 'diet_today' | 'diet_week' | 'sodium' | 'best' | 'cardio' | 'cardio_day';
export interface StatusLine {
  g: StatusGroup;
  t: string;
  /** trend 줄의 종목 이름 — 질문에 나온 종목을 골라 보여 준다(statusFor) */
  ex?: string;
  /** cardio 줄 — 다리 · 허리가 아플 때의 글 · 어느 기구인지(coach/cardio.ts) */
  sore?: string;
  machine?: CardioMachine;
  brief?: boolean;
}

export interface SignalResult {
  phase: Phase;
  status: StatusLine[];
  signals: Signal[];
  /** 오늘 운동 기록이 있다 */
  todayDone: boolean;
  /** 진행 중인 프로젝트 — 기간 진행률(0~1)과 엔진 예상 대비 '계획 범위 안' 여부. 응원 문장 고르기에 쓴다 */
  progress: { pct: number; onPlan: boolean } | null;
}

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

const r1 = (x: number) => Math.round(x * 10) / 10;
const sgn = (x: number) => (r1(x) > 0 ? '+' : r1(x) < 0 ? '−' : '±') + Math.abs(r1(x));
/** 로컬(한국) 날짜 문자열 */
export const kstDate = (t: number) => new Date(t + KST).toISOString().slice(0, 10);
const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
const tOf = (w: SigWeight) => {
  const t = w.createdAt ? Date.parse(w.createdAt) : Date.parse(`${w.date}T12:00:00+09:00`);
  return Number.isFinite(t) ? t : NaN;
};
const agoKo = (d: number) => (d <= 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`);

/** 최소제곱 기울기(kg/일) */
function slope(pts: { t: number; kg: number }[]): number {
  const n = pts.length;
  const mt = pts.reduce((s, p) => s + p.t, 0) / n;
  const mk = pts.reduce((s, p) => s + p.kg, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    num += (p.t - mt) * (p.kg - mk);
    den += (p.t - mt) ** 2;
  }
  return den > 0 ? (num / den) * DAY : 0;
}

/** 프로젝트 몇 개월째(소수) */
const monthsSince = (startedAt: string, now: number) => Math.max(0, (now - Date.parse(startedAt)) / DAY / 30.44);

/** m 개월째의 예상 체중 — 달 사이는 직선으로 */
function expectedAt(p: SigProject, m: number): number | null {
  if (!p.track.length) return null;
  const mm = Math.max(0, Math.min(p.months, m));
  const at = (month: number) => {
    if (month <= 0) return p.startWeightKg;
    const i = Math.max(0, Math.min(p.track.length - 1, month - p.trackOffset));
    return p.track[i].weightKg;
  };
  const lo = Math.floor(mm);
  return at(lo) + (at(lo + 1) - at(lo)) * (mm - lo);
}

/** 지금 시점의 예상 체중 */
export const expectedWeightNow = (p: SigProject, now: number) => expectedAt(p, monthsSince(p.startedAt, now));

export function phaseNow(p: SigProject | null, now: number, fallback: Phase): Phase {
  if (!p) return fallback;
  const spanAt = (m: number) => p.phases.find((s) => m + 1 >= s.from && m + 1 <= s.to) ?? p.phases[p.phases.length - 1];
  const span = spanAt(heldMonth((m) => spanAt(m)?.phase, p.seen, Math.floor(monthsSince(p.startedAt, now))));
  const phase = span?.phase ?? fallback;
  return p.done === 'goal' || (p.done === 'cut' && phase === 'cut') ? 'keep' : phase;
}

const PHASE_KO: Record<Phase, string> = { cut: '감량', gain: '증량', keep: '유지' };

export function computeSignals(i: SignalInput): SignalResult {
  // 이름표 — 앱이 보낸 이름(언어에 맞춘 것) 먼저, 없으면 서버 종목표
  // `${id}_sec` — 초로 재는 새 종목의 이름(앱 coach.tsx). 옛 서버가 초를 횟수로 읽지 않게 열쇠를 다르게 보낸다
  const nameOf = (id: string): string | undefined => i.exNames[id] ?? i.exNames[`${id}_sec`] ?? EX_META[id]?.[0];
  const today = i.today ?? kstDate(i.now);
  const todayN = dayNum(today);
  const phase = phaseNow(i.project, i.now, i.fallbackPhase);
  const status: StatusLine[] = [{ g: 'phase', t: `지금 단계: ${PHASE_KO[phase]}` }];
  const signals: Signal[] = [];
  const target = Math.max(1, Math.min(7, Math.round(i.targetDays) || 3));

  // ── 먹은 것 기록 ── 체중 문제의 원인이 되므로 먼저 읽는다
  const diet = i.diet ? readDiet(i.diet, phase, todayN, dayNum) : null;
  if (diet?.today) status.push({ g: 'diet_today', t: diet.today });
  if (diet?.week) status.push({ g: 'diet_week', t: diet.week });
  if (diet?.sodium) status.push({ g: 'sodium', t: diet.sodium });
  const eat = diet?.avg && diet.verdict ? { ...diet.avg, v: diet.verdict } : null;
  /** 체중 문제의 원인으로 짚을 만한 기록 — 감량인데 많이, 증량인데 적게. 없으면 null */
  const eatWhy = eat && ((phase === 'cut' && eat.v.kcal === 'high') || (phase === 'gain' && eat.v.kcal === 'low'))
    ? `지난 ${eat.days}일 먹은 것 기록이 하루 목표의 평균 ${eat.kcalPct}%` : null;
  /** 체중 신호(정체 · 예상 이탈)가 이미 먹은 양을 원인으로 말했다 — 같은 말을 따로 꺼내지 않는다 */
  let eatSaid = false;

  // ── 운동 ──
  const dates = [...new Set(i.logs.map((l) => l.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  const weekday = (new Date(todayN * DAY).getUTCDay() + 6) % 7; // 월 0 … 일 6
  const monday = todayN - weekday;
  const inWeek = (w: number) => dates.filter((d) => dayNum(d) >= monday - 7 * w && dayNum(d) < monday - 7 * w + 7).length;
  const thisWeek = inWeek(0);
  const last = dates.length ? dates[dates.length - 1] : null;
  const sinceLast = last ? todayN - dayNum(last) : null;
  // 유산소만 한 날은 '오늘 운동을 끝낸 날' 이 아니다 — 앱(utils/stats doneToday)과 같게. 횟수에는 센다(앱 이번 주 운동과 같다)
  const todayDone = i.logs.some((l) => l.dayIdx !== CARDIO_DAY_IDX && /^\d{4}-\d{2}-\d{2}$/.test(l.date) && dayNum(l.date) >= todayN);
  // 숫자를 늘어놓으면 모델이 바꿔 읽는다("1/3회" → "채웠다", "2회 · 0회 · 5회" → 순서를 거꾸로) — 판정까지 문장으로 적는다
  const leftW = Math.max(0, target - thisWeek);
  // 주 중간의 "0회 · 3회 남음" 을 "끊겼다 · 줄었다" 로 읽지 않게, 남은 요일로 채울 수 있는지도 적는다
  const daysLeft = 7 - weekday; // 오늘 포함
  status.push({ g: 'week', t: leftW
    ? `이번 주 운동: ${thisWeek}회 함 — 목표 ${target}회까지 ${leftW}회 남음 (오늘 ${WEEKDAYS[weekday]}요일, ${leftW <= daysLeft ? '남은 요일로 채울 수 있음' : '이번 주에 다 채우기는 어려움'} — 이번 주에 남은 날: ${WEEKDAYS.slice(weekday).map((d, k) => (k ? d : `오늘(${d})`)).join(' · ')}${daysLeft === 1 ? '뿐' : ''})`
    : `이번 주 운동: ${thisWeek}회 함 — 이번 주 목표 ${target}회를 채움 (오늘 ${WEEKDAYS[weekday]}요일)` });
  status.push({ g: 'week', t: sinceLast === null ? '운동 기록: 아직 없음' : `마지막 운동: ${agoKo(sinceLast)}${sinceLast > 0 ? '' : todayDone ? ' (오늘은 이미 운동함)' : ' (유산소만 함 — 루틴 운동은 하지 않음)'}` });
  const metWeeks = [1, 2, 3].filter((w) => inWeek(w) >= target).length;
  const avg3 = (inWeek(1) + inWeek(2) + inWeek(3)) / 3;
  if (dates.length) {
    status.push({ g: 'habit', t: metWeeks === 3
      ? `지난 3주: 3주 모두 목표(주 ${target}회)를 채움`
      : `지난 3주: 목표(주 ${target}회)를 채운 주는 ${metWeeks}주 · 지난주는 ${inWeek(1)}회` });
  }

  if (sinceLast !== null && sinceLast >= 5) {
    signals.push({ key: 'missed', priority: 60, text: `마지막 운동이 ${sinceLast}일 전`,
      action: '비난하지 않는다. 오늘 할 가장 작은 운동(플랜 첫 종목 2~3세트, 10~20분)을 next 로 주고, 무엇이 막는지는 끝에 하나만 묻는다',
      say: `참고로 마지막 운동이 ${sinceLast}일 전입니다. 오늘 10분만 해도 흐름이 이어집니다.`,
      sayEn: `By the way, your last workout was ${sinceLast} days ago. Even 10 minutes today keeps the streak going.`,
      sayJa: `ちなみに最後のトレーニングは${sinceLast}日前です。今日10分だけでも流れが続きます。`,
      sayZh: `顺便说一下，你上次训练是${sinceLast}天前。今天哪怕只练10分钟，节奏也能接上。` });
  } else if (sinceLast !== null && weekday >= 3 && thisWeek === 0) {
    signals.push({ key: 'missed', priority: 55, text: `이번 주 운동을 아직 한 번도 안 함(${WEEKDAYS[weekday]}요일)`,
      action: '비난하지 않는다. 남은 요일에 맞춘 현실적인 횟수 하나를 next 로',
      say: '참고로 이번 주는 아직 운동 기록이 없습니다.', sayEn: "By the way, you haven't logged a workout this week yet.",
      sayJa: 'ちなみに今週はまだトレーニングの記録がありません。',
      sayZh: '顺便说一下，这周还没有训练记录。' });
  }

  // 연속 달성 주
  let streak = 0;
  for (let w = 1; w <= 8; w++) {
    if (inWeek(w) >= target) streak++;
    else break;
  }
  if (streak >= 2) {
    signals.push({ key: 'streak', priority: 25, text: `지난주까지 ${streak}주 연속 주 ${target}회 목표 달성`, action: '꾸준함을 짧게 인정',
      say: `지난주까지 ${streak}주 연속으로 주 ${target}회를 채우셨습니다.`,
      sayEn: `You've hit ${target} workouts a week for ${streak} weeks straight.`,
      sayJa: `先週まで${streak}週連続で週${target}回を達成しています。`,
      sayZh: `到上周为止，你已经连续${streak}周完成每周${target}次训练。` });
  }

  // 기록 갱신 — 최근 7일 기록이 그 전 최고(추정 1RM)를 넘은 종목
  const e1 = (b: { w: number; r: number }) => b.w * (1 + b.r / 30);
  const recent = i.logs.filter((l) => todayN - dayNum(l.date) <= 6);
  const older = i.logs.filter((l) => todayN - dayNum(l.date) > 6);
  const prs: string[] = [];
  const prsEn: string[] = [];
  const prsJa: string[] = [];
  const prsZh: string[] = [];
  for (const l of recent) {
    for (const ex of l.exercises) {
      if (!ex.best || !(ex.best.w > 0) || !(ex.best.r > 0) || !nameOf(ex.id) || timedId(ex.id)) continue;
      const prev = older.flatMap((o) => o.exercises.filter((x) => x.id === ex.id && x.best).map((x) => e1(x.best!)));
      if (!prev.length) continue;
      const nm = nameOf(ex.id)!;
      if (e1(ex.best) > Math.max(...prev) * 1.005 && !prs.some((p) => p.startsWith(nm))) {
        prs.push(`${nm} ${ex.best.w}kg × ${ex.best.r}회`);
        prsEn.push(`${nm} ${ex.best.w}kg × ${ex.best.r} reps`);
        prsJa.push(`${nm} ${ex.best.w}kg × ${ex.best.r}回`);
        prsZh.push(`${nm} ${ex.best.w}kg × ${ex.best.r}次`);
      }
    }
  }
  if (prs.length) {
    signals.push({ key: 'pr', priority: 30, text: `최근 7일 개인 기록 갱신: ${prs.slice(0, 2).join(', ')}`, action: '종목과 숫자를 그대로 짚어 인정',
      say: `최근 7일 사이 ${prs[0]}, 개인 기록 갱신입니다.`, sayEn: `New personal record in the last 7 days: ${prsEn[0]}.`,
      sayJa: `直近7日間で、${prsJa[0]}で自己ベスト更新です。`,
      sayZh: `最近7天${prsZh[0]}，刷新了个人最佳。` });
  }

  // 종목별 최근 기록 — "언제 올려요 · 몇 kg 해요" 에 답할 재료(앱이 보내는 최근 기록 줄에는 무게가 없다)
  const lifts: string[] = [];
  const seen = new Set<string>();
  for (const l of [...i.logs].sort((a, b) => b.date.localeCompare(a.date))) {
    if (todayN - dayNum(l.date) > 28) break;
    for (const ex of l.exercises) {
      const name = nameOf(ex.id);
      if (!name || seen.has(ex.id) || !ex.best || !(ex.best.w > 0) || !(ex.best.r > 0)) continue;
      seen.add(ex.id);
      if (lifts.length < 6) lifts.push(`${name} ${ex.best.w}kg × ${ex.best.r}회`);
    }
  }
  // 최고 기록 · 추정 1RM(12/31) — 앱 '개인 기록' 화면에 있는 숫자를 코치가 모른다고 했다. 같은 식(Epley), 물을 때만 준다(BEST_Q)
  const top = new Map<string, { w: number; r: number; date: string; n: number }>();
  for (const l of i.logs) for (const ex of l.exercises) {
    if (!nameOf(ex.id) || timedId(ex.id)) continue;
    const had = top.get(ex.id);
    const n = (had?.n ?? 0) + 1;
    const b = setsOf(ex).filter((x) => x.w > 0 && x.r > 0).sort((a, c) => e1(c) - e1(a))[0];
    if (b && (!had || e1(b) > e1(had))) top.set(ex.id, { ...b, date: l.date, n }); else if (had) had.n = n;
  }
  const tops = [...top].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  if (tops.length) {
    status.push({ g: 'best', t: `종목별 최고 기록(최근 기록 ${i.logs.length}번 안에서, 추정 1RM 은 Epley 식): ${tops
      .map(([id, b]) => `${nameOf(id)} ${b.w}kg × ${b.r}회(${md(b.date)}${b.r > 1 ? `, 추정 1RM ${Math.round(e1(b))}kg` : ''})`).join(' · ')}` });
    const month = i.logs.filter((l) => l.date.slice(0, 7) === today.slice(0, 7)).length;
    if (month) status.push({ g: 'best', t: `이번 달 운동: ${month}번` });
  }
  if (lifts.length) status.push({ g: 'lifts', t: `종목별 최근 기록: ${lifts.join(' · ')}` });

  // 종목별 추이(12/14) — 최근 3번의 세트 기록과 목표 반복, 그리고 코드가 내린 판정("올릴 때 · 반복을 채우는 중 · 정체")
  for (const t of liftTrends(i.logs, nameOf, todayN, i.setsOf)) status.push({ g: 'trend', t: t.t, ex: t.name });
  // 감량 · 유지 중 근력 — 최근 2주 최고 vs 3~6주 전 최고(추정 1RM). "근육 빠지나요" 에 답할 재료
  const st = strengthLine(i.logs, nameOf, todayN);
  if (st) status.push({ g: 'strength', t: st });

  // 유산소(2027-01-01) — 물을 때만 준다(statusFor). 감량 + 헬스장이면 앱이 값을 올리고 내려 주는 회원이다
  const runs = cardioLogs(i.logs);
  const plan = i.project ? i.project.strategy : i.fallbackStrategy;
  for (const l of cardioLines(runs, {
    now: i.now, today, monday: new Date(monday * DAY).toISOString().slice(0, 10), cut: phase === 'cut' && i.kit?.env !== 'home',
    fast: plan === 'cut_fast' && !youngForFastCut(Number(i.cardio?.age)), days: i.cardio?.days, p: i.cardio,
  })) status.push({ g: 'cardio', ...l });
  const ran = cardioTodayLine(runs, today);
  if (ran) status.push({ g: 'cardio_day', t: ran });

  // 가진 기구 · 신경 쓰이는 부위(프로필) — 없는 기구 종목을 권하지 않게
  const kitT = kitLine(i.kit);
  if (kitT) status.push({ g: 'kit', t: kitT });
  const fp = (i.focusParts ?? []).map((k) => FOCUS_KO[k]).filter(Boolean);
  // '신경 쓰이는 부위' 라고만 주면 아픈 곳으로 읽고 그 부위 종목을 빼라고 했다(12/25 실제 AI 점검: "어깨가 신경 쓰이시니 숄더프레스는 빼고") — 온보딩에서 보조 종목을 더 받으려고 고른 곳이다
  if (fp.length) status.push({ g: 'kit', t: `더 키우고 싶어 고른 부위(보조 종목을 더 넣어 둠): ${fp.join(' · ')} — 아픈 곳이 아니다` });

  // 체크인까지 — 끝 문장(say)에서 "N일 뒤 체크인 때 다시 계산" 을 말하려고 먼저 구한다.
  // 앱 홈 카드와 같은 계산(coach/checkin.ts, 12/21) — 예전엔 '마지막 체크인 뒤 24시간 × 28번'으로 세어 홈은 "체크인할 때예요"인데 코치는 "2일 남음"이라고 했다
  const chk = i.project
    ? checkinDue(i.project.startedAt, i.lastCheckinAt, i.lastCheckinMonth ?? 0, i.project.months, i.now)
    : null;
  /** 다음 체크인까지 남은 날(0 이하 = 지금 할 때) — 프로젝트가 없거나 기간의 체크인이 끝났으면 null */
  const dueIn = chk && !chk.ended ? chk.dueIn : null;
  const recalc = dueIn === null
    ? '먹는 것을 일주일만 빠짐없이 기록해 보면 원인이 보입니다'
    : dueIn <= 0 ? '지금 체크인하면 엔진이 계획을 다시 계산합니다' : `${dueIn}일 뒤 체크인 때 엔진이 계획을 다시 계산합니다`;
  const recalcEn = dueIn === null
    ? 'Log everything you eat for just one week and the cause will show'
    : dueIn <= 0 ? 'Check in now and the app will recalculate your plan' : `The app will recalculate your plan at your check-in in ${dueIn} days`;
  const recalcJa = dueIn === null
    ? '食べたものを1週間だけ漏れなく記録すると原因が見えてきます'
    : dueIn <= 0 ? '今チェックインするとエンジンが計画を計算し直します' : `${dueIn}日後のチェックインでエンジンが計画を計算し直します`;
  const recalcZh = dueIn === null
    ? '把吃的东西完整记录一周，就能看出原因'
    : dueIn <= 0 ? '现在打卡，应用会重新计算计划' : `${dueIn}天后打卡时，应用会重新计算计划`;

  // ── 체중 ──
  const wsAll = i.weights
    .map((w) => ({ t: tOf(w), kg: Number(w.kg), reset: w.src === 'profile' }))
    .filter((w) => Number.isFinite(w.t) && w.kg > 25 && w.kg < 300)
    .sort((a, b) => a.t - b.t);
  // 체중을 새로 넣은 기록(온보딩 다시 · 내 정보 수정)이 있으면 그 앞 기록은 추세에 쓰지 않는다 —
  // 72 → 98 로 고쳐 넣은 것을 "주 +8kg 으로 너무 빠르게 느는 중" 으로 읽지 않게(12/4 재검토)
  const resetAt = wsAll.map((w) => w.reset).lastIndexOf(true);
  const ws = resetAt >= 0 ? wsAll.slice(resetAt) : wsAll;
  const latest = ws.length ? ws[ws.length - 1] : null;
  /** 이번 달 계획 속도(kg/주) — 프로젝트가 있을 때만 */
  const planWk = i.project ? expectedWeeklyGain(i.project, i.now) : null;
  /** 너무 빠른 감량 · 증량 — 이때는 '지금까지 온 거리' 를 성과로 치지 않는다 */
  let tooFast = false;
  if (!latest) {
    status.push({ g: 'weight', t: '체중 기록: 없음' });
  } else {
    const ago = Math.floor((i.now - latest.t) / DAY);
    status.push({ g: 'weight', t: `최근 체중: ${r1(latest.kg)}kg (${agoKo(ago)} 기록)` });
    if (ago >= 7) {
      signals.push({ key: 'no_weight', priority: 20, text: `체중 기록이 ${ago}일째 없음`,
        action: '추세를 말할 수 없다고 알리고, 내일 아침 공복 체중 기록을 next 로',
        say: `참고로 체중 기록이 ${ago}일째 없어서 추세가 최신이 아닙니다.`,
        sayEn: `By the way, you haven't logged your weight in ${ago} days, so the trend isn't up to date.`,
        sayJa: `ちなみに体重の記録が${ago}日間ないので、推移が最新ではありません。`,
        sayZh: `顺便说一下，你已经${ago}天没有记录体重了，所以趋势不是最新的。` });
    }
    const win = ws.filter((w) => i.now - w.t <= 21 * DAY);
    const span = win.length ? (win[win.length - 1].t - win[0].t) / DAY : 0;
    if (win.length >= 3 && span >= 7) {
      const wk = slope(win) * 7;
      const days = Math.round(span);
      const pct = Math.abs(wk) / latest.kg * 100;
      const long = span >= 13;
      // 추세 판정을 코드가 붙인다 — 숫자만 주면 모델이 "느리다 · 잘 가고 있다" 를 지어낸다
      let verdict = '아직 판정하기엔 기록 기간이 짧음';
      // 기준은 앱 체크인 · 리포트와 같은 엔진 함수(주 1%, 최대 감량 계획은 1.5%) — 12/21 7회차 B2
      const fastLim = fastLossLimit(i.project?.strategy ?? i.fallbackStrategy ?? null);
      if (long && phase === 'cut' && wk < -fastLim * latest.kg) {
        verdict = '너무 빠름';
        tooFast = true;
        signals.push({ key: 'fast_loss', priority: 90,
          text: `체중이 주 ${sgn(wk)}kg(체중의 ${r1(pct)}%)로 너무 빠르게 빠지는 중 — 근손실 위험, 먹는 양을 줄이지 말고 하루 목표 칼로리를 다 채워야 함`,
          action: '더 줄이려는 생각을 분명히 말린다. 하루 목표 칼로리를 다 채우는 것을 next 로',
          say: `그리고 지금 체중이 주 ${sgn(wk)}kg 으로 너무 빠르게 빠지고 있습니다. 먹는 양은 더 줄이면 안 됩니다.`,
          sayEn: `Also, your weight is dropping too fast at ${sgn(wk)}kg a week. Don't eat any less.`,
          sayJa: `それと、今の体重は週${sgn(wk)}kgと速く落ちすぎています。食べる量をこれ以上減らさないでください。`,
          sayZh: `另外，现在体重每周${sgn(wk)}kg，掉得太快了。请不要再减少食量。` });
      } else if (long && phase === 'cut' && wk > -0.1) {
        verdict = '정체';
        // 먹은 것 기록이 목표를 넘겼으면 짐작(음료 · 소스) 대신 그 사실을 원인으로 준다(12/25)
        // 목표 범위 안이어도(104~110%) 체중이 서 있으면 그 몇 % 가 까닭이다 — 날마다 적는 회원에게 '기록해 보면 원인이 보인다' 고 하지 않는다(1/3 실제 AI 점검)
        const whyP = eatWhy ?? (eat && eat.kcalPct > 103 ? `지난 ${eat.days}일 먹은 것 기록이 하루 목표의 평균 ${eat.kcalPct}%` : null);
        eatSaid = !!whyP;
        signals.push({ key: 'plateau', priority: 55, text: `감량 단계인데 최근 ${days}일 체중이 제자리(주 ${sgn(wk)}kg) — 정체${whyP ? `. ${whyP} — 목표보다 많음` : ''}`,
          action: whyP
            ? '원인으로 먹은 양이 하루 목표를 넘는다는 것 하나만 짚고(다른 원인은 꺼내지 않는다), 하루 목표 안으로 맞추는 행동 하나를 next 로. 목표보다 덜 먹으라고 하지 않는다'
            : '가장 흔한 원인 하나(기록에 안 잡히는 음료 · 소스 · 간식)를 짚고, "7일 동안 전부 기록" 또는 "걸음 수 늘리기" 중 하나만 next 로. '
              + '하루 목표 칼로리는 그대로 — 체크인 때 엔진이 다시 계산한다고 알린다',
          ...(whyP ? {
            say: `참고로 최근 ${days}일은 체중이 제자리입니다. 지난 ${eat!.days}일 먹은 것 기록이 하루 목표의 평균 ${eat!.kcalPct}%였습니다.`,
            sayEn: `By the way, your weight hasn't moved for the last ${days} days. Your food log averaged ${eat!.kcalPct}% of your daily target over ${eat!.days} days.`,
            sayJa: `ちなみに最近${days}日間、体重が横ばいです。${eat!.days}日分の食事記録は1日の目標の平均${eat!.kcalPct}%でした。`,
            sayZh: `顺便说一下，最近${days}天体重没有变化。${eat!.days}天的饮食记录平均是每日目标的${eat!.kcalPct}%。`,
          } : {
            say: `참고로 최근 ${days}일은 체중이 제자리입니다.${eat && dueIn === null ? '' : ` ${recalc}.`}`, sayEn: `By the way, your weight hasn't moved for the last ${days} days.${eat && dueIn === null ? '' : ` ${recalcEn}.`}`,
            sayJa: `ちなみに最近${days}日間、体重が横ばいです。${eat && dueIn === null ? '' : `${recalcJa}。`}`,
            sayZh: `顺便说一下，最近${days}天体重没有变化。${eat && dueIn === null ? '' : `${recalcZh}。`}`,
          }) });
      } else if (long && phase === 'cut') {
        verdict = '적정 속도로 빠지는 중';
      }
      if (long && phase === 'gain') {
        const lim = Math.max(0.35, (planWk ?? 0.25) * 1.5);
        if (wk > lim) {
          verdict = '계획보다 빠름';
          tooFast = true;
          signals.push({ key: 'fast_gain', priority: 50,
            text: `증량 단계인데 체중이 주 ${sgn(wk)}kg 로 ${planWk !== null ? `엔진 계획(주 ${sgn(planWk)}kg)보다` : '권장보다'} 빠르게 느는 중 — 이 속도는 늦춰야 함(늘어난 만큼 체지방 비중이 커진다)`,
            action: '속도를 늦춰야 한다고 분명히 말한다. 하루 목표 칼로리를 넘기지 않게, 간식 · 야식 중 하나를 줄이는 것을 next 로',
            say: `참고로 체중이 주 ${sgn(wk)}kg 으로 ${planWk !== null ? '엔진 계획보다' : '권장보다'} 빠르게 늘고 있습니다. 하루 목표 칼로리를 넘기고 있지 않은지 봐야 합니다.`,
            sayEn: `By the way, your weight is rising at ${sgn(wk)}kg a week, faster than ${planWk !== null ? 'your plan' : 'recommended'}. Check that you're not going over your daily calorie target.`,
            sayJa: `ちなみに体重が週${sgn(wk)}kgと${planWk !== null ? 'エンジンの計画' : '推奨'}より速く増えています。1日の目標カロリーを超えていないか確認しましょう。`,
            sayZh: `顺便说一下，体重每周${sgn(wk)}kg，比${planWk !== null ? '应用的计划' : '建议的速度'}涨得快。请确认有没有超过每日目标热量。` });
        } else {
          verdict = wk < 0.03 ? '거의 늘지 않는 중' : '적정 속도로 느는 중';
        }
      }
      if (phase === 'keep') verdict = Math.abs(wk) <= 0.25 ? '유지되는 중' : wk > 0 ? '늘고 있음' : '빠지고 있음';
      status.push({ g: 'weight', t: `최근 ${days}일 체중 추세: 주 ${sgn(wk)}kg — ${verdict}` });
    }
  }

  // ── 몸 구성(체지방 · 인바디 · 허리 · 체크인) ──
  if (i.body) for (const t of bodyLines(i.body, wsAll, i.now)) status.push({ g: 'body', t });

  // ── 프로젝트 ──
  let progress: SignalResult['progress'] = null;
  if (i.project) {
    const p = i.project;
    // 시작 후 지난 날 — 앱의 체크인 화면('N일째')과 같은 달력 날짜 기준(coach/checkin.ts)
    const days = chk?.days ?? 0;
    const m = monthsSince(p.startedAt, i.now);
    const left = Math.max(0, Math.round(p.months - m));
    status.push({ g: 'project', t: `프로젝트: ${days}일째 · 전체 ${p.months}개월 중 ${Math.min(p.months, Math.floor(m) + 1)}개월째 · 끝까지 약 ${left}개월` });
    const expNow = expectedAt(p, m);
    const expNext = expectedAt(p, m + 1);
    const expEnd = expectedAt(p, p.months);
    if (expNow !== null && expNext !== null && expEnd !== null) {
      status.push({ g: 'plan', t: `엔진 예상 체중: 지금 ${r1(expNow)}kg · 한 달 뒤 ${r1(expNext)}kg · 프로젝트 끝 ${r1(expEnd)}kg` });
      if (planWk !== null) status.push({ g: 'plan', t: `엔진 계획 속도(이번 달): 주 ${sgn(planWk)}kg` });
      if (latest) {
        const diff = latest.kg - expNow;
        const behind = (phase === 'cut' && diff > 2) || (phase === 'gain' && diff < -2);
        const far = Math.abs(diff) > 2;
        status.push({ g: 'plan', t: Math.abs(diff) < 0.05
          ? '엔진 예상 대비: 실제 체중이 예상과 같음'
          : `엔진 예상 대비: 실제 체중이 ${Math.abs(r1(diff))}kg ${diff > 0 ? '무거움' : '가벼움'} — ${
            behind ? '계획보다 뒤처짐' : far || tooFast ? (diff > 0 ? '계획보다 많이 늘어 있음' : '계획보다 많이 빠져 있음')
              : signals.some((x) => x.key === 'plateau') ? '아직 계획 범위 안이지만 최근은 정체' : '계획 범위 안'}` });
        progress = { pct: Math.min(1, m / Math.max(1, p.months)), onPlan: !behind && !far && !tooFast };
        if (behind) {
          // 원인 후보도 코드가 하나만 고른다 — 모델에게 맡기면 두세 개를 늘어놓는다
          // 먹은 것 기록이 어긋나 있으면 그것이 먼저다 — 체중은 먹은 양을 가장 크게 따른다(12/25)
          if (eatWhy) eatSaid = true;
          const cause = eatWhy ? `${eatWhy} — 목표보다 ${eat!.v.kcal === 'high' ? '많음' : '적음'}`
            : dates.length && avg3 < target - 0.5
              ? `지난 3주 운동이 목표(주 ${target}회)에 못 미침`
              : phase === 'gain' && eat?.v.kcal === 'ok' ? '먹은 것 기록은 목표 범위 안 — 끼니 사이 간식 하나로 조금 더 채우기' : '기록에 안 잡히는 음료 · 소스 · 간식';
          signals.push({ key: 'off_track', priority: 70,
            text: `체중이 엔진 예상보다 ${Math.abs(r1(diff))}kg ${diff > 0 ? '무거움 — 예상보다 덜 빠짐' : '가벼움 — 예상보다 덜 늘어남'}. 원인 후보: ${cause}`,
            action: '원인 후보 하나만 짚고(다른 원인은 꺼내지 않는다) 그것을 고치는 이번 주 행동 하나를 next 로. 체크인하면 계획이 다시 계산된다고 한 문장',
            say: `참고로 지금 체중은 엔진 예상보다 ${Math.abs(r1(diff))}kg ${diff > 0 ? '무겁습니다' : '가볍습니다'}. 체크인하면 계획이 다시 계산됩니다.`,
            sayEn: `By the way, you're ${Math.abs(r1(diff))}kg ${diff > 0 ? 'heavier' : 'lighter'} than the app projected. Checking in will recalculate your plan.`,
            sayJa: `ちなみに今の体重はエンジンの予想より${Math.abs(r1(diff))}kg${diff > 0 ? '重い' : '軽い'}です。チェックインすると計画が計算し直されます。`,
            sayZh: `顺便说一下，你现在的体重比应用的预计${diff > 0 ? '重' : '轻'}${Math.abs(r1(diff))}kg。打卡后会重新计算计划。` });
        }
        const d = latest.kg - p.startWeightKg;
        status.push({ g: 'project', t: `프로젝트 시작 체중 ${r1(p.startWeightKg)}kg → 지금 ${r1(latest.kg)}kg (${sgn(d)}kg)` });
        // 방향이 맞고 너무 빠르지 않을 때만 성과로 — "예상보다 빨리 찐 2kg" 을 칭찬하지 않게
        // 시작한 주의 변화(물 · 측정 차이)나 한 주에 체중의 2%를 넘는 변화도 성과로 세지 않는다 — 하루에 6kg 준 사람을 축하했다(12/31)
        const paced = days >= 7 && Math.abs(d) <= 1.5 + p.startWeightKg * 0.02 * (days / 7);
        const rightWay = paced && ((phase === 'cut' && d <= -1) || (phase === 'gain' && d >= 1));
        if (rightWay && !tooFast) {
          signals.push({ key: 'journey', priority: 15, text: `프로젝트 시작 뒤 체중 ${sgn(d)}kg (${r1(p.startWeightKg)}kg → ${r1(latest.kg)}kg)`,
            action: '지금까지 온 거리를 짧게 인정',
            say: `프로젝트 시작 뒤 ${Math.abs(r1(d))}kg ${d < 0 ? '줄였습니다' : '늘렸습니다'}.`,
            sayEn: `You've ${d < 0 ? 'lost' : 'gained'} ${Math.abs(r1(d))}kg since starting your project.`,
            sayJa: `プロジェクト開始から${Math.abs(r1(d))}kg${d < 0 ? '減らしました' : '増やしました'}。`,
            sayZh: `项目开始以来，你${d < 0 ? '减了' : '增了'}${Math.abs(r1(d))}kg。` });
        }
      }
    }
    // 체크인 — "N일 전" 만 주면 모델이 "N일 뒤" 로 읽는다. 다음 체크인까지 남은 날을 직접 적는다(앱 홈 카드와 같은 값)
    if (chk?.ended) {
      // 앱도 기간이 끝나면 체크인을 더 띄우지 않는다('프로젝트 기간이 끝났어요') — 코치도 체크인을 권하지 않는다
      status.push({ g: 'project', t: '4주 체크인: 프로젝트 기간이 끝나 이 프로젝트의 체크인은 더 없음' });
    } else if (chk) {
      const due = chk.dueIn <= 0;
      status.push({ g: 'project', t: due
        ? `4주 체크인: 지금 할 때가 됨(${chk.sinceLast === null ? '아직 한 번도 안 함' : `마지막 체크인 ${chk.sinceLast}일 전`})`
        : `4주 체크인: 다음 체크인까지 ${chk.dueIn}일 남음` });
      if (due) {
        signals.push({ key: 'checkin_due', priority: 40, text: '4주 체크인을 할 때가 됨',
          action: '홈의 프로젝트 카드에서 체크인하는 것을 next 로 — 체크인하면 예상 트랙과 칼로리가 다시 계산된다',
          say: '참고로 4주 체크인을 할 때가 됐습니다. 홈의 프로젝트 카드에서 할 수 있습니다.',
          sayEn: "By the way, it's time for your 4-week check-in. You can do it from the project card on Home.",
          sayJa: 'ちなみに4週間のチェックインの時期です。ホームのプロジェクトカードからできます。',
          sayZh: '顺便说一下，到了4周打卡的时间。可以在“今天”页的项目卡片上进行。' });
      }
    }
  }

  // ── 먹은 것 기록의 신호 ── 거의 다 적은 날이 3일 이상일 때만(diet.ts). 사실만 말하고, 한 끼 처방은 질문에 답할 때 한다
  if (eat && !eatSaid) {
    const base = { ko: `지난 ${eat.days}일 먹은 것 기록`, k: eat.kcalPct };
    if (eat.v.kcal === 'low') {
      const hard = eat.kcalPct < 70;
      signals.push({ key: 'under_kcal', priority: hard ? 62 : phase === 'gain' ? 52 : 44,
        text: `${base.ko}이 하루 목표의 평균 ${base.k}% — 목표보다 적음`,
        action: '더 줄이지 않는다고 분명히 말하고, 하루 목표에 가까워지는 가장 쉬운 한 가지(거르는 끼니 채우기 · 간식 하나)를 next 로',
        say: `참고로 ${base.ko}은 하루 목표의 평균 ${base.k}%입니다. 목표만큼은 채우셔야 합니다.`,
        sayEn: `By the way, your food log averaged ${base.k}% of your daily target over ${eat.days} days. Make sure you eat up to the target.`,
        sayJa: `ちなみに${eat.days}日分の食事記録は1日の目標の平均${base.k}%です。目標の分はしっかり食べましょう。`,
        sayZh: `顺便说一下，${eat.days}天的饮食记录平均是每日目标的${base.k}%。请至少吃够目标量。` });
    } else if (eat.v.kcal === 'high') {
      signals.push({ key: 'over_kcal', priority: phase === 'cut' ? 53 : 46,
        text: `${base.ko}이 하루 목표의 평균 ${base.k}% — 목표보다 많음`,
        action: '비난하지 않는다. 하루 목표 안으로 돌아오는 행동 하나(간식 · 야식 · 음료 중 하나 줄이기)를 next 로. 굶어서 만회하게 하지 않는다',
        say: `참고로 ${base.ko}은 하루 목표의 평균 ${base.k}%입니다.`,
        sayEn: `By the way, your food log averaged ${base.k}% of your daily target over ${eat.days} days.`,
        sayJa: `ちなみに${eat.days}日分の食事記録は1日の目標の平均${base.k}%です。`,
        sayZh: `顺便说一下，${eat.days}天的饮食记录平均是每日目标的${base.k}%。` });
    }
  }
  if (eat && eat.v.p === 'low') {
    signals.push({ key: 'low_protein', priority: 42,
      text: `지난 ${eat.days}일 단백질이 하루 목표의 평균 ${eat.pPct}% — 모자람`,
      action: '하루 목표 숫자는 그대로 두고, 가장 모자라기 쉬운 끼니 하나에 단백질 음식 하나를 더하는 것을 next 로',
      say: `참고로 지난 ${eat.days}일 기록에서 단백질이 하루 목표의 평균 ${eat.pPct}%였습니다.`,
      sayEn: `By the way, protein averaged ${eat.pPct}% of your daily target over ${eat.days} logged days.`,
      sayJa: `ちなみに${eat.days}日分の記録で、たんぱく質は1日の目標の平均${eat.pPct}%でした。`,
      sayZh: `顺便说一下，${eat.days}天的记录中，蛋白质平均是每日目标的${eat.pPct}%。` });
  } else if (eat && eat.v.p === 'ok' && eat.v.kcal === 'ok' && eat.days >= 4) {
    signals.push({ key: 'diet_ok', priority: 22, text: `지난 ${eat.days}일 먹은 것 기록이 칼로리 목표 범위 안이고 단백질도 목표를 채우는 중`, action: '먹는 것을 꾸준히 맞춘 것을 짧게 인정',
      say: `지난 ${eat.days}일 칼로리와 단백질을 목표대로 맞추셨습니다.`,
      sayEn: `You've kept calories and protein on target over ${eat.days} logged days.`,
      sayJa: `${eat.days}日間、カロリーとたんぱく質を目標どおりに整えています。`,
      sayZh: `${eat.days}天来，热量和蛋白质都保持在目标范围内。` });
  }

  signals.sort((a, b) => b.priority - a.priority);
  return { phase, status, signals, todayDone, progress };
}

// ── 종목별 추이 · 근력 · 기구 (12/14) ──

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** '8-12' → [8, 12], '10' → [10, 10]. 초 · 분 단위(플랭크 등)는 null */
export function repRange(r: string | undefined): [number, number] | null {
  const m = (r ?? '').match(/^(\d{1,2})(?:-(\d{1,2}))?$/);
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = Number(m[2] ?? m[1]);
  return lo > 0 && hi >= lo ? [lo, hi] : null;
}

/** 초로 재는 종목(플랭크 · 파머스 워크) — 기록의 r 이 횟수가 아니라 초다 */
const timedId = (id: string): boolean => (EX_META[id]?.[2] ?? '').includes('초');

/** 한 번의 세트 기록 — 세트별(detail)이 없으면 최고 세트 하나(옛 기록) */
function setsOf(ex: SigLog['exercises'][number]): { w: number; r: number }[] {
  const raw = ex.sets?.length ? ex.sets : ex.best ? [ex.best] : [];
  return raw.filter((x) => Number.isFinite(x.w) && Number.isFinite(x.r) && x.r > 0 && x.w >= 0).slice(0, 10);
}

/** "50kg 12·11·10" — 무게가 섞이면 무게별로 묶는다. 맨몸은 "12·11·10회" */
function fmtSession(sets: { w: number; r: number }[], unit = '회'): string {
  const groups: { w: number; reps: number[] }[] = [];
  for (const x of sets) {
    const g = groups[groups.length - 1];
    if (g && g.w === x.w) g.reps.push(x.r);
    else groups.push({ w: x.w, reps: [x.r] });
  }
  return groups.map((g) => (g.w > 0 ? `${g.w}kg ${g.reps.join('·')}${unit === '회' ? '' : unit}` : `${g.reps.join('·')}${unit}`)).join(' / ');
}

/**
 * 최근 운동한 종목(최대 6개)마다 최근 3번 기록 + 판정 한 줄.
 * 판정은 "그 세션의 가장 무거운 무게로 한 세트들" 기준 — 목표 반복 상한을 모든 세트에서 채우면 올릴 때.
 */
export function liftTrends(logs: SigLog[], nameOf: (id: string) => string | undefined, todayN: number, planSets?: (id: string) => number | null): { name: string; t: string }[] {
  const recent = [...logs].filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.date) && todayN - dayNum(l.date) <= 56)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const order: string[] = [];
  const hist = new Map<string, { date: string; sets: { w: number; r: number }[]; best: boolean }[]>();
  for (const l of recent) {
    for (const ex of l.exercises) {
      const sets = setsOf(ex);
      if (!sets.length || !nameOf(ex.id)) continue;
      if (!hist.has(ex.id)) {
        hist.set(ex.id, []);
        order.push(ex.id);
      }
      const h = hist.get(ex.id)!;
      if (h.length < 3) h.push({ date: l.date, sets, best: !ex.sets?.length });
    }
  }
  const out: { name: string; t: string }[] = [];
  for (const id of order.slice(0, 6)) {
    const h = [...hist.get(id)!].reverse(); // 오래된 것부터
    const name = nameOf(id)!;
    const meta = EX_META[id];
    const range = repRange(meta?.[2]);
    const setsN = planSets?.(id) ?? meta?.[1];
    const goal = range ? `목표 ${range[0] === range[1] ? range[0] : `${range[0]}~${range[1]}`}회${setsN ? ` × ${setsN}세트` : ''}` : '';
    const unit = timedId(id) ? '초' : '회';
    // 세트별 기록이 없는 날(옛 기록)은 최고 세트 하나만 안다 — "모든 세트" 판정을 하지 않는다
    const line = h.map((x) => `${md(x.date)} ${x.best ? `최고 세트 ${x.sets[0].w > 0 ? `${x.sets[0].w}kg × ` : ''}${x.sets[0].r}${unit}` : fmtSession(x.sets, unit)}`).join(' → ');
    const last = h[h.length - 1];
    const top = Math.max(...last.sets.map((x) => x.w));
    const atTop = last.sets.filter((x) => x.w === top).map((x) => x.r);
    let verdict = '';
    // 앱이 다음 운동 칸에 미리 넣어 두는 무게(utils/aim.ts)와 같은 규칙
    const up = last.best ? null : suggestNext(last.sets, meta?.[2], { step: meta?.[4], minSets: setsN });
    if (h.length === 1) verdict = '기록 1번 — 추이는 아직 모름';
    else {
      const prev = h[h.length - 2];
      const pTop = Math.max(...prev.sets.map((x) => x.w));
      const sum = (a: number[]) => a.reduce((n, x) => n + x, 0);
      const pAt = prev.sets.filter((x) => x.w === pTop).map((x) => x.r);
      const bw = top === 0;
      if (range && last.best && atTop[0] >= range[1]) {
        verdict = '최고 세트가 목표 상한에 닿음 — 다른 세트도 닿으면 무게를 올릴 때';
      } else if (range && atTop.length && atTop.every((r) => r >= range[1])) {
        verdict = bw ? '모든 세트에서 목표 상한을 채움 — 더 어려운 변형이나 느린 속도로 강도를 올릴 때' : `모든 세트에서 목표 상한을 채움 — 다음 운동에서 무게를 한 단계 올릴 때${up ? ` · 다음 무게 ${up.to}kg` : ''}`;
      } else if (top > pTop) {
        verdict = range && Math.min(...atTop) < range[0]
          ? '지난번보다 무게를 올림 — 목표 하한보다 적은 세트가 있어 이 무게에서 반복부터 채울 것'
          : '지난번보다 무게를 올림 — 새 무게에서 목표 상한까지 반복을 쌓는 중(잘 가고 있음)';
      } else if (top < pTop) {
        verdict = '지난번보다 무게가 내려감';
      } else if (sum(atTop) > sum(pAt)) {
        verdict = '같은 무게에서 반복이 늘고 있음 — 목표 상한까지 반복을 채우는 중';
      } else if (sum(atTop) < sum(pAt) && (h.length < 3 || sum(pAt) <= sum(h[0].sets.filter((x) => x.w === top).map((x) => x.r)))) {
        verdict = '같은 무게에서 반복이 줄고 있음';
      } else if (h.length === 3 && Math.max(...h[0].sets.map((x) => x.w)) === top
        && sum(atTop) <= sum(h[0].sets.filter((x) => x.w === top).map((x) => x.r))) {
        verdict = `같은 무게 · 같은 반복으로 3번 연속(${md(h[0].date)}~${md(last.date)}) — 정체`;
      } else {
        verdict = '지난번과 비슷함';
      }
    }
    out.push({ name, t: `${name}${goal ? `(${goal})` : ''}: ${line} — ${verdict}` });
  }
  return out;
}

/** 근력 유지 여부 — 무게를 쓰는 종목 중 자주 한 것 3개, 최근 14일 최고 vs 22~42일 전 최고(추정 1RM) */
export function strengthLine(logs: SigLog[], nameOf: (id: string) => string | undefined, todayN: number): string | null {
  const e1 = (b: { w: number; r: number }) => b.w * (1 + Math.min(b.r, 15) / 30);
  const count = new Map<string, number>();
  const nowBest = new Map<string, number>();
  const oldBest = new Map<string, number>();
  for (const l of logs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) continue;
    const ago = todayN - dayNum(l.date);
    for (const ex of l.exercises) {
      const best = Math.max(0, ...setsOf(ex).filter((x) => x.w > 0).map(e1));
      if (!best || !nameOf(ex.id) || timedId(ex.id)) continue;
      count.set(ex.id, (count.get(ex.id) ?? 0) + 1);
      if (ago <= 13) nowBest.set(ex.id, Math.max(nowBest.get(ex.id) ?? 0, best));
      else if (ago >= 22 && ago <= 42) oldBest.set(ex.id, Math.max(oldBest.get(ex.id) ?? 0, best));
    }
  }
  const ids = [...count.keys()].filter((id) => nowBest.has(id) && oldBest.has(id))
    .sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0)).slice(0, 3);
  if (!ids.length) return null;
  const parts = ids.map((id) => {
    const ratio = nowBest.get(id)! / oldBest.get(id)!;
    return { name: nameOf(id)!, v: ratio >= 1.02 ? '3~6주 전보다 오름' : ratio >= 0.97 ? '3~6주 전과 비슷함' : '3~6주 전보다 내려감' };
  });
  const down = parts.filter((x) => x.v.endsWith('내려감')).length;
  const verdict = down === 0 ? '근력은 유지되고 있음' : down === parts.length ? '근력이 내려가는 중' : '일부 종목만 내려감';
  return `주요 종목 근력(최근 2주 최고 기록 기준, 한 달 흐름 — 최근 몇 번의 추이는 종목 추이 줄): ${parts.map((x) => `${x.name} ${x.v}`).join(' · ')} — ${verdict}`;
}

const KIT_KO: Record<string, string> = {
  bb: '바벨', db: '덤벨', mc: '머신', cb: '케이블', sm: '스미스', plate: '원판', band: '밴드', bar: '턱걸이바', bench: '벤치(또는 의자)',
  'cb.lat': '랫풀다운', 'cb.row': '시티드 로우', 'cb.free': '높이 조절 케이블',
  'mc.legpress': '레그프레스', 'mc.legext': '레그익스텐션', 'mc.legcurl': '레그컬', 'mc.chest': '체스트프레스', 'mc.fly': '펙덱', 'mc.etc': '그 밖의 머신',
};
const GYM_KIT = ['bb', 'db', 'mc', 'cb', 'sm'];
const HOME_KIT = ['db', 'band', 'bar', 'bench'];
export const FOCUS_KO: Record<string, string> = { chest: '가슴', back: '등', shoulders: '어깨', arms: '팔', abs: '복근 · 배', legs: '하체' };

/** 앱 equipment.ts kitSummary 와 같은 판단 — 프로필에 기구를 고른 사람만(예전 사용자는 장소로 충분) */
export function kitLine(k: SignalInput['kit']): string | null {
  if (!k || !Array.isArray(k.equip)) return null;
  if (k.env === 'gym') {
    // 케이블 · 머신이 몇 가지만 있으면 낱개 이름이 들어 있다 · 바벨은 있는데 스쿼트랙이 없으면 'norack'(2027-01-02)
    const some = (x: string) => k.equip!.filter((e) => e.startsWith(`${x}.`) && e in KIT_KO).map((e) => KIT_KO[e]);
    const missing = GYM_KIT.filter((x) => !k.equip!.includes(x) && !some(x).length).map((x) => KIT_KO[x]);
    if (k.equip.includes('bb') && k.equip.includes('norack')) missing.push('스쿼트랙');
    const part = ['cb', 'mc'].filter((x) => !k.equip!.includes(x) && some(x).length).map((x) => `${KIT_KO[x]}은 ${some(x).join(' · ')}만 있음`);
    return missing.length || part.length
      ? `가진 기구: 헬스장 — ${[...(missing.length ? [`${missing.join(' · ')} 없음`] : []), ...part].join(', ')}. 없는 기구가 드는 종목은 권하지 않음`
      : null;
  }
  const has = HOME_KIT.filter((x) => k.equip!.includes(x));
  return has.length
    ? `가진 기구: 집 — 맨몸 + ${has.map((x) => KIT_KO[x]).join(' · ')}. 이 밖의 기구(바벨 · 머신 · 케이블 등)가 드는 종목은 권하지 않음`
    : '가진 기구: 집 — 맨몸만. 기구가 드는 종목은 권하지 않음';
}

/** 이번 달 → 다음 달 예상 변화를 주 단위로 */
function expectedWeeklyGain(p: SigProject, now: number): number | null {
  const m = monthsSince(p.startedAt, now);
  const a = expectedAt(p, Math.floor(m));
  const b = expectedAt(p, Math.floor(m) + 1);
  return a !== null && b !== null ? (b - a) / 4.35 : null;
}

// ── 이번 답에 무엇을 보여 줄지 ──

/** 모델 글이 이미 그 문제를 말했는지 보는 낱말 — 말했으면 끝 문장을 또 붙이지 않는다(answer.finishCoach) */
export const SAID_ALREADY: Partial<Record<SignalKey, RegExp>> = {
  fast_loss: /(체중|살|몸무게).{0,16}(빠르|빨리)|(빠르게|빨리)\s?(빠|내려|줄)|너무\s?빠/,
  fast_gain: /(체중|살|몸무게).{0,16}(빠르|빨리)|(빠르게|빨리)\s?(늘|찌|오르)/,
  off_track: /예상보다|계획보다/,
  plateau: /제자리|정체/,
  missed: /일 전|일째|쉬었|운동 기록이 없/,
  no_weight: /체중 기록/,
  checkin_due: /체크인/,
  under_kcal: /목표(의|보다).{0,14}(적|모자|못\s?미|덜)|(적게|덜)\s?(드|먹)/,
  over_kcal: /목표(를|의|보다).{0,14}(넘|많|초과)|(많이|더)\s?(드시고|먹고)/,
  low_protein: /단백질.{0,24}(모자|부족|못\s?미|적|%)/,
};

const PROBLEMS: SignalKey[] = ['fast_loss', 'off_track', 'missed', 'plateau', 'fast_gain', 'checkin_due', 'no_weight', 'under_kcal', 'over_kcal', 'low_protein'];
const WINS: SignalKey[] = ['pr', 'streak', 'journey', 'diet_ok'];
/** 체중 쪽 문제 — 이것이 답의 중심이면 운동 현황은 주지 않는다(원인을 두세 개 늘어놓게 된다) */
const WEIGHT_FOCUS: SignalKey[] = ['fast_loss', 'off_track', 'plateau', 'fast_gain', 'checkin_due', 'no_weight'];

/** 먹은 양 쪽 문제 */
const DIET_FOCUS: SignalKey[] = ['under_kcal', 'over_kcal', 'low_protein'];

/**
 * 질문 종류별로 모델에 주는 현황 묶음. 보여 준 것은 답에 끌려 나온다 —
 * 식단 질문에 체중 추세를 주면 "지금 주 +0.2kg 이니…" 가 붙고, 운동 질문에 지난 3주를 주면 묻지 않은 출석 이야기를 한다.
 * 체중 · 출석 문제는 focus 로만 전한다.
 */
const STATUS_FOR: Record<string, StatusGroup[]> = {
  progress: ['phase', 'week', 'habit', 'weight', 'plan', 'project', 'body', 'strength', 'diet_week'],
  // 오늘 먹은 것(남은 양)은 '뭐 먹지' 에 바로 쓰인다. 지난 7일 평균은 먹는 양을 물을 때만(EAT_Q) — 주면 묻지 않은 평가를 한다
  // 이번 주 운동 · 마지막 운동(1/3) — 끼니를 오늘 한 운동에 맞춘다
  diet: ['phase', 'diet_today', 'week', 'weight'],
  // 종목별 추이(trend)가 예전 '종목별 최근 기록'(lifts)을 대신한다 — 같은 숫자를 두 번 주지 않게
  // 먹은 양 · 체중의 판정(1/3) — <record> 에 날마다의 숫자가 있으니 견주는 것은 코드가 한 것을 준다(안 주니 모델이 '모자라다'고 거꾸로 읽었다)
  workout: ['phase', 'week', 'trend', 'kit', 'weight', 'diet_week'],
  // 의욕 질문에 지난 3주 출석을 주면 "처음 3주가 중요" 같은 말을 지어낸다 — 해낸 일은 <win> 으로만
  motivation: ['phase', 'week', 'kit'],
  general: [],
  app: [],
};

/** 몸 구성을 묻는 말 — 어느 질문 종류든 체성분 · 근력 줄을 준다(12/14: 인바디 질문에 자료가 한 줄도 없었다) */
export const BODY_Q = /인바디|근육량|골격근|체지방|허리\s?둘레|허리가|근손실|근육(이|도)?\s?(빠|줄|없어|녹)|\binbody\b|muscle mass|body ?fat|los(e|ing) muscle|waist|インボディ|筋肉量|骨格筋|体脂肪|ウエスト|筋肉が(落ち|減)/i;

/** 요즘 얼마나 먹는지 · 잘 먹고 있는지를 묻는 말 — 이때만 지난 7일 먹은 것 기록을 준다(12/25) */
export const EAT_Q = /식단.{0,8}(어때|어땠|평가|봐|괜찮|점검|기록)|(잘|제대로|많이|적게|충분히|얼마나|너무)\s?(먹(고|었|나|는|은)|챙기|드시)|단백질.{0,10}(부족|모자|충분|챙기|잘|채우)|이번\s?주.{0,8}(먹|식단)|평균|how.{0,20}(eating|diet)|enough protein|eat(ing)? (too|enough)|食事.{0,6}(どう|評価|記録)|(食べ(すぎ|過ぎ)|足りて)|饮食.{0,6}(怎么样|评价|记录)|吃(得|的)?.{0,3}(太|够|怎么样)/i;
/** 오늘 · 어제 이야기 — "오늘 많이 먹었는데 어떡하지" 에 지난 7일 평균을 들이밀지 않는다(오늘 줄로 답한다) */
const TODAY_Q = /오늘|어제|방금|아까|today|yesterday|just ate|今日|昨日|さっき|今天|昨天|刚才/i;
/** 오늘 먹은 것을 묻는 말 — 질문 종류가 '운동'으로 갈려도 오늘 합계를 준다(12/31: 두 주 전 대화의 3,312kcal 를 오늘 것이라고 했다) */
const ATE_TODAY_Q = /(?:오늘|아까|방금|지금까지)[^.?!]{0,14}(?:먹|칼로리|kcal|단백질|탄수|식단)|총\s?몇\s?(?:kcal|칼로리)|(?:ate|eaten|eat|calories|protein)[^.?!]{0,20}today|today[^.?!]{0,24}(?:ate|eaten|eat|calories|protein)|今日[^。？]{0,14}食べ|今天[^。？]{0,10}吃/i;
/** 최고 기록 · 1RM · 이번 달 횟수를 묻는 말 */
export const BEST_Q = /최고\s?(?:기록|무게|중량)|개인\s?기록|신기록|1\s?rm|원알엠|\bpr\b|3\s?대|몇\s?(?:kg|키로|킬로)\s?(?:까지|들|쳤|했)|이번\s?달.{0,10}(?:몇\s?번|운동)|personal (?:best|record)|\bmax\b|自己ベスト|最高記録|个人最佳|最好成绩/i;
/** 오늘 어땠는지 묻는 말 — 인사와 섞이면 '일반' 질문으로 갈려 아무 자료도 안 갔고, 세 끼와 운동을 적은 날 "기록이 없다" 고 답했다(12/31) */
const MY_DAY_Q = /오늘\s?(?:하루|운동|저|나|내가|제가|기록)?[^.?!]{0,8}(?:어땠|잘\s?(?:했|한\s?거)|잘한|평가|점수)|how (?:did|am|have) i (?:do|doing|done)|how was (?:my )?(?:day|today|workout)|(?:今日|きょう)[^。？]{0,8}(?:どうだった|頑張|よかった)|今天[^。？]{0,8}(?:怎么样|表现|做得)/i;
/** 몸무게 이야기 — '하루 만에 6kg 빠졌어요' 가 식단 질문으로 갈려 방금 적은 체중이 안 갔고, "아직 그대로" 라고 답했다(12/31) */
const WEIGHT_Q = /체중|몸무게|(?:kg|키로|킬로)[^.?!]{0,8}(?:빠|뺐|쪘|찌|늘|줄)|(?:lost|gained|dropped)\s+\S{1,6}\s?(?:kg|kilo|lb|pound)|my weight|体重|(?:公斤|キロ)[^。？]{0,6}(?:减|瘦|胖|減|増|太|痩)/i;
const asksWeek = (q: string) => EAT_Q.test(q) && !TODAY_Q.test(q);
const SODIUM_Q = /나트륨|짜게|짠\s?(거|걸|음식|맛)|싱겁|소금|붓(기|는|고)|부었|부어|sodium|salt|bloat|塩分|ナトリウム|むく|钠|盐|咸|浮肿/i;

/** 무게 · 기록을 묻는 말 — 이때만 종목을 짚지 않아도 최근 종목 추이를 준다(12/15 평가: "어깨 운동 추천" 에 벤치 정체를 끌어왔다) */
const LIFT_Q = /무게|kg|킬로|중량|올려|올리|증량|기록|정체|안\s?늘|그대로|세트|반복|횟수|몇\s?(개|회|번)|진도|늘리|루틴|프로그램|분할|바꿔야|weight|heav(?:y|ier)|reps?\b|sets?\b|plateau|routine|\blogs?\b|\brecords?\b|\blift(?:s|ed|ing)?\b|(?:my|today'?s) workout|記録|记录|重量|回数|停滞|ルーティン/i;
/** 자세 · 그립 질문 — 무게를 같이 묻지 않으면 추이를 주지 않는다(자세 팁에 무게 처방을 얹었다) */
const FORM_Q = /자세|폼|그립|자극|호흡|각도|form|grip|フォーム/i;
/** 종목 이름(서버 종목표) — 질문에 기록 없는 종목이 나오면 다른 종목 추이를 대신 주지 않는다 */
const ALL_NAMES = Object.values(EX_META).map((m) => m[0].replace(/\s+/g, '').toLowerCase());

/** 질문에 나온 종목의 추이 줄(최대 2개) — 없으면 무게 · 기록을 물을 때만 최근 종목 3개 */
function pickTrends(lines: StatusLine[], asked: string): StatusLine[] {
  // 유산소 말은 빼고 종목을 찾는다 — '인클라인 걷기' 에 인클라인 벤치 추이를, '유산소 기록' 에 벤치 정체를 주지 않는다
  const run = CARDIO_Q.test(asked);
  const question = run ? asked.replace(new RegExp(CARDIO_Q.source, 'gi'), ' ') : asked;
  const q = question.replace(/\s+/g, '').toLowerCase();
  const words = question.toLowerCase().split(/[\s,.?!~·]+/).map((w) => w.replace(/(은|는|이|가|을|를|도|만|에서|으로|로|랑|하고|할때|할\s?때)$/, '')).filter((w) => w.length >= 2);
  const named = (n: string) => !!n && (q.includes(n) || words.some((w) => n.includes(w)));
  if (FORM_Q.test(question) && !LIFT_Q.test(question)) return [];
  const hit = lines.filter((l) => named((l.ex ?? '').replace(/\s+/g, '').toLowerCase()));
  if (hit.length) return hit.slice(0, 2);
  // "데드 무게 올리고 싶어요" 인데 데드리프트 기록이 없으면 — 스쿼트 · 벤치 추이를 대신 주지 않는다(모델이 그쪽으로 샌다)
  if (ALL_NAMES.some(named)) return [];
  return LIFT_Q.test(question) && !run ? lines.slice(0, 3) : [];
}

export function statusFor(
  intent: string, r: SignalResult | null, focus: Focus['focus'] = null, question = '',
  /** 무릎 · 발목 · 고관절 · 허리가 아프다고 했다 — 유산소를 올리라고 하지 않는다 */
  sore = false,
  /** 같이 든 다른 주제(intent.alsoIntents) — 그 현황도 준다 */
  also: readonly string[] = [],
): string[] {
  if (!r) return [];
  let g = [...new Set<StatusGroup>([...(STATUS_FOR[intent] ?? []), ...also.flatMap((x) => STATUS_FOR[x] ?? [])])];
  if (focus?.mode === 'main') {
    g = WEIGHT_FOCUS.includes(focus.key)
      ? [...new Set<StatusGroup>([...g.filter((x) => x !== 'week' && x !== 'habit'), 'weight', 'plan'])]
      : g;
  }
  if (intent === 'diet' && (asksWeek(question) || (focus?.mode === 'main' && DIET_FOCUS.includes(focus.key)))) g = [...new Set<StatusGroup>([...g, 'diet_week'])];
  if (intent !== 'app' && SODIUM_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'sodium'])];
  if (intent !== 'app' && ATE_TODAY_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'diet_today'])];
  if (intent !== 'app' && MY_DAY_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'week', 'diet_today', 'cardio_day'])];
  if (intent !== 'app' && WEIGHT_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'weight'])];
  if (intent !== 'app' && BEST_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'best'])];
  if (BODY_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'body', 'strength'])];
  // '힙쓰러스트 얼마나 늘었어?' 는 진행 질문으로 갈린다 — 종목 이름이 있으면 그 추이를 준다(12/31)
  if (intent === 'progress' && pickTrends(r.status.filter((s) => s.g === 'trend'), question).length) g = [...new Set<StatusGroup>([...g, 'trend'])];
  if ((intent === 'workout' || intent === 'progress') && CARDIO_Q.test(question)) g = [...new Set<StatusGroup>([...g, 'cardio'])];
  const trends = g.includes('trend') ? new Set(pickTrends(r.status.filter((s) => s.g === 'trend'), question)) : null;
  const cardio = g.includes('cardio') ? pickCardio(r.status.filter((s) => s.g === 'cardio'), question) : null;
  return [
    ...r.status.filter((s) => g.includes(s.g) && (s.g !== 'trend' || trends!.has(s)) && (s.g !== 'cardio' || cardio!.lines.includes(s))).map((s) => (sore && s.sore) || s.t),
    ...(cardio?.missing ? ['물어본 유산소의 기록은 없음 : 위의 유산소는 다른 기구의 기록이다'] : []),
  ];
}

/**
 * 이번 답에서 코치가 꺼낼 신호를 코드가 고른다 — "어떤 신호를 언제 말할지" 를 모델 판단에 맡기지 않는다.
 *  focus = 짚을 문제 하나. mode 'main' 은 답의 중심(모델이 쓴다), 'mention' 은 서버가 답 끝에 한 문장(say)을 붙인다.
 *  win   = 인정해 줄 성과 하나. where 'text' 는 모델이 답에 녹이고(진행 · 의욕 질문), 'cheer' 는 서버가 응원 줄로 붙인다(운동 질문).
 * 답의 중심이 되는 것은 진행 질문, 그리고 회원이 그 문제를 직접 말했을 때("정체예요", "너무 빨리 빠져요")뿐이다.
 * 빠른 감량은 안전 문제라 식단 · 운동 · 의욕 어디에나 끝 문장으로 붙는다. 그 밖에는 질문 종류와 닿는 것만.
 * 같은 신호 · 성과를 답마다 되풀이하지 않게, 최근에 말한 것(said)은 진행 질문이 아니면 건너뛴다.
 */
const FOCUS_MAIN: Record<string, SignalKey[]> = {
  progress: ['fast_loss', 'off_track', 'missed', 'plateau', 'fast_gain', 'checkin_due', 'under_kcal', 'over_kcal', 'low_protein'],
  motivation: ['missed'],
};
// 식단 · 운동 질문에서는 질문에 답하는 것이 먼저다 — 문제는 끝 문장으로만(답의 중심으로 두면 "야식 먹어도 돼요?" 에 속도 이야기만 한다)
const FOCUS_MENTION: Record<string, SignalKey[]> = {
  progress: ['no_weight'],
  diet: ['fast_loss', 'fast_gain', 'off_track', 'plateau', 'under_kcal', 'over_kcal', 'low_protein'],
  workout: ['fast_loss', 'missed'],
  motivation: ['fast_loss'],
};
/** 회원이 직접 꺼낸 문제 → 그 신호가 있으면 답의 중심 */
const ASKED: [RegExp, SignalKey[]][] = [
  [/빨리\s?빠|너무\s?빠지|급하게\s?빠|쭉쭉\s?빠/, ['fast_loss']],
  [/빨리\s?찌|너무\s?찌|배만\s?나|살만\s?찌|너무\s?늘/, ['fast_gain']],
  [/정체|제자리|그대로|안\s?빠|안\s?줄|안\s?바뀌|안\s?변|변화가?\s?없|효과가?\s?없|안\s?늘/, ['plateau', 'off_track', 'fast_gain', 'fast_loss']],
  [/체크인/, ['checkin_due']],
];
/** 먹는 양을 직접 물었을 때(EAT_Q) — 단백질을 콕 집었으면 단백질부터 */
const asksEating = (q: string): SignalKey[] | null =>
  !asksWeek(q) ? null : /단백질|protein|たんぱく|タンパク|蛋白/i.test(q) ? ['low_protein', 'under_kcal', 'over_kcal'] : ['under_kcal', 'over_kcal', 'low_protein'];
const WIN_WHERE: Record<string, 'text' | 'cheer'> = { progress: 'text', motivation: 'text', workout: 'cheer' };
/** 같은 신호를 다시 꺼내기까지(시간) — 진행 질문은 예외 */
export const FOCUS_COOLDOWN_H: Partial<Record<SignalKey, number>> = { fast_loss: 20 };
const COOLDOWN_DEFAULT_H = 72;

export interface Focus {
  focus: (Signal & { mode: 'main' | 'mention' }) | null;
  win: (Signal & { where: 'text' | 'cheer' }) | null;
}

export function pickFocus(
  intent: string, r: SignalResult | null, said: Partial<Record<SignalKey, string>> = {}, now = Date.now(), question = '',
): Focus {
  if (!r || intent === 'app' || intent === 'general') return { focus: null, win: null };
  const cooled = (k: SignalKey) => {
    if (intent === 'progress') return false;
    const t = said[k] ? Date.parse(said[k]!) : NaN;
    return Number.isFinite(t) && now - t < (FOCUS_COOLDOWN_H[k] ?? COOLDOWN_DEFAULT_H) * 3_600_000;
  };
  const problems = r.signals.filter((x) => PROBLEMS.includes(x.key));
  const q = question.replace(/\s+/g, ' ');
  let focus: Focus['focus'] = null;
  // "벤치가 안 늘어요" 는 체중 정체가 아니다 — 종목을 짚었으면 그 종목의 추이로 답한다(1/3 실제 AI 점검: 벤치를 물었는데 체중 정체와 음료 이야기를 했다)
  const lift = askedExercises(question, Object.keys(EX_META)).length > 0 && !/체중|몸무게|살/.test(q);
  for (const [re, keys] of ASKED) {
    if (!re.test(q) || lift) continue;
    const hit = keys.map((k) => problems.find((x) => x.key === k)).find(Boolean);
    if (hit) {
      // 의욕 질문이면 사실부터 들이밀지 않는다 — 공감과 작은 행동이 먼저고, 그 문제는 서버가 끝 문장으로 붙인다
      focus = { ...hit, mode: intent === 'motivation' ? 'mention' : 'main' };
      break;
    }
  }
  // 먹는 양을 직접 물었으면 그 답이 중심이다(12/25) — 단, 너무 빠른 감량은 안전 문제라 위에서 끝 문장으로 남긴다
  const eatKeys = !focus && intent === 'diet' ? asksEating(q) : null;
  if (eatKeys) {
    const hit = eatKeys.map((k) => problems.find((x) => x.key === k)).find(Boolean);
    if (hit) focus = { ...hit, mode: 'main' };
  }
  if (!focus) {
    let main = lift ? [] : FOCUS_MAIN[intent] ?? [];
    let mention = FOCUS_MENTION[intent] ?? [];
    // 몸 구성을 물으면 그 답이 중심이다 — 정체 · 체크인 같은 다른 문제는 끝 문장으로만.
    // 너무 빠른 감량은 근육이 줄어드는 가장 흔한 원인이라 중심에 둘 수 있다
    if (BODY_Q.test(q)) {
      mention = [...new Set([...mention, ...main.filter((k) => k !== 'fast_loss')])];
      main = main.filter((k) => k === 'fast_loss');
    }
    const s = problems.find((x) => (main.includes(x.key) || mention.includes(x.key)) && !cooled(x.key)) ?? null;
    focus = s ? { ...s, mode: main.includes(s.key) ? 'main' : 'mention' } : null;
  }
  const where = WIN_WHERE[intent];
  // 먹은 것 성과는 진행 질문에서만 — 운동 답 끝의 응원 줄에 식단 이야기를 붙이지 않는다
  const w = where ? r.signals.find((x) => WINS.includes(x.key) && (x.key !== 'diet_ok' || intent === 'progress') && !cooled(x.key)) ?? null : null;
  return { focus, win: w && where ? { ...w, where } : null };
}

/** 검증기 · 로그용 — 현황과 신호 전체를 글로 */
export function signalsText(r: SignalResult): string {
  return [
    ...r.status.map((s) => `- ${s.t}`),
    ...r.signals.map((s) => `* ${s.text} / ${s.say}`),
  ].join('\n');
}
