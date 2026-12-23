/**
 * 진행 중인 프로젝트의 "지금" — 홈 카드와 체크인 화면이 같은 계산을 쓴다.
 *
 * 아바타의 "지금 몸"은 체크인과 주간 체중 기록으로만 바뀐다(운동 횟수로는 절대 바뀌지 않는다, 명세 6장).
 * 체중만 있으면 직전 체성분에서 나눠 계산(updateComp)하고, 칸은 히스테리시스로 경계에서 깜빡이지 않게.
 * 체크인은 시작일부터 4주(28일) 칸마다 — 다음 칸은 '몇 번 했나'가 아니라 '마지막 체크인 날'로 정한다(checkinSchedule).
 */
import { cellWithHysteresis, toCell, updateComp, type BodyComp } from '../../utils/bodyComp';
import { lastKnownWeight } from '../../utils/body';
import { lossPace, progressPct, type LossPace } from '../../utils/projection';
import type { BodyProject, BodyReportBody, Checkin, WeightRecord } from '../../types';

// ─── 목표 몸 도착 (12/23 실사용 검수) ───────────────────────────────────────
/**
 * 엔진이 카드의 도착 달을 정할 때 '닿았다'고 보는 폭과 같은 값(projection.ts buildCards · simulateStrategyTo):
 * 감량은 목표 체지방 + 0.3%p 안, 증량은 목표 nFFMI − 0.05 이상. 엔진 파일은 그대로 두고 화면 판정에만 쓴다.
 *
 * 왜 필요한가 — progressPct 는 목표 점까지의 '거리'라, 계획한 체중에 정확히 와도 추정 체지방이 소수점만큼 달라
 * 99% 에서 멈추고(9개월 계획대로 → 끝까지 99%), 목표보다 더 가면 거리가 다시 늘어 % 가 내려갔다(목표 초과 → 83%).
 * 화면은 100% 를 한 번도 못 보여 줬다.
 */
export const REACH_BF_PCT = 0.3;
export const REACH_NFFMI = 0.05;

type CompPoint = Pick<BodyComp, 'bfPct' | 'nffmi' | 'fmKg' | 'ffmKg'>;
type ReachProject = Pick<BodyProject, 'baseline' | 'goal' | 'input' | 'end'>;
const round1 = (v: number) => Math.round(v * 10);

/**
 * 지금 몸이 목표 몸에 닿았나.
 *  · 몸으로: 빼야 하는 프로젝트는 체지방, 붙여야 하는 프로젝트는 근육(nFFMI), 둘 다면 둘 다 — 엔진의 도착 폭 안.
 *  · 체중으로: 계획한 끝 체중에 닿았다(0.1kg 단위). 체중만 넣는 체크인은 체지방 · 근육이 '체중에서 나눈 추정'(updateComp)인데,
 *    그 나누는 비율이 카드의 계획과 달라 근육 유지 감량 · 벌크업은 계획 체중에 정확히 와도 추정 몸이 목표 점에 못 간다
 *    (계획대로 → 엔진 진행률 80% · 40% 에서 끝남, 12/23 확인). 추정으로는 도착을 가릴 수 없어 잴 수 있는 값(체중)으로 본다.
 *  · measured: 이 몸이 인바디로 잰 값이면 체중으로 보지 않는다 — 잰 체지방 · 근육이 답이다.
 */
export function goalReached(p: ReachProject, comp: CompPoint, measured = false): boolean {
  const needFat = p.goal.bfPct < p.baseline.bfPct - REACH_BF_PCT;
  const needMuscle = p.goal.nffmi > p.baseline.nffmi + REACH_NFFMI;
  const byBody = (needFat || needMuscle)
    && (!needFat || comp.bfPct <= p.goal.bfPct + REACH_BF_PCT) && (!needMuscle || comp.nffmi >= p.goal.nffmi - REACH_NFFMI);
  if (byBody || measured) return byBody;
  const now = round1(comp.fmKg + comp.ffmKg);
  const start = round1(p.input.weightKg);
  const end = round1(p.end.weightKg);
  if (!(end > 0) || end === start) return false;
  return end < start ? now <= end : now >= end;
}

/** 화면에 보이는 '목표 몸까지 %' — 엔진 값(progressPct)을 반올림, 목표 몸에 닿았으면 100 */
export function shownPct(p: ReachProject, comp: CompPoint, measured = false): number {
  if (goalReached(p, comp, measured)) return 100;
  return Math.min(99, Math.max(0, Math.round(progressPct(p.input.sex, p.baseline, comp, p.goal))));
}

/** 계획에 남은 '고정'(뺀 체중을 지키는) 구간이 있나 — month: 지금 몇 개월째(1부터) */
export function keepAhead(p: Pick<BodyProject, 'phases'>, month: number): boolean {
  return (p.phases ?? []).some((ph) => ph.phase === 'keep' && ph.to >= month);
}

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

export interface ProjectNow {
  /** 시작 후 지난 날 */
  days: number;
  /** n주차 (1부터) */
  week: number;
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
  /** 지금 몸이 목표 몸에 닿았다(goalReached) — 화면은 100% · '목표 몸 도착'으로 보인다 */
  reached: boolean;
  /** 화면에 보이는 '목표 몸까지 %'(shownPct) */
  pct: number;
  /**
   * 다음 몸으로 넘어갈 때다 — 기간이 끝났거나, 마지막 달이거나, 목표 몸에 닿았고 남은 고정 구간이 없다.
   * (감량 카드는 도착 뒤 고정 3개월이 계획의 일부라, 그 구간이 남아 있으면 아직 아니다)
   */
  nextReady: boolean;
}

/**
 * 지금의 '예상'을 볼 달 — 달력으로 지난 달과 마지막 판정 체크인의 달 중 큰 쪽.
 * 체크인은 28일마다라 3번째 체크인(84일째)은 달력으로 2개월인데, 리포트는 3개월 예상과 견준다.
 * 홈 · 내 몸이 달력만 보면 같은 날 "예상 40%"라고 해 리포트의 "예상 64% · 실제 57%"와 어긋났다(12/24 처음 보는 유저 검수).
 */
export const expectedMonthNow = (n: Pick<ProjectNow, 'days' | 'latest'>): number =>
  Math.max(Math.floor(n.days / MONTH_DAYS), n.latest?.monthIndex ?? 0);

export function projectNow(p: BodyProject, checkins: readonly Checkin[], weights: readonly WeightRecord[], now = Date.now()): ProjectNow {
  const sex = p.input.sex;
  // 서버 판정(reportId)을 받은 체크인만 센다 — 리포트 요청이 실패해 남은 체크인이 다음 체크인을 밀지 않게(12/21 검수 S2-1)
  const latest = checkins.find((c) => !!c.reportId) ?? null;
  const sch = checkinSchedule(p.startedAt, latest?.createdAt ?? null, latest?.monthIndex ?? 0, p.months, now);
  const days = sch.days;
  const prevComp = latest?.comp ?? p.baseline;
  const prevCell = latest?.cell ?? toCell(sex, p.baseline.bfPct, p.baseline.nffmi);

  // 마지막 체크인(또는 시작) 뒤의 체중 기록만 반영
  const since = latest?.createdAt ?? p.startedAt;
  const after = weights.filter((w) => (w.createdAt ?? `${w.date}T23:59:59`) > since);
  const tw = lastKnownWeight(after as WeightRecord[]);
  const nowComp = tw ? updateComp(prevComp, p.input.heightCm, tw) : prevComp;
  const nowCell = tw ? cellWithHysteresis(sex, nowComp.bfPct, nowComp.nffmi, prevCell) : prevCell;
  // 지금 몸이 인바디로 잰 체크인 그대로면(그 뒤 체중 기록 없음) 잰 값으로 도착을 본다
  const measured = !!latest?.inbody && !tw;
  const reached = goalReached(p, nowComp, measured);
  // 지금 몇 개월째(1부터) — 마지막 달이면 '다음 몸'을 시작할 수 있다(NextBody 가 쓰던 기준 그대로)
  const month = Math.floor(days / MONTH_DAYS) + 1;
  const nextReady = sch.ended || month >= p.months || (reached && !keepAhead(p, month));

  return {
    days,
    week: Math.floor(days / 7) + 1,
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
    pct: shownPct(p, nowComp, measured),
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
