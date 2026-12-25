/**
 * 프로젝트 완주 보상 — 순수 계산(구독 규칙 subPure.ts 만 불러온다). 앱 시험(src/utils/__tests__/projectReward · rewardMax1225)이 이 파일을 직접 읽는다.
 *
 * 2026-12-23 대표: "프로젝트 완수하면 프로젝트 기간 단위 별로 보상주자 1개월 무료 구독권 등".
 * 2026-12-25 대표: 보상은 "업그레이드된 max 무료 이용권" — 쓰던 요금제를 늘려 주는 대신 그 기간 동안 맥스로 쓴다(rewardSub).
 * 숫자(며칠을 줄지 · 조건)는 Firestore serverConfig/reward 문서에서 읽는다 — 문서가 없거나 enabled 가 true 가 아니면 꺼져 있다.
 * 2026-12-24 클라이언트: 12개월을 끝까지 하면 3개월, 6개월을 끝까지 하면 1개월 무료(REWARD_TIERS). 그보다 짧으면 없음.
 * 문서에 daysPerMonth 나 flatDays 를 적으면 단계표 대신 그 방식으로 준다.
 */

import type { Subscription } from './subPure';
import { isProSub, isStoreSub } from './subPure';

/** 보상으로 주는 요금제. 답에 실어 보내고, 앱도 요청에 같은 값을 실어 보낸다 */
export const REWARD_PLAN = 'max' as const;
/**
 * 맥스 이용권을 아는 앱인가. 모르는 앱(12/23 ~ 12/25 판)은 같은 답을 받으면 "구독 1개월 무료"라고 말한다 — 다른 약속이라
 * 그런 앱에는 꺼진 것과 같은 답을 준다.
 */
export const knowsMaxReward = (data: unknown): boolean => (data as { plan?: unknown } | null | undefined)?.plan === REWARD_PLAN;

export interface RewardTier { months: number; days: number }

/** 12개월 → 맥스 3개월, 6개월 → 맥스 1개월. 7~11개월은 6개월과 같다 */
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

const DAY_MS = 86_400_000;
/** 한 달 = 30.44일(bodyProject.monthsElapsed 와 같은 값) */
const MONTH_DAYS = 30.44;
const MONTH_MS = MONTH_DAYS * DAY_MS;
/** 앱의 체크인 칸 — 시작일부터 28일마다, 앞 체크인에서 21일 뒤부터(src/components/body/progress.ts checkinSchedule) */
const SLOT_DAYS = 28;
const GAP_DAYS = 21;
/**
 * 체크인은 4주에 한 번이다 — 3주 안에 또 한 것은 한 번으로 센다(몰아서 채우기 방지).
 * 앱은 달력 날짜로 21일을 센다. 밤에 한 체크인에서 3주 뒤 아침까지는 20일 남짓이라, 앱이 받아 준 체크인을 여기서 빼지 않게 하루를 덜 본다.
 */
const MIN_GAP_MS = (GAP_DAYS - 1) * DAY_MS;
/** 시작 뒤 이만큼 지난 때는 몇 개월째인가 — 앱 progress.ts monthOf 와 같다. 달력 날짜로 세는 앱보다 빡빡하지 않게 하루를 올려 본다 */
const monthAt = (ms: number): number => Math.max(1, Math.round(Math.ceil(ms / DAY_MS) / MONTH_DAYS));
/**
 * 마지막 달의 시작 — 앱은 이때부터 '다음 몸 시작하기'를 보여 준다(progress.ts nextReady). 앱이 권한 버튼을 눌렀다고 보상을 잃으면 안 된다.
 * 앱은 달력 날짜로 세서 밤에 시작한 사람에게는 하루 가까이 먼저 보인다. 그만큼 앞당겨 본다.
 */
const lastMonthFrom = (end: number): number => end - MONTH_MS - DAY_MS;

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

/** 3주 넘게 떨어진 체크인만 센다. times = 서버가 리포트를 쓴 시각(ISO)들, until 뒤의 것은 세지 않는다 */
export function spacedCount(times: readonly string[], startedAt: string, until = Infinity): { n: number; lastAt: number | null } {
  const t0 = Date.parse(startedAt);
  const ts = times.map((t) => Date.parse(t)).filter((t) => Number.isFinite(t) && t >= t0 && t <= until).sort((a, b) => a - b);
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

/**
 * 지금부터 빠짐없이 하면 필요한 횟수를 채울 수 있나 — 앱의 체크인 칸으로 센다(마지막 달 체크인을 하거나 끝 + 4주가 지나면 더 할 수 없다).
 * 이미 채울 수 없게 된 사람에게 "끝까지 하시면 드려요"라고 말하지 않으려고 본다.
 */
export function rewardReach(p: { t0: number; months: number; need: number; have: number; lastAt: number | null }, now: number): boolean {
  let n = p.have;
  let last = p.lastAt == null ? null : Math.floor((p.lastAt - p.t0) / DAY_MS);
  const today = Math.floor((now - p.t0) / DAY_MS);
  while (n < p.need) {
    if (last != null && monthAt(last * DAY_MS) >= p.months) return false;
    const due = Math.max(1, Math.ceil((last == null ? SLOT_DAYS : last + GAP_DAYS) / SLOT_DAYS)) * SLOT_DAYS;
    last = Math.max(today, due);
    if (last > p.months * MONTH_DAYS + SLOT_DAYS) return false;
    n += 1;
  }
  return true;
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
  /** 지금부터 빠짐없이 하면 횟수를 채울 수 있다 */
  reach: boolean;
  /** 프로젝트가 끝나는 시각(ISO) */
  endsAt: string;
}

/**
 * 완주 판정.
 *  · 끝났다 — 기간(시작일 + 개월 수)이 지났거나, 마지막 달 체크인을 했거나, 마지막 달에 다음 몸을 시작했다.
 *    앱은 마지막 달 체크인을 하면 바로 '프로젝트 완료'로 바꾸고, 마지막 달에 들어서면 '다음 몸 시작하기'를 보여 준다.
 *    날짜만 보면 앱이 하라는 대로 한 사람이 못 받고 넘어간다(12/25)
 *  · 체크인을 필요한 만큼 했다(3주 간격으로, 끝난 뒤 4주까지 센다)
 *  · 마지막 체크인이 끝나기 두 달 안쪽이고, 마지막 달 전에 다른 프로젝트로 갈아타지 않았다(중간에 그만둔 프로젝트는 날짜만 지나도 완주가 아니다)
 * 목표 몸에 닿았는지는 묻지 않는다 — 보상은 '끝까지 한 것'에 준다(결과에 걸면 무리한 감량을 부추긴다).
 */
export function rewardCheck(
  /** firstMonths: 처음 정한 개월 수 — 체크인에서 기간을 다시 계산한 프로젝트에만 있다 */
  p: { months: number; startedAt: string; firstMonths?: number },
  reportTimes: readonly string[],
  cfg: RewardConfig,
  now = Date.now(),
  /** 이 사람의 다른 프로젝트가 시작한 때(ISO)들 */
  otherStarts: readonly string[] = [],
): RewardCheck {
  const months = Math.round(Number(p.months) || 0);
  const started = Date.parse(p.startedAt);
  const t0 = Number.isFinite(started) ? started : now;
  const end = t0 + months * MONTH_MS;
  // 다시 계산하면서 기간이 짧아져도(12개월 → 10개월) 처음 알려 준 보상보다 줄이지 않는다 — 줄인 것은 우리 계산이다
  const days = rewardDays(Math.max(months, Math.round(Number(p.firstMonths) || 0)), cfg);
  const need = rewardNeed(months, cfg);
  const { n: have, lastAt } = spacedCount(reportTimes, p.startedAt, end + (SLOT_DAYS + 1) * DAY_MS);
  const lastDone = lastAt != null && monthAt(lastAt - t0) >= months;
  const next = otherStarts.map((s) => Date.parse(s)).filter((s) => s > t0);
  const movedOn = next.some((s) => s >= lastMonthFrom(end));
  const base = { days, need, have, reach: rewardReach({ t0, months, need, have, lastAt }, now), endsAt: new Date(end).toISOString() };
  if (!cfg.enabled) return { ok: false, why: 'off', ...base };
  if (!days) return { ok: false, why: 'short', ...base };
  if (cfg.since && !(started >= Date.parse(cfg.since))) return { ok: false, why: 'before', ...base };
  if (!lastDone && !movedOn && now < end) return { ok: false, why: 'running', ...base };
  if (have < need) return { ok: false, why: 'checkins', ...base };
  const switched = next.some((s) => s < lastMonthFrom(end));
  if (switched || lastAt == null || lastAt < end - 2 * MONTH_MS) return { ok: false, why: 'left', ...base };
  return { ok: true, why: 'ok', ...base };
}

/** 아직 하는 중으로 보이지만 마지막 달이다 — 다음 몸을 시작했는지(rewardCheck 의 otherStarts) 봐야 답이 정해진다 */
export const mayHaveMovedOn = (c: Pick<RewardCheck, 'why' | 'endsAt'>, now = Date.now()): boolean =>
  c.why === 'running' && now >= lastMonthFrom(Date.parse(c.endsAt));

/** 이용권을 받으면 어떻게 되나 */
export interface RewardVoucher {
  /** max = 맥스 기간을 준다 · queued = 맥스를 결제 중이라 따로 처리한다 · kept = 이미 기한 없는 맥스 */
  mode: 'max' | 'queued' | 'kept';
  /** 맥스로 쓰는 마지막 때(ISO) — mode 가 max 일 때만 */
  until?: string;
  /** 그 뒤에 돌아가는 요금제 */
  after?: 'premium' | 'free';
}

/** 맥스 기간이 끝나는 날(until) 무엇으로 돌아가나. 스토어에서 맥스를 결제 중이면 돌아갈 것이 없다(undefined) */
export function afterMax(sub: Subscription, until: string, now = Date.now()): RewardVoucher['after'] {
  if (!isProSub(sub, now)) return 'free';
  const renews = isStoreSub(sub) && sub.status !== 'canceled';
  if (sub.plan === 'max') return renews ? undefined : 'free';
  return !sub.expiresAt || renews || Date.parse(sub.expiresAt) > Date.parse(until) ? 'premium' : 'free';
}

/**
 * 맥스 이용권 days 일을 지금 구독 위에 얹는다. sub 가 없으면 구독은 그대로다.
 *  · 프리미엄을 스토어로 결제 중: 구독 · 요금 · 결제일은 그대로 두고 맥스 기간(maxUntil)만 적는다. 끝나면 저절로 프리미엄이다.
 *    그 사이 구독이 끝나도 받은 날까지는 맥스다(storePure.ts leftMax)
 *  · 맥스를 스토어로 결제 중: 더 얹을 것이 없다. 기간을 적어 두면 이미 돈을 낸 기간과 겹쳐 사라지므로 따로 처리한다(queued)
 *  · 기간이 정해진 지급(코드 · 관리자): 맥스는 그만큼 뒤로 늘리고, 프리미엄은 맥스를 쓰는 동안 줄지 않게 남은 날을 뒤로 민다
 *  · 구독이 없는 사람: 카드 없이 맥스를 쓰고, 끝나면 무료로 돌아간다. 자동 결제는 없다
 * 이미 받은 맥스 기간이 남아 있으면 그 뒤에 이어 붙인다.
 */
export function rewardSub(
  cur: Subscription, days: number, productId: string, now = Date.now(),
): RewardVoucher & { sub?: Omit<Subscription, 'updatedAt'> } {
  const { updatedAt: _u, ...keep } = cur;
  const iso = (t: number): string => new Date(t).toISOString();
  const ends = Date.parse(cur.expiresAt ?? '');
  const got = Date.parse(cur.maxUntil ?? '');
  const from = got > now ? got : now;
  const long = days * DAY_MS;

  if (!isProSub(cur, now)) {
    const until = iso(from + long);
    return {
      mode: 'max', until, after: 'free',
      sub: {
        tier: 'pro', status: 'active', expiresAt: until, source: 'promo', productId, trialUsed: cur.trialUsed, plan: 'max',
        ...(cur.waitlist ? { waitlist: cur.waitlist } : {}),
        ...(cur.waitlistDays ? { waitlistDays: cur.waitlistDays } : {}),
        ...(cur.waitlistFrom ? { waitlistFrom: cur.waitlistFrom } : {}),
        // 스토어 구독이 있던 사람 — 늦게 결제됐거나 다시 구독한 것을 계속 알아채게 물은 때를 남긴다(subPure.ts storeCheckDue)
        ...(cur.checkedAt ? { checkedAt: cur.checkedAt } : {}),
      },
    };
  }

  const store = isStoreSub(cur);
  if (cur.plan === 'max') {
    if (!cur.expiresAt) return { mode: 'kept' };
    if (store && cur.status !== 'canceled') return { mode: 'queued' };
    const until = iso(Math.max(ends, from) + long);
    return { mode: 'max', until, after: 'free', sub: store ? { ...keep, maxUntil: until } : { ...keep, expiresAt: until } };
  }

  const until = iso(from + long);
  const expiresAt = cur.expiresAt && !store ? iso(Math.max(ends + long, from + long)) : cur.expiresAt;
  const next = { ...keep, expiresAt, maxUntil: until };
  return { mode: 'max', until, after: afterMax({ ...next, updatedAt: '' }, until, now), sub: next };
}
