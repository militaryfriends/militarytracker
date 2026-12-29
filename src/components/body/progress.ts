/**
 * 진행 중인 프로젝트의 "지금" — 홈 카드와 체크인 화면이 같은 계산을 쓴다.
 *
 * 아바타의 "지금 몸"은 체크인과 주간 체중 기록으로만 바뀐다(운동 횟수로는 절대 바뀌지 않는다, 명세 6장).
 * 체중만 있으면 직전 체성분에서 나눠 계산(updateComp)하고, 칸은 히스테리시스로 경계에서 깜빡이지 않게.
 * 체크인은 시작일부터 4주(28일) 칸마다 — 다음 칸은 '몇 번 했나'가 아니라 '마지막 체크인 날'로 정한다(checkinSchedule).
 */
import { cellWithHysteresis, toCell, type BodyComp } from '../../utils/bodyComp';
import { lastKnownWeight } from '../../utils/body';
import { lossPace, type LossPace } from '../../utils/projection';
import { bodyPct, compVia, cutDone, goalReached, planPct, REACH_BF_PCT, REACH_NFFMI, turnKg, wasAway } from '../../utils/reach';
import type { BodyProject, BodyReportBody, Checkin, WeightRecord } from '../../types';

// ─── 목표 몸 도착 (12/23 실사용 검수) ───────────────────────────────────────
// 판정(goalReached)과 도착 폭은 utils/reach.ts 로 옮겼다 — 서버 체크인 판정 · AI 식단도 같은 함수를 쓴다(12/24)
export { goalReached, REACH_BF_PCT, REACH_NFFMI };

type CompPoint = Pick<BodyComp, 'bfPct' | 'nffmi' | 'fmKg' | 'ffmKg'>;
type ReachProject = Pick<BodyProject, 'baseline' | 'goal' | 'input' | 'end'> & Partial<Pick<BodyProject, 'track' | 'trackOffset' | 'strategy' | 'months'>>;

/**
 * 화면에 보이는 '목표 몸까지 %' — 엔진 값(reach.ts bodyPct)을 반올림, 목표 몸에 닿았으면 100. month: 시작부터 지난 개월(goalReached)
 * byBody: 마지막 체크인이 인바디였다 — 체중이 아니라 체지방 · 근육으로 센다
 */
export function shownPct(p: ReachProject, comp: CompPoint, measured = false, month?: number, byBody = measured): number {
  if (goalReached(p, comp, measured, month, byBody)) return 100;
  return Math.min(99, Math.max(0, Math.round(bodyPct(p, comp, byBody, month ?? 0))));
}

/** 계획에 남은 '고정'(뺀 체중을 지키는) 구간이 있나 — month: 지금 몇 개월째(1부터) */
export function keepAhead(p: Pick<BodyProject, 'phases'>, month: number): boolean {
  return (p.phases ?? []).some((ph) => ph.phase === 'keep' && ph.to >= month);
}

/**
 * 지금 '고정' 구간인가 — month: 지금 몇 개월째(1부터). 체크인에서 다시 계산하면 새 계획은 그 다음 달부터라(trackOffset),
 * 다시 계산한 날 홈이 옛 계획의 구간을 읽어 감량을 잇는데도 '지키는 기간'이라고 했다(12/29).
 */
export function inKeep(p: Pick<BodyProject, 'phases' | 'trackOffset'>, month: number): boolean {
  const m = p.trackOffset > 0 ? Math.max(month, p.trackOffset + 1) : month;
  return (p.phases ?? []).some((ph) => ph.phase === 'keep' && ph.from <= m && m <= ph.to);
}

/**
 * 기간이 끝난 프로젝트 뒤에 몸을 새로 계산했나(12/29) — 구독이 끝난 사람은 새 프로젝트를 시작하지 않아 끝난 것이 계속 '진행 중'으로 남는다.
 * 그때는 오늘 탭 · 내 몸 탭이 끝난 프로젝트 대신 새로 고른 목표 몸을 보인다.
 */
export const movedOn = (p: Pick<BodyProject, 'analysisId' | 'startedAt'>, ended: boolean, a: { id: string; createdAt: string } | null | undefined): boolean =>
  ended && !!a && a.id !== p.analysisId && a.createdAt > p.startedAt;

export const CHECKIN_EVERY_DAYS = 28;
/** 마지막 체크인과 다음 체크인 사이 최소 간격 — 늦게 한 체크인 바로 뒤에 또 뜨지 않게(12/21 검수 S1-1) */
export const CHECKIN_MIN_GAP_DAYS = 21;
/** 엔진 트랙의 한 달 = 30.44일(서버 · 그래프와 같은 값) */
const MONTH_DAYS = 30.44;
/**
 * 서버(bodyCheckinReport)가 받는 monthIndex 상한 — 규칙(firestore.rules)도 같은 값으로 막는다.
 * 재계산으로 전체 기간이 이보다 길어진 프로젝트는 이 개월을 넘겨도 서버가 이 개월 지점의 예상값과 견준다(통10) —
 * 그 판정은 틀릴 수 있어 화면에 내지 않는다(checkinOverCap).
 */
export const MAX_MONTH_INDEX = 36;
const DAY = 86_400_000;

/** 로컬 달력 날짜 번호 — 시작 '시각'에서 24시간 단위로 세면 D-day 가 하루 어긋난다(12/21 검수 S3-2) */
function dayNo(ms: number): number {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}

/** 시작 후 지난 날 → 실제 지난 개월(가장 가까운 정수, 1부터, 상한 없음) */
const monthOf = (days: number): number => Math.max(1, Math.round(days / MONTH_DAYS));

/**
 * 시작 후 실제로 지난 개월(상한 없음) — at(epoch ms) 시각 기준, 달력 날짜로 센다. 읽을 수 없으면 null.
 * 체크인에 저장되는 monthIndex 는 MAX_MONTH_INDEX 에서 멈추므로, 그 뒤의 '몇 개월째'는 이것으로 본다.
 */
export function elapsedMonths(startedAt: string, at: number): number | null {
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start) || !Number.isFinite(at)) return null;
  return monthOf(Math.max(0, dayNo(at) - dayNo(start)));
}

/**
 * 이 시각(ISO)의 체크인은 예상 진행과 견줄 수 없다(12/21 5차 · 통10) — 실제 지난 개월이 서버 상한(36)을 넘는다.
 *
 * 재계산(두 번 연속 느림)을 받으면 전체 기간이 36개월을 넘을 수 있다(최대 그때 개월 + 24). 그런데 앱 · 서버 · 규칙 모두
 * 체크인의 개월을 36에서 멈춰, 37개월째부터는 '36개월 지점의 예상값'(지금보다 앞 시점의 예상)과 견준 판정이 나왔다.
 * 맞게 판정하려면 서버(functions/src/index.ts 의 상한 두 곳)와 규칙(firestore.rules)을 같이 올려야 한다 — 그 전까지
 * 이 구간의 체크인은 판정 문구 · 예상 진행률 · 리포트를 화면에 내지 않고 기록만 보인다(app/project/checkin.tsx).
 * 시각을 읽을 수 없으면 false(예전처럼 보인다).
 */
export function checkinOverCap(startedAt: string, checkinAt: string): boolean {
  const m = elapsedMonths(startedAt, Date.parse(checkinAt));
  return m !== null && m > MAX_MONTH_INDEX;
}

export interface CheckinSchedule {
  /** 시작 후 지난 날(달력 기준) */
  days: number;
  /** 다음 체크인까지 남은 날 — 0 이하면 지금 할 때(ended 면 의미 없음) */
  dueIn: number;
  /** 다음 체크인의 monthIndex */
  nextMonthIndex: number;
  /** 지금 체크인하면 서버 상한(36개월)을 넘긴 시점이다 — 예상 진행과 견주지 않는다(통10, checkinOverCap 과 같은 기준) */
  overCap: boolean;
  /** 프로젝트 기간의 마지막 체크인까지 끝났다 — 더 체크인을 띄우지 않는다 */
  ended: boolean;
}

/**
 * 다음 체크인 날 · 개월 (12/21 검수 S1-1 · S1-2 · S1-6).
 *  · 예전엔 '체크인 개수 × 28일'로 세서, 한 번 건너뛰면 끝나자마자 또 뜨고(개수가 모자라서),
 *    목록이 12건에서 잘리면 13번째부터 매일 떴다. 이제 마지막 체크인 날에서 21일 이상 지난 첫 28일 칸.
 *  · monthIndex 는 '직전 + 1'이 아니라 실제 지난 개월(경과일 / 30.44)에 가장 가까운 정수.
 *    28일마다 +1 하면 n번째 체크인(실제 0.92n개월)을 n개월 예상과 비교해, 계획대로 가는 사람도 '느려요' → 재계산을 받았다.
 *    같은 정수가 두 번 나올 수 있는데(1년에 28일 칸이 13번) 그래도 실제와 반 달 안이라 판정이 맞다.
 */
export function checkinSchedule(
  startedAt: string, lastCheckinAt: string | null, lastMonthIndex: number, months: number, now = Date.now(),
): CheckinSchedule {
  const start = dayNo(Date.parse(startedAt));
  const days = Math.max(0, dayNo(now) - start);
  const lastDay = lastCheckinAt ? Math.max(0, dayNo(Date.parse(lastCheckinAt)) - start) : 0;
  const minDay = lastCheckinAt ? lastDay + CHECKIN_MIN_GAP_DAYS : CHECKIN_EVERY_DAYS;
  const dueDay = Math.max(1, Math.ceil(minDay / CHECKIN_EVERY_DAYS)) * CHECKIN_EVERY_DAYS;
  const month = monthOf(days);
  const nextMonthIndex = Math.min(MAX_MONTH_INDEX, month);
  // 끝: 마지막 달 체크인을 했거나, 기간 + 4주가 지났다(그 뒤로는 '다음 몸'으로 — 체크인을 끝없이 띄우지 않는다)
  // (옛 체크인은 개월이 1칸 앞서 있을 수 있어 날짜도 같이 본다)
  const lastDone = lastMonthIndex >= months && lastDay >= months * MONTH_DAYS - CHECKIN_EVERY_DAYS;
  const ended = lastDone || days > months * MONTH_DAYS + CHECKIN_EVERY_DAYS;
  return { days, dueIn: dueDay - days, nextMonthIndex, overCap: month > MAX_MONTH_INDEX, ended };
}

/**
 * 마지막 판정 체크인 — 이 프로젝트를 시작한 뒤의 것만. 같은 카드로 다시 시작하면 문서 id 가 같아
 * 지난번 체크인이 섞이고, 시작하자마자 지난번 몸과 진행률이 나왔다(12/29). 서버(judgeCheckin)는 이미 시작 뒤의 것만 본다.
 */
export const lastJudged = (p: Pick<BodyProject, 'startedAt'>, checkins: readonly Checkin[]): Checkin | null =>
  checkins.find((c) => !!c.reportId && c.createdAt >= p.startedAt) ?? null;

/**
 * 다음 체크인까지 남은 날 — 체크인을 받을 수 없으면 null(프로젝트 없음 · 멈춤 · 구독 끝 · 기간 끝). 알림 예약에 쓴다.
 * 홈 카드(projectNow)와 같은 기준: 서버 판정을 받은 마지막 체크인에서 센다.
 */
export function checkinDueIn(
  p: BodyProject | null | undefined, checkins: readonly Checkin[], pro: boolean, now = Date.now(),
): number | null {
  if (!p || p.status !== 'active' || !pro) return null;
  const latest = lastJudged(p, checkins);
  const sch = checkinSchedule(p.startedAt, latest?.createdAt ?? null, latest?.monthIndex ?? 0, p.months, now);
  return sch.ended ? null : sch.dueIn;
}

export interface ProjectNow {
  /** 시작 후 지난 날 */
  days: number;
  /** n주차 (1부터) */
  week: number;
  /** 지금 몇 개월째(1부터) */
  month: number;
  /** 다음 체크인까지 남은 날 — 0 이하면 지금 할 때 */
  dueIn: number;
  /** 다음 체크인의 monthIndex (시작 후 몇 개월째) */
  nextMonthIndex: number;
  /** 지금 체크인하면 36개월을 넘긴 시점이다 — 예상 진행과 견주지 않고 기록만 남긴다(통10) */
  overCap: boolean;
  /** 프로젝트 기간의 체크인이 끝났다 — 체크인 안내 대신 '기간 끝' */
  ended: boolean;
  /** 직전 체성분 (마지막 체크인, 없으면 시작) */
  prevComp: BodyComp;
  prevCell: string;
  /** 지금 칸 — 마지막 체크인 뒤 주간 체중이 있으면 그걸로 */
  nowComp: BodyComp;
  nowCell: string;
  latest: Checkin | null;
  /** 마지막 체크인(또는 시작) 뒤에 잰 체중 — 없으면 null */
  loggedKg: number | null;
  /** 체크인을 한 번 넘게 건너뛰고 쉬었다(8주) — '예상보다 뒤' 대신 다시 이어 가자고 말한다 */
  away: boolean;
  /** 지금 체중(추세)이 며칠 전 값인가 — 예상도 그날 것과 견준다(expectedPctNow) */
  lagDays: number;
  /** 감량 끝을 거쳐 왔으면 그때 체중(turnKg) — 체크인 미리 보기 판정에도 쓴다 */
  viaKg: number | null;
  /** 지금 몸이 목표 몸에 닿았다(goalReached) — 화면은 100% · '목표 몸 도착'으로 보인다 */
  reached: boolean;
  /** 감량 → 고정 → 린매스업 계획에서 감량 목표에 닿았다(린매스업 전까지) — 도착은 아니고, 이제 고정할 몸을 지킨다 */
  cutDone: boolean;
  /** 화면에 보이는 '목표 몸까지 %'(shownPct) */
  pct: number;
  /**
   * 다음 몸으로 넘어갈 때다 — 기간이 끝났거나, 마지막 달이거나, 목표 몸에 닿았고 남은 고정 구간이 없다.
   * (감량 카드는 도착 뒤 고정 3개월이 계획의 일부라, 그 구간이 남아 있으면 아직 아니다)
   */
  nextReady: boolean;
}

/**
 * 추세 체중(2주 가운데 값, trendWeight)은 며칠 늦다 — 빨리 빠지는 사람은 그 며칠이 예상과 10%p 넘게 벌어져
 * 계획대로 재는데도 '예상보다 뒤'가 떴다(12/29). 추세에 쓴 기록들의 가운데 날짜만큼 예상도 늦춘다.
 * 2주 넘게 안 쟀으면 늦추지 않는다 — 안 잰 동안 날짜는 가고 있다.
 */
function trendLag(after: readonly WeightRecord[], now: number): number {
  const ago = after.map((w) => (now - Date.parse(w.createdAt ?? `${w.date}T23:59:59`)) / DAY)
    .filter((d) => d >= 0 && d <= 14).sort((a, b) => a - b);
  return ago.length ? ago[Math.floor((ago.length - 1) / 2)] : 0;
}

/**
 * 오늘 날짜의 '예상 %' — 홈 · 내 몸의 눈금과 '예상보다 n%p 앞 · 뒤'. 서버 체크인 판정과 같은 식(시작부터 지난 날 ÷ 30.44, 소수 그대로)이라
 * 같은 날 리포트와 홈이 같은 예상을 말한다. 예전엔 달로 끊어서 27일째 예상이 0% 였다(12/29).
 */
export const expectedPctNow = (p: BodyProject, n: Pick<ProjectNow, 'days' | 'latest' | 'lagDays'>): number =>
  Math.round(planPct(p, Math.max(0, n.days - n.lagDays) / MONTH_DAYS, !!n.latest?.inbody));

/** 그때까지의 기록만으로 센 '목표 몸까지 %'. 시작하기 전이면 0 */
export function pctAsOf(p: BodyProject, checkins: readonly Checkin[], weights: readonly WeightRecord[], when: number): number {
  if (Date.parse(p.startedAt) >= when) return 0;
  const at = (x: { createdAt?: string; date?: string }) => Date.parse(x.createdAt ?? `${x.date}T23:59:59`);
  return projectNow(p, checkins.filter((c) => at(c) < when), weights.filter((w) => at(w) < when), when).pct;
}
/** 지난주 이맘때보다 오른 만큼(%). 시작한 지 일주일이 안 됐거나 그대로 · 내려갔으면 0 */
export const weekGain = (p: BodyProject, checkins: readonly Checkin[], weights: readonly WeightRecord[], now = Date.now()): number => Math.max(0, weekMove(p, checkins, weights, now));
/** 지난주 이맘때와의 차이(%). 내려갔으면 음수, 일주일이 안 됐으면 0 */
export function weekMove(p: BodyProject, checkins: readonly Checkin[], weights: readonly WeightRecord[], now = Date.now()): number {
  const from = now - 7 * 86_400_000;
  return Date.parse(p.startedAt) >= from ? 0 : projectNow(p, checkins, weights, now).pct - pctAsOf(p, checkins, weights, from);
}

export function projectNow(p: BodyProject, checkins: readonly Checkin[], weights: readonly WeightRecord[], now = Date.now()): ProjectNow {
  const sex = p.input.sex;
  // 서버 판정(reportId)을 받은 체크인만 센다 — 리포트 요청이 실패해 남은 체크인이 다음 체크인을 밀지 않게(12/21 검수 S2-1)
  const latest = lastJudged(p, checkins);
  const sch = checkinSchedule(p.startedAt, latest?.createdAt ?? null, latest?.monthIndex ?? 0, p.months, now);
  const days = sch.days;
  const prevComp = latest?.comp ?? p.baseline;
  const prevCell = latest?.cell ?? toCell(sex, p.baseline.bfPct, p.baseline.nffmi);

  // 마지막 체크인(또는 시작) 뒤의 체중 기록만 반영
  const since = latest?.createdAt ?? p.startedAt;
  const after = weights.filter((w) => (w.createdAt ?? `${w.date}T23:59:59`) > since);
  const tw = lastKnownWeight(after as WeightRecord[], now);
  const via = tw ? turnKg(p, Date.parse(since), prevComp.fmKg + prevComp.ffmKg, tw, now, after.map((w) => ({ t: Date.parse(w.createdAt ?? `${w.date}T23:59:59`), kg: w.kg }))) : null;
  const nowComp = tw ? compVia(prevComp, p.input.heightCm, tw, via) : prevComp;
  const nowCell = tw ? cellWithHysteresis(sex, nowComp.bfPct, nowComp.nffmi, prevCell) : prevCell;
  // 지금 몸이 인바디로 잰 체크인 그대로면(그 뒤 체중 기록 없음) 잰 값으로 도착을 본다
  const measured = !!latest?.inbody && !tw;
  const past = Math.floor(days / MONTH_DAYS);
  const byBody = !!latest?.inbody;
  const reached = goalReached(p, nowComp, measured, past, byBody);
  // 지금 몇 개월째(1부터) — 마지막 달이면 '다음 몸'을 시작할 수 있다(NextBody 가 쓰던 기준 그대로)
  const month = Math.floor(days / MONTH_DAYS) + 1;
  const nextReady = sch.ended || month >= p.months || (reached && !keepAhead(p, month));

  return {
    days,
    week: Math.floor(days / 7) + 1,
    month,
    dueIn: sch.dueIn,
    nextMonthIndex: sch.nextMonthIndex,
    overCap: sch.overCap,
    ended: sch.ended,
    prevComp,
    prevCell,
    nowComp,
    nowCell,
    latest,
    loggedKg: tw,
    reached,
    cutDone: cutDone(p, nowComp, measured, past, byBody),
    pct: shownPct(p, nowComp, measured, past, byBody),
    away: !sch.ended && wasAway(latest?.createdAt ?? p.startedAt, now),
    lagDays: tw ? trendLag(after, now) : 0,
    viaKg: via,
    nextReady,
  };
}

// ─── 너무 빠른 감량 (12/21 대표 결정) ───────────────────────────────────────
/**
 * 이 체크인(또는 지금 넣으려는 체중)이 너무 빠른 감량인가 — 직전 판정 체크인(없으면 프로젝트 시작)과 견준다.
 * 서버(bodyCheckinReport judgeCheckin)와 같은 엔진 함수(lossPace)·같은 직전 값이라 서버를 배포하기 전에도 앱 화면은 같은 판정을 낸다.
 * judged: 서버 판정(reportId)을 받은 체크인(순서 상관없음). at 보다 앞선 것 중 가장 늦은 것이 '직전'.
 */
export function paceAt(p: BodyProject, judged: readonly Checkin[], kg: number, at: string): LossPace | null {
  const prev = judged
    .filter((c) => !!c.reportId && c.createdAt < at && c.createdAt >= p.startedAt)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
  return lossPace(prev?.weightKg ?? p.input.weightKg, prev?.createdAt ?? p.startedAt, kg, at, p.strategy ?? null);
}

/** 판정받은 체크인 c 가 너무 빠른 감량이었나 — 서버 값이 있으면 그것, 없으면 앱이 같은 식으로 */
export const checkinTooFast = (p: BodyProject, judged: readonly Checkin[], c: Checkin, server?: boolean): boolean =>
  server ?? paceAt(p, judged, c.weightKg, c.createdAt)?.tooFast === true;

/**
 * 너무 빠를 때 보이는 안내 — 서버 TOO_FAST_REPORT(functions/src/bodyProject.ts)와 같은 글.
 * 서버가 이 판정을 모르는 예전 버전이면(리포트가 칭찬일 수 있다) 서버 글 대신 이것을 보인다.
 */
export const TOO_FAST_GUIDE: BodyReportBody = {
  headline: '속도가 너무 빨라요. 조금 늦춰요',
  wins: ['체크인을 거르지 않고 기록을 남겼어요. 덕분에 속도를 확인할 수 있었어요.'],
  adjust: [
    '하루 목표 칼로리를 다 채워 주세요. 목표보다 덜 먹고 있었다면 먹는 양을 조금 늘려요.',
    '체중을 평소와 같은 조건(아침 공복)에서 쟀는지, 입력한 숫자가 맞는지 한 번 확인해 주세요.',
  ],
  nextFocus: '다음 4주는 속도를 조금 늦추고, 근력 운동과 단백질로 근육을 지키는 데 집중해요.',
  planChange: 'none',
};

/**
 * 그 달의 '예상' 체중(7차 새5) — 그 달에 쓰이던 예상선에서 읽는다.
 * 재계산하면 서버가 옛 트랙을 trackHistory 에 남긴다({offset: 그 트랙이 시작한 달, track}). 예전엔 재계산 전 달을 모두
 * 새 트랙 첫 값으로 그려 0 → 1개월에 뚝 떨어지고 그 뒤가 평평한 계단이 됐다.
 * 0개월은 시작 체중. 옛 프로젝트(기록 없음)는 예전처럼 새 트랙 값으로 둔다.
 */
export function expectedKgAt(
  p: Pick<BodyProject, 'input' | 'track' | 'trackOffset' | 'trackHistory'>, m: number,
): number {
  if (m === 0) return p.input.weightKg;
  const pick = (track: readonly { weightKg: number }[], offset: number) =>
    track[Math.max(0, Math.min(track.length - 1, m - offset))]?.weightKg;
  if (m < p.trackOffset) {
    // 그 달에 쓰이던 트랙 = 시작 달이 m 이하인 것 중 가장 늦은 것
    const old = [...(p.trackHistory ?? [])]
      .filter((h) => Array.isArray(h?.track) && h.track.length && Number.isFinite(h.offset) && h.offset <= m)
      .sort((a, b) => a.offset - b.offset)
      .pop();
    const v = old ? pick(old.track, old.offset) : undefined;
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return pick(p.track, p.trackOffset) ?? p.input.weightKg;
}
