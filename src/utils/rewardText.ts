/**
 * 프로젝트 완주 보상(맥스 이용권) — 서버 답(functions/src/reward.ts)을 화면 글로 바꾼다. 순수 함수(시험: rewardMax1225.test.ts).
 *
 * 며칠 · 몇 번 · 받으면 어떻게 되는지는 모두 서버 답 그대로다. 앱은 계산하지 않는다.
 * 서버가 꺼져 있거나 답에 맥스 표시(plan)가 없으면 null — 화면은 아무것도 보이지 않는다. 없는 혜택을 약속하지 않는다.
 * 목표 몸에 닿았는지(100%)는 조건이 아니라서 글에 쓰지 않는다. 조건은 '끝까지'와 체크인 횟수뿐이다.
 */
import { fmtDate, plural, t } from '../i18n';
import type { Subscription } from '../types';
import { isProSub, isStoreSub } from './subscription';

/** 요청에 실어 보내는 표시 — 서버 rewardPure.ts REWARD_PLAN 과 같은 값 */
export const REWARD_PLAN = 'max' as const;

export interface RewardVoucher {
  /** max = 맥스 기간을 받는다 · queued = 맥스를 결제 중이라 따로 처리한다 · kept = 이미 기한 없는 맥스 */
  mode: 'max' | 'queued' | 'kept';
  /** 맥스로 쓰는 마지막 때 */
  until?: string;
  /** 그 뒤에 돌아가는 요금제 */
  after?: 'premium' | 'free';
}
export interface RewardGiven extends RewardVoucher { days: number; at: string }

export interface RewardStatus {
  /** 끝내면 받는 일수 */
  days: number;
  /** 필요한 체크인 · 한 체크인 */
  need: number;
  have: number;
  /** 지금부터 빠짐없이 하면 횟수를 채울 수 있다 */
  reach: boolean;
  /** 지금 받을 수 있다 */
  ok: boolean;
  why: 'ok' | 'off' | 'short' | 'running' | 'checkins' | 'left' | 'before';
  /** 기간이 끝나는 때 */
  endsAt: string;
  given: RewardGiven | null;
  /** 받기 전 — 지금 받으면 어떻게 되는지 */
  will: RewardVoucher | null;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const isTime = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));

/** 켜져 있고, 맥스 이용권으로 답했나(예전 서버의 답은 다른 약속이라 꺼진 것으로 본다) */
export const rewardOn = (raw: unknown): boolean => rec(raw).enabled === true && rec(raw).plan === REWARD_PLAN;

function voucherOf(raw: unknown): RewardVoucher | null {
  const { mode, until, after } = rec(raw);
  if (mode !== 'max' && mode !== 'queued' && mode !== 'kept') return null;
  return { mode, ...(isTime(until) ? { until } : {}), ...(after === 'premium' || after === 'free' ? { after } : {}) };
}

/** 서버 답 → 화면이 쓰는 값. 꺼져 있거나 이 프로젝트에 줄 것이 없으면(짧은 프로젝트) null */
export function parseReward(raw: unknown): RewardStatus | null {
  const r = rec(raw);
  const days = Number(r.days);
  if (!rewardOn(raw) || !(days > 0)) return null;
  const got = voucherOf(r.given);
  const g = rec(r.given);
  return {
    days,
    need: Number(r.need) || 0,
    have: Number(r.have) || 0,
    reach: r.reach === true,
    ok: r.ok === true,
    why: String(r.why ?? '') as RewardStatus['why'],
    endsAt: isTime(r.endsAt) ? r.endsAt : '',
    given: got ? { ...got, days: Number(g.days) || days, at: String(g.at ?? '') } : null,
    will: voucherOf(r.will),
  };
}

/** 30일 → '1개월', 45일 → '45일' */
export const rewardSpan = (days: number): string => (days >= 30 && days % 30 === 0
  ? plural('{n}개월', '{n} month', '{n} months', days / 30)
  : plural('{n}일', '{n} day', '{n} days', days));

/** 날짜 — 해가 바뀔 때만 연도를 붙인다(구독 화면과 같은 표기) */
const day = (iso: string, now: number): string => fmtDate(iso, {
  month: 'long', day: 'numeric', ...(new Date(iso).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' as const } : {}),
});

/** 하는 중이고, 지금부터 해도 받을 수 있다 — 아니면 약속하지 않는다 */
const open = (r: RewardStatus | null): r is RewardStatus => !!r && !r.given && r.why === 'running' && r.reach;

/** 프로젝트를 막 시작한 화면 — 받는 것 한 줄, 조건 한 줄 */
export function startLines(r: RewardStatus | null, months: number): readonly [string, string] | null {
  if (!open(r)) return null;
  return [
    t('끝까지 하시면 맥스 {v} 이용권을 드려요', { v: rewardSpan(r.days) }),
    t('{months}개월 동안 체크인 {need}번 이상이면 돼요', { months, need: r.need }),
  ];
}

/** 체크인 결과 · 다음 체크인 카드의 한 줄 — 조건을 찾아보는 자리이기도 하다 */
export function doingLine(r: RewardStatus | null): string | null {
  if (!open(r)) return null;
  const v = rewardSpan(r.days);
  // 횟수를 채운 뒤에도 끝까지 이어 가야 받는다(서버 'left') — '충분하다'고 말하지 않는다
  if (r.have >= r.need) return t('체크인 {need}번을 채우셨어요. 끝까지 이어 가시면 맥스 {v} 이용권을 드려요.', { need: r.need, v });
  if (!r.have) return t('체크인 {need}번 이상 하고 끝까지 하시면 맥스 {v} 이용권을 드려요.', { need: r.need, v });
  return t('체크인 {have}번 하셨어요. {need}번 이상 채우고 끝까지 하시면 맥스 {v} 이용권을 드려요.', { have: r.have, need: r.need, v });
}

const QUEUED = '이미 맥스를 결제 중이시라, 저희가 확인하고 따로 더해 드려요.';
const KEPT = '이미 기간 제한 없이 맥스를 쓰고 계세요.';

/** 받은 뒤 — 언제까지 맥스이고, 그 뒤에 무엇이 되고, 돈이 더 나가는지 */
export function givenLine(g: RewardGiven, now = Date.now()): string {
  if (g.mode === 'queued') return t('신청됐어요. 저희가 확인하고 맥스 기간을 더해 드려요.');
  if (g.mode === 'kept') return t(KEPT);
  if (g.until && g.after === 'premium') return t('{date}까지 맥스로 쓰시고, 그 뒤에는 다시 프리미엄이에요. 요금은 지금 그대로예요.', { date: day(g.until, now) });
  if (g.until && g.after === 'free') return t('{date}까지 맥스로 쓰세요. 끝나도 자동 결제는 없어요.', { date: day(g.until, now) });
  return t('받았어요.');
}

/**
 * 구독 화면의 이용 중 상자에 붙이는 한 줄 — 프리미엄을 쓰면서 맥스 기간이 따로 있는 사람.
 * 상자가 '맥스 · 구독 중 · 다음 결제일은 …'이라고만 하면 맥스 값이 나가는 줄 안다. 받은 뒤 카드와 같은 글을 쓴다.
 * last = 해지해 둬서 이용권이 마지막인 사람 — 구독이 끝나는 날을 같이 적으면 날짜가 둘이 되니 이 줄만 보인다.
 * 해지해 둔 사람에게는 '요금은 지금 그대로'라고 하지 않는다 — 같은 상자가 '더 결제되지 않아요'라고 말한다.
 * 맥스를 결제하는 사람 · 맥스 기간이 없는 사람은 null. 돌아가는 요금제는 서버 rewardPure.ts afterMax 와 같은 규칙.
 */
export function voucherLine(sub: Subscription | null | undefined, now = Date.now()): { line: string; last: boolean } | null {
  const until = sub?.maxUntil;
  if (!sub || !until || !(Date.parse(until) > now) || sub.plan === 'max' || !isProSub(sub, now)) return null;
  const ending = isStoreSub(sub) && sub.status === 'canceled';
  const stays = !sub.expiresAt || (isStoreSub(sub) && !ending) || Date.parse(sub.expiresAt) > Date.parse(until);
  return { line: givenLine({ mode: 'max', days: 0, at: '', until, after: stays && !ending ? 'premium' : 'free' }, now), last: !stays };
}

/** 받기 전 */
function willLine(w: RewardVoucher | null): string {
  if (w?.mode === 'queued') return t(QUEUED);
  if (w?.mode === 'kept') return t(KEPT);
  return w?.after === 'free'
    ? t('받는 날부터 맥스로 쓰세요. 카드 등록도 자동 결제도 없어요.')
    : t('받는 날부터 맥스로 쓰시고, 요금은 지금 그대로예요.');
}

/**
 * 기간이 끝난 카드의 한 칸. big 이 없으면 글 한 줄만, claim 이면 '받기' 버튼.
 * 보일 것이 없으면 null(꺼짐 · 이용권을 다 씀).
 */
export function endRow(r: RewardStatus | null, now = Date.now()): { big: string | null; sub: string; claim: boolean } | null {
  if (!r) return null;
  const v = rewardSpan(r.given?.days ?? r.days);
  const big = t('맥스 {v} 이용권', { v });
  if (r.given) return r.given.until && !(Date.parse(r.given.until) > now) ? null : { big, sub: givenLine(r.given, now), claim: false };
  if (r.ok) return { big, sub: willLine(r.will), claim: r.will?.mode !== 'kept' };
  // 앱은 끝났다고 보는데 서버는 아직인 드문 때(옛 판에서 한 체크인) — 받을 날을 알려 준다
  if (r.why === 'running' && r.have >= r.need && r.endsAt) return { big, sub: t('{date}부터 받으실 수 있어요.', { date: day(r.endsAt, now) }), claim: false };
  if (r.why === 'running' || r.why === 'checkins') {
    return { big: null, sub: t('완주 보상(맥스 {v} 이용권)은 체크인을 {need}번 이상 하셨을 때 드려요. 이번엔 {have}번이었어요.', { v, need: r.need, have: r.have }), claim: false };
  }
  if (r.why === 'left') return { big: null, sub: t('완주 보상(맥스 {v} 이용권)은 끝날 때까지 체크인을 이어 가셨을 때 드려요.', { v }), claim: false };
  return null;
}
