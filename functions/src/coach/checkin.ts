/**
 * 다음 4주 체크인 날 — 앱 홈 카드(src/components/body/progress.ts 의 checkinSchedule)와 같은 계산(12/21 5차).
 *
 * 예전 서버: '마지막 체크인(어느 프로젝트 것이든 · 판정을 못 받은 것도) 뒤 24시간 × 28번'.
 * 앱: '프로젝트 시작일부터 28일 칸 · 마지막으로 판정받은 체크인에서 21일 이상 지난 첫 칸 · 달력 날짜 · 기간이 끝나면 더 없음'.
 * 그래서 체크인을 며칠 늦게 한 회원은 홈이 "체크인할 때예요"인데 코치는 "2일 남음"이라고 말했다.
 * 회원이 화면에서 보는 값은 앱 쪽이라 서버를 앱에 맞춘다. 식을 바꾸면 양쪽을 같이 고친다 —
 * 같은 표로 두 계산을 맞춰 보는 시험: src/components/body/__tests__/checkinParity.test.ts(npm test),
 * 빌드된 서버 코드 확인: node scripts/coach-eval/checkin-check.cjs.
 *
 * 날짜 경계: 앱은 기기의 달력 날짜로 센다. 서버는 회원의 시간대를 모르므로 한국 시간으로 센다
 * (코치의 다른 날짜 계산 signals.kstDate 와 같다). 한국 밖에서 쓰는 회원은 현지 자정과 한국 자정 사이에 하루 어긋날 수 있다.
 *
 * 순수 함수 — import 없음.
 */

/** 체크인 칸 — 시작일부터 28일마다 */
export const CHECKIN_EVERY_DAYS = 28;
/** 마지막 체크인과 다음 체크인 사이 최소 간격 — 늦게 한 체크인 바로 뒤에 또 뜨지 않게 */
export const CHECKIN_MIN_GAP_DAYS = 21;
/** 엔진 트랙의 한 달 */
const MONTH_DAYS = 30.44;
const DAY = 86_400_000;
const KST = 9 * 3_600_000;

/** 한국 달력 날짜 번호 */
export const kstDayNo = (ms: number): number => Math.floor((ms + KST) / DAY);

export interface CheckinDue {
  /** 시작 후 지난 날(한국 달력 기준) */
  days: number;
  /** 다음 체크인까지 남은 날 — 0 이하면 지금 할 때(ended 면 의미 없음) */
  dueIn: number;
  /** 프로젝트 기간의 마지막 체크인까지 끝났다 — 더 체크인을 권하지 않는다 */
  ended: boolean;
  /** 마지막 체크인이 며칠 전인가(달력 기준) — 체크인이 없으면 null */
  sinceLast: number | null;
}

/**
 * startedAt = 프로젝트 시작(ISO), lastCheckinAt · lastMonthIndex = 이 프로젝트에서 서버 판정(reportId)을 받은 마지막 체크인의
 * 시각 · 개월(없으면 null · 0), months = 프로젝트 전체 개월, now = 지금(epoch ms).
 * 시작일을 읽을 수 없으면 null(줄을 만들지 않는다).
 */
export function checkinDue(
  startedAt: string, lastCheckinAt: string | null, lastMonthIndex: number, months: number, now: number,
): CheckinDue | null {
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(now)) return null;
  const start = kstDayNo(startMs);
  const days = Math.max(0, kstDayNo(now) - start);
  const lastMs = lastCheckinAt ? Date.parse(lastCheckinAt) : NaN;
  const has = Number.isFinite(lastMs);
  const lastDay = has ? Math.max(0, kstDayNo(lastMs) - start) : 0;
  // 마지막 체크인에서 21일 이상 지난 첫 28일 칸(체크인이 없으면 첫 칸 = 28일째)
  const minDay = has ? lastDay + CHECKIN_MIN_GAP_DAYS : CHECKIN_EVERY_DAYS;
  const dueDay = Math.max(1, Math.ceil(minDay / CHECKIN_EVERY_DAYS)) * CHECKIN_EVERY_DAYS;
  // 끝: 마지막 달 체크인을 했거나, 기간 + 4주가 지났다.
  // 개월을 모르면 끝난 것으로 보지 않는다 — 앱도 개월이 없는 프로젝트는 끝으로 보지 않는다. 서버는 없는 값을 0 으로 읽으므로(context.ts) 0 이하도 같은 뜻으로 본다
  const span = Number.isFinite(months) && months > 0 ? months * MONTH_DAYS : NaN;
  const lastDone = has && lastMonthIndex >= months && lastDay >= span - CHECKIN_EVERY_DAYS;
  const ended = lastDone || days > span + CHECKIN_EVERY_DAYS;
  return { days, dueIn: dueDay - days, ended, sinceLast: has ? Math.max(0, days - lastDay) : null };
}
