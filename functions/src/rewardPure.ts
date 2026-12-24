/**
 * 프로젝트 완주 보상 — 순수 계산(아무것도 불러오지 않는다). 앱 테스트(src/utils/__tests__/projectReward.test.ts)가 이 파일을 직접 읽는다.
 *
 * 2026-12-23 대표: "프로젝트 완수하면 프로젝트 기간 단위 별로 보상주자 1개월 무료 구독권 등".
 * 숫자(며칠을 줄지 · 조건)는 Firestore serverConfig/reward 문서에서 읽는다 — 문서가 없거나 enabled 가 true 가 아니면 꺼져 있다.
 * 2026-12-24 클라이언트: 12개월을 끝까지 하면 3개월, 6개월을 끝까지 하면 1개월 무료(REWARD_TIERS). 그보다 짧으면 없음.
 * 문서에 daysPerMonth 나 flatDays 를 적으면 단계표 대신 그 방식으로 준다.
 */

export interface RewardTier { months: number; days: number }

/** 12개월 → 3개월 무료, 6개월 → 1개월 무료. 7~11개월은 6개월과 같다 */
export const REWARD_TIERS: readonly RewardTier[] = [{ months: 12, days: 90 }, { months: 6, days: 30 }];

export interface RewardConfig {
  /** true 여야 켜진다 */
  enabled: boolean;
  /** 기간 단계표 — 이 개월 수 이상이면 이 일수(긴 것부터 본다). daysPerMonth 를 적으면 쓰지 않는다 */
  tiers: readonly RewardTier[];
  /** 있으면 단계표 대신 프로젝트 1개월당 이 일수 — 5면 6개월 프로젝트에 30일 */
  daysPerMonth: number | null;
  /** 있으면 기간과 상관없이 이 일수(예: 무조건 30일) */
  flatDays: number | null;
  /** 한 프로젝트가 받을 수 있는 최대 일수(애플 갱신일 연장이 요청당 90일까지) */
  maxDays: number;
  /** 이보다 짧은 프로젝트는 보상 없음 */
  minMonths: number;
  /** 체크인을 프로젝트 개월 수의 이 비율만큼은 해야 한다 */
  minCheckinRatio: number;
  /** 있으면 이 시각 뒤에 시작한 프로젝트만 */
  since: string | null;
}

export const REWARD_DEFAULTS: RewardConfig = {
  enabled: false,
  tiers: REWARD_TIERS,
  daysPerMonth: null,
  flatDays: null,
  maxDays: 90,
  minMonths: 3,
  minCheckinRatio: 0.75,
  since: null,
};

/** 한 달 = 30.44일(bodyProject.monthsElapsed 와 같은 값) */
const MONTH_MS = 30.44 * 86_400_000;
/** 체크인은 4주에 한 번이다 — 3주 안에 또 한 것은 한 번으로 센다(몰아서 채우기 방지) */
const MIN_GAP_MS = 21 * 86_400_000;

const num = (v: unknown, lo: number, hi: number, d: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : d;
};

/** 문서의 tiers: { "12": 90, "6": 30 } — 하나라도 이상하면 기본 단계표 */
function tiersOf(raw: unknown): readonly RewardTier[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return REWARD_TIERS;
  const out = Object.entries(raw as Record<string, unknown>).map(([m, d]) => ({ months: num(m, 1, 36, NaN), days: Math.round(num(d, 1, 90, NaN)) }));
  if (!out.length || out.some((x) => !Number.isFinite(x.months) || !Number.isFinite(x.days))) return REWARD_TIERS;
  return out.sort((a, b) => b.months - a.months);
}

/** serverConfig/reward 문서 → 설정. 문서가 없거나 값이 이상하면 기본값(꺼짐) */
export function rewardConfig(raw: unknown): RewardConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = REWARD_DEFAULTS;
  const flat = r.flatDays == null ? null : num(r.flatDays, 1, 90, NaN);
  const perMonth = r.daysPerMonth == null ? null : num(r.daysPerMonth, 0.5, 30, NaN);
  const since = typeof r.since === 'string' && Number.isFinite(Date.parse(r.since)) ? r.since : null;
  return {
    enabled: r.enabled === true,
    tiers: tiersOf(r.tiers),
    daysPerMonth: perMonth != null && Number.isFinite(perMonth) ? perMonth : null,
    flatDays: flat != null && Number.isFinite(flat) ? Math.round(flat) : null,
    maxDays: Math.round(num(r.maxDays, 1, 90, d.maxDays)),
    minMonths: Math.round(num(r.minMonths, 1, 36, d.minMonths)),
    minCheckinRatio: num(r.minCheckinRatio, 0, 1, d.minCheckinRatio),
    since,
  };
}

/** 이 길이의 프로젝트를 끝내면 받는 일수(0 = 보상 없음) */
export function rewardDays(months: number, cfg: RewardConfig = REWARD_DEFAULTS): number {
  const m = Math.round(Number(months));
  if (!Number.isFinite(m) || m < cfg.minMonths) return 0;
  const days = cfg.flatDays
    ?? (cfg.daysPerMonth != null ? Math.round(m * cfg.daysPerMonth) : cfg.tiers.find((x) => m >= x.months)?.days ?? 0);
  return Math.max(0, Math.min(cfg.maxDays, days));
}

/** 필요한 체크인 횟수 */
export function rewardNeed(months: number, cfg: RewardConfig = REWARD_DEFAULTS): number {
  return Math.max(1, Math.floor(Math.round(Number(months) || 0) * cfg.minCheckinRatio));
}

/** 3주 넘게 떨어진 체크인만 센다. times = 서버가 리포트를 쓴 시각(ISO)들 */
export function spacedCount(times: readonly string[], startedAt: string): { n: number; lastAt: number | null } {
  const t0 = Date.parse(startedAt);
  const ts = times.map((t) => Date.parse(t)).filter((t) => Number.isFinite(t) && t >= t0).sort((a, b) => a - b);
  let n = 0;
  let last = -Infinity;
  for (const t of ts) {
    if (t - last >= MIN_GAP_MS) {
      n += 1;
      last = t;
    }
  }
  return { n, lastAt: n ? last : null };
}

export type RewardWhy = 'ok' | 'off' | 'short' | 'running' | 'checkins' | 'left' | 'before';

export interface RewardCheck {
  /** 지금 받을 수 있다 */
  ok: boolean;
  why: RewardWhy;
  /** 이 프로젝트를 끝내면 받는 일수 */
  days: number;
  /** 필요한 체크인 · 지금까지 한 체크인(3주 간격으로 센 것) */
  need: number;
  have: number;
  /** 프로젝트가 끝나는 시각(ISO) */
  endsAt: string;
}

/**
 * 완주 판정.
 *  · 기간이 끝났다(시작일 + 개월 수)
 *  · 체크인을 필요한 만큼 했다(3주 간격으로 센다)
 *  · 마지막 체크인이 끝나기 두 달 안쪽이다(중간에 그만둔 프로젝트는 날짜만 지나도 완주가 아니다)
 * 목표 몸에 닿았는지는 묻지 않는다 — 보상은 '끝까지 한 것'에 준다(결과에 걸면 무리한 감량을 부추긴다).
 */
export function rewardCheck(
  p: { months: number; startedAt: string },
  reportTimes: readonly string[],
  cfg: RewardConfig,
  now = Date.now(),
): RewardCheck {
  const months = Math.round(Number(p.months) || 0);
  const t0 = Date.parse(p.startedAt);
  const end = (Number.isFinite(t0) ? t0 : now) + months * MONTH_MS;
  const days = rewardDays(months, cfg);
  const need = rewardNeed(months, cfg);
  const { n: have, lastAt } = spacedCount(reportTimes, p.startedAt);
  const base = { days, need, have, endsAt: new Date(end).toISOString() };
  if (!cfg.enabled) return { ok: false, why: 'off', ...base };
  if (!days) return { ok: false, why: 'short', ...base };
  if (cfg.since && !(t0 >= Date.parse(cfg.since))) return { ok: false, why: 'before', ...base };
  if (now < end) return { ok: false, why: 'running', ...base };
  if (have < need) return { ok: false, why: 'checkins', ...base };
  if (lastAt == null || lastAt < end - 2 * MONTH_MS) return { ok: false, why: 'left', ...base };
  return { ok: true, why: 'ok', ...base };
}
