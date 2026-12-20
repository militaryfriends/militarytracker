/**
 * 진행 중인 프로젝트의 "지금" — 홈 카드와 체크인 화면이 같은 계산을 쓴다.
 *
 * 아바타의 "지금 몸"은 체크인과 주간 체중 기록으로만 바뀐다(운동 횟수로는 절대 바뀌지 않는다, 명세 6장).
 * 체중만 있으면 직전 체성분에서 나눠 계산(updateComp)하고, 칸은 히스테리시스로 경계에서 깜빡이지 않게.
 * 체크인은 시작일부터 4주(28일) 칸마다 — 다음 칸은 '몇 번 했나'가 아니라 '마지막 체크인 날'로 정한다(checkinSchedule).
 */
import { cellWithHysteresis, toCell, updateComp, type BodyComp } from '../../utils/bodyComp';
import { lastKnownWeight } from '../../utils/body';
import type { BodyProject, Checkin, WeightRecord } from '../../types';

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
}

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
  };
}
