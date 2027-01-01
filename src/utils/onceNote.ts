/**
 * 한 번만 알리는 창(12/29 끝까지 걸어 보기) : 무엇을 · 언제. 띄우는 곳은 components/OnceNote.tsx.
 *  · soon    무료가 끝나 가고 그 뒤 자동 결제되는 사람. 폰 알림을 꺼 두면 언제 얼마가 나가는지 들을 곳이 없었다
 *  · left    해지를 예약한 사람(1/1 대표). 언제까지 쓰는지 말하고, 이유를 알려 줄 수 있다고 한 번만 말한다(app/leave-why.tsx)
 *  · ended   무료 · 구독이 끝난 사람. 말없이 잠기기만 했다
 *  · paid    무료가 끝나고 첫 결제가 된 사람. 2D 코치가 한마디 하고, 해지하는 곳을 우리가 먼저 말한다(components/CoachMoment.tsx)
 *  · week    무료를 시작한 지 일주일. 써 보니 어떤지 한 번 묻는다(components/CoachMoment.tsx)
 *  · arrived 체중 기록으로 목표 몸에 닿은 사람. 홈의 글자 하나만 바뀌었다(체크인으로 닿으면 그 결과 화면이 말한다)
 * 돈 이야기는 사실만 적고 그림을 붙이지 않는다. 같은 일로 두 번 뜨지 않는다.
 */
import type { Subscription } from '../types';
import { isStoreSub } from './subscription';

const DAY = 86_400_000;
/** 끝나기 하루 전이 취소 마감이다(utils/subNotice.ts). 그 이틀 전부터 마감까지만 */
export const SOON_FROM_DAYS = 3;
/** 끝난 지 오래된 사람에게 뒤늦게 꺼내지 않는다 */
export const ENDED_WITHIN_DAYS = 14;

/** 기기에 적어 두는 것. 값은 그 일의 이름표(끝나는 날 · 프로젝트) */
export interface OnceSaved {
  soon?: string;
  ended?: string;
  arrived?: string;
  /** 2D 코치의 한마디(coachMoment) : 첫 운동을 끝낸 날 · 기간을 다 채운 프로젝트 */
  first?: string;
  finished?: string;
  /** 일주일째 물음을 본 무료 기간 */
  week?: string;
  /** 월 결산을 열어 본 결제일(utils/monthCard.ts) */
  month?: string;
  /** 첫 결제를 고마워한 무료 기간 */
  paid?: string;
  /** 해지한 뒤의 안내를 본 구독 기간 · 이유를 보낸 구독 기간 */
  left?: string;
  leftSent?: string;
  /** 무료 기간이었던 때의 끝나는 날 : 그날 그대로 끝났으면 결제된 돈이 없다 */
  trialEnd?: string;
}
export type OnceNote =
  | { kind: 'arrived'; tag: string }
  | { kind: 'soon'; tag: string; endMs: number; cancelBy: number }
  | { kind: 'left'; tag: string; endMs: number }
  | { kind: 'ended'; tag: string; unpaid: boolean };

export function normOnce(raw: unknown): OnceSaved {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: OnceSaved = {};
  for (const k of ['soon', 'ended', 'arrived', 'first', 'finished', 'paid', 'week', 'month', 'left', 'leftSent', 'trialEnd'] as const) if (typeof v[k] === 'string') out[k] = v[k];
  return out;
}

/** 스토어가 갱신 시각을 몇 분 옮겨 적기도 한다 */
const sameDay = (a: string | undefined, b: string): boolean => !!a && Math.abs(Date.parse(a) - Date.parse(b)) < DAY;

/** 해지 이유를 물을 수 있나 : 스토어 구독을 해지했고, 아직 쓰는 기간이고, 이 기간에 보낸 적이 없다. 그 기간의 이름표를 준다 */
export function leaveAsk(sub: Pick<Subscription, 'status' | 'source' | 'expiresAt'>, saved: OnceSaved, now: number): string | null {
  const tag = sub.expiresAt;
  if (sub.status !== 'canceled' || (sub.source !== 'ios' && sub.source !== 'android') || !tag || !(Date.parse(tag) > now)) return null;
  return sameDay(saved.leftSent, tag) ? null : tag;
}

export function onceNote(o: { now: number; sub: Subscription; saved: OnceSaved; /** 목표 몸에 닿아 있는 프로젝트의 이름표. 아니면 null */ arrived: string | null;
  /** 해지한 뒤의 물음을 오늘 꺼내도 되나. 꼭 들어야 하는 돈 사실이 아니라 부탁이라, 권유와 같은 장부에 묻는다 */ leave?: boolean }): OnceNote | null {
  const { now, sub, saved } = o;
  const end = Date.parse(sub.expiresAt ?? '');
  if (isStoreSub(sub) && Number.isFinite(end)) {
    const tag = sub.expiresAt!;
    const left = end - now;
    if (sub.status === 'trial' && sub.tier === 'pro' && left > DAY && left <= SOON_FROM_DAYS * DAY && !sameDay(saved.soon, tag)) {
      return { kind: 'soon', tag, endMs: end, cancelBy: end - DAY };
    }
    const ask = o.leave ? leaveAsk(sub, saved, now) : null;
    if (ask && !sameDay(saved.left, ask)) return { kind: 'left', tag: ask, endMs: end };
    if (sub.status === 'expired' && left <= 0 && left > -ENDED_WITHIN_DAYS * DAY && !sameDay(saved.ended, tag)) {
      return { kind: 'ended', tag, unpaid: sameDay(saved.trialEnd, tag) };
    }
  }
  return o.arrived && saved.arrived !== o.arrived ? { kind: 'arrived', tag: o.arrived } : null;
}

/**
 * 곧 알릴 것이 있을 수 있나 : 서버의 구독 상태를 받기 전에 자리부터 잡아 둘 때 본다. 기기에 남은 상태는 끝난 날이 지났어도 아직 '무료 중'일 수 있다.
 * 코치의 매일 인사가 먼저 떠서 돈 이야기가 그날 안 뜨던 것을 막는다(12/29 합친 뒤 검수)
 */
export function onceMaybe(o: Parameters<typeof onceNote>[0]): boolean {
  const over = Date.parse(o.sub.expiresAt ?? '') <= o.now;
  return !!onceNote(over ? { ...o, sub: { ...o.sub, status: 'expired' } } : o);
}

/** 첫 결제를 이만큼 지나서야 앱을 켠 사람에게 뒤늦게 꺼내지 않는다 */
export const PAID_WITHIN_DAYS = 14;
/**
 * 무료에서 유료로 넘어갔나 : 이 기기가 무료 기간을 봤고(trialEnd), 지금은 돈을 내는 상태다. 무료 기간마다 한 번.
 * 무료였던 것을 이 기기가 모르면(다른 폰) 첫 결제인지도 모른다. 그때는 말하지 않는다.
 */
export function paidNote(o: { now: number; sub: Subscription; saved: OnceSaved }): string | null {
  const { now, sub, saved } = o;
  const from = Date.parse(saved.trialEnd ?? '');
  const end = Date.parse(sub.expiresAt ?? '');
  if (!isStoreSub(sub) || sub.tier !== 'pro' || sub.status !== 'active' || !(end > now) || !(from < end - DAY)) return null;
  return now - from < PAID_WITHIN_DAYS * DAY && !sameDay(saved.paid, saved.trialEnd!) ? saved.trialEnd! : null;
}

/** 일주일째 물음 : 그날 앱을 안 켰으면 며칠 뒤까지. 끝나기 직전에는 묻지 않는다(결제 안내가 갈 때다) */
export const WEEK_FROM_DAYS = 7;
export const WEEK_UNTIL_DAYS = 10;
/** start = 무료를 시작한 때(didWell.trialStart). 돌려주는 값은 적어 둘 무료 기간 */
export function weekNote(o: { now: number; sub: Subscription; saved: OnceSaved; start: number | null }): string | null {
  const { now, sub, saved, start } = o;
  const end = Date.parse(sub.expiresAt ?? '');
  if (!isStoreSub(sub) || sub.tier !== 'pro' || sub.status !== 'trial' || start === null) return null;
  const days = (now - start) / DAY;
  return days >= WEEK_FROM_DAYS && days < WEEK_UNTIL_DAYS && end - now > SOON_FROM_DAYS * DAY && !sameDay(saved.week, sub.expiresAt!) ? sub.expiresAt : null;
}

/** 체크인은 4주마다라 두 번 거를 때까지 */
export const FINISHED_WITHIN_DAYS = 56;
/** 가입한 날과 끝까지 온 날 코치가 하는 한마디(components/CoachMoment.tsx). 평생 한 번 · 프로젝트마다 한 번 */
export type CoachMoment = { kind: 'first' | 'finished'; tag: string };
export function coachMoment(o: { saved: OnceSaved; today: string; joined: string; logDates: readonly string[]; /** 기간이 끝난 프로젝트의 이름표. 아니면 null */ finished: string | null; /** 마지막 체크인부터 지난 날. 오래 비운 사람에게 '끝까지 해냈다'고 하지 않는다 */ quietDays: number }): CoachMoment | null {
  if (o.finished && o.quietDays <= FINISHED_WITHIN_DAYS && o.saved.finished !== o.finished) return { kind: 'finished', tag: o.finished };
  return !o.saved.first && o.joined === o.today && o.logDates.length === 1 && o.logDates[0] === o.today ? { kind: 'first', tag: o.today } : null;
}
