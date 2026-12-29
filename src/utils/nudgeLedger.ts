/**
 * 넛지 장부(12/29 대표 승인) : 저절로 뜨는 것이 뜨기 전에 묻는 한 곳. 새 창이 아니라 규칙이다.
 * 순수 함수(시험: __tests__/nudgeLedger1229.test.ts). 저장과 지금 상태는 services/nudgeLedger.ts.
 *
 * 묻는 곳: 구독 안내(SubNudge) · 돈 사실과 도착 창(OnceNote) · 코치의 한마디(CoachMoment) · 코치 일상 말(services/coachTalkNow.ts).
 *  · 차례: 돈 사실 안내 > 축하 > 권유. 높은 것이 뜬 날 낮은 것은 쉰다. 결제 이야기가 남은 날(폰 알림이 울리는 날도)에는 축하도 권유도 없다
 *  · 하루에 저절로 뜨는 것은 전부 합쳐 세 번. 축하는 하루 하나. 돈 사실은 세지만 막지 않는다. 언제 얼마가 나가는지는 꼭 들어야 한다
 *  · 권유는 7일에 한 번, 세 번 닫으면 30일(offerResting)
 *  · 위기나 먹는 문제를 말한 회원, '코치가 먼저 말 걸기'를 끈 회원에게는 축하도 권유도 없다. 돈 사실은 나온다
 *  · 모르면 조용히 있는다
 * 위기 말 바로 뒤에 아예 말을 걸지 않는 것, 운동 중 · 가입 첫날 · 다른 창이 떠 있을 때 쉬는 것은 저마다의 자리에서 먼저 본다.
 */
import type { Subscription } from '../types';
import { onceNote, paidNote, type OnceSaved } from './onceNote';
import { subNotices } from './subNotice';
import { isStoreSub } from './subscription';

const DAY = 86_400_000;

/** 저절로 뜨는 것을 전부 합친 하루 상한 */
export const DAY_ALL = 3;
/** 저절로 뜬 것 바로 뒤에 코치가 또 말을 걸지 않는다. 결제 감사 인사를 닫자마자 '오늘은 어떤 하루가 될까요?'가 이어 나왔다(12/30) */
export const SOON_MS = 10 * 60_000;
/** 시계를 뒤로 돌렸으면 기다리지 않는다 */
export const soonAfter = (last: number, now: number): boolean => last > 0 && now >= last && now - last < SOON_MS;
/** 권유를 닫은 뒤 쉬는 날 · 세 번 닫으면 */
export const REST_DAYS = 7;
export const LONG_REST_DAYS = 30;
export const LONG_REST_CLOSES = 3;

/** money 돈 사실 · cheer 축하와 안부 · offer 구독 권유 · talk 평소 인사와 물음 */
export type NudgeSort = 'money' | 'cheer' | 'offer' | 'talk';
/** 오늘(careDay) 무엇이 떴나. 기기에만 적는다 */
export interface Ledger { day: string; money: boolean; cheer: boolean; offer: boolean }
export const newLedger = (day: string): Ledger => ({ day, money: false, cheer: false, offer: false });
export function normLedger(raw: unknown, today: string): Ledger {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Ledger>;
  return v.day === today ? { day: today, money: v.money === true, cheer: v.cheer === true, offer: v.offer === true } : newLedger(today);
}
export const wrote = (l: Ledger, sort: NudgeSort): Ledger => (sort === 'talk' ? l : { ...l, [sort]: true });

export interface LedgerGate {
  sort: NudgeSort;
  /** 오늘 저절로 뜬 것 전부(coachBook.autos) */
  autos: number;
  /** 오늘 떴던 것. 아직 못 읽었으면 null */
  led: Ledger | null;
  /** 오늘이 결제 이야기가 있는 날인가(moneyDay). 아직 모르면 null */
  money: boolean | null;
  /** '코치가 먼저 말 걸기' */
  hello: boolean;
  /** 위기 · 먹는 문제를 말한 지 얼마 안 됐다(noCheerNow) */
  careful: boolean;
}
export type LedgerStop = 'off' | 'care' | 'full' | 'unknown' | 'money' | 'cheer' | 'again';

/** 지금 띄우면 안 되는 까닭. 띄워도 되면 null */
export function ledgerStop(g: LedgerGate): LedgerStop | null {
  if (g.sort === 'money') return null;
  if (!g.hello) return 'off';
  if (g.sort !== 'talk' && g.careful) return 'care';
  if (g.autos >= DAY_ALL) return 'full';
  if (g.sort === 'talk') return null;
  if (!g.led || g.money === null) return 'unknown';
  if (g.money || g.led.money) return 'money';
  if (g.led.cheer) return 'cheer';
  return g.sort === 'offer' && g.led.offer ? 'again' : null;
}

const resting = (now: number, at: number, days: number): boolean => at > 0 && now - at < days * DAY;
/** 권유를 쉬는 중인가. endedAt = 해지해서 끝난 때(끊은 것도 한 번 거절한 것이다) */
export const offerResting = (now: number, o: { last: number; closes: number; endedAt: number }): boolean =>
  resting(now, o.endedAt, REST_DAYS) || resting(now, o.last, o.closes >= LONG_REST_CLOSES ? LONG_REST_DAYS : REST_DAYS);

/** 지금 바로 꺼내야 할 돈 이야기가 남아 있나 : 평소 인사도 이것 뒤로 물러난다 */
export function moneyWaiting(o: { now: number; sub: Subscription; saved: OnceSaved }): boolean {
  const n = onceNote({ ...o, arrived: null });
  return !!n || !!paidNote(o);
}
/** 오늘 안에 화면에 뜰 돈 이야기가 남았나. 남았으면 평소 인사는 한 자리를 비워 둔다 : 돈 이야기는 막지 않으니, 셋을 다 쓰면 그날은 네 번이 된다 */
export function moneyComing(o: { now: number; from: number; to: number; sub: Subscription; saved: OnceSaved }): boolean {
  const { now, from, to, sub, saved } = o;
  if (moneyWaiting({ now, sub, saved }) || moneyWaiting({ now: to, sub, saved })) return true;
  const end = Date.parse(sub.expiresAt ?? '');
  return isStoreSub(sub) && sub.status !== 'active' && end >= from && end < to;
}
/**
 * 오늘이 결제 이야기가 있는 날인가 : 지금 남은 것, 오늘 안에 꺼낼 것, 오늘 끝나는 구독, 오늘 울리는 폰 알림.
 * 아침에 축하하고 낮에 결제 이야기를 꺼내는 날이 없게 하루를 통째로 본다. from · to = 오늘의 처음과 끝(ms)
 */
export function moneyDay(o: { now: number; from: number; to: number; sub: Subscription; saved: OnceSaved }): boolean {
  return moneyComing(o) || subNotices(o.sub, o.from).some((n) => n.at.getTime() < o.to);
}
