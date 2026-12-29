/** 60일 흉내(12/29) : 코치 일상 말의 열 사람(coachDailySim)에게 구독까지 붙여, 저절로 뜨는 것을 전부 합쳐 센다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Subscription } from '../../types';
import { DAY_ALL, ledgerStop, moneyComing, moneyDay, moneyWaiting, newLedger, offerResting, wrote, type Ledger, type NudgeSort } from '../nudgeLedger';
import { onceNote, paidNote, weekNote, type OnceSaved } from '../onceNote';
import { subNotices } from '../subNotice';
import { normalizeSub } from '../subscription';
import { careDay } from '../todayFit';
import { trialStart } from '../didWell';
import { live, PEOPLE, type Hook, type Person } from './coachDailySim';

const DAY = 86_400_000;
const FROM = '2026-12-28';
const local = (d: number, h = 0) => { const x = new Date(`${FROM}T00:00:00`); x.setDate(x.getDate() + d); x.setHours(h); return x.getTime(); };
type Plan = 'trial' | 'trialStop' | 'paidStop' | 'free';
/** 3일째에(시각은 사람마다 다르다) 14일 무료를 시작한 사람. trialStop 은 무료 8일째, paidStop 은 결제 뒤 해지. free 는 구독이 없다 */
function subAt(plan: Plan, now: number, hour: number): Subscription {
  const start = local(3, hour), end = start + 14 * DAY;
  const of = (o: object) => normalizeSub({ tier: 'pro', source: 'ios', productId: 'mt_pro_monthly', ...o });
  if (plan === 'free' || now < start) return normalizeSub(null);
  if (now < end) return of({ status: plan === 'trialStop' && now > start + 8 * DAY ? 'canceled' : 'trial', expiresAt: new Date(end).toISOString() });
  if (plan === 'trialStop') return of({ status: 'expired', expiresAt: new Date(end).toISOString() });
  let pay = end; while (pay <= now) pay += 30 * DAY;
  const stop = end + 30 * DAY;
  if (plan === 'paidStop' && now >= stop) return of({ status: 'expired', expiresAt: new Date(stop).toISOString() });
  return of({ status: plan === 'paidStop' && now > end + 12 * DAY ? 'canceled' : 'active', expiresAt: new Date(pay).toISOString() });
}
interface Hit { day: string; at: number; sort: NudgeSort; what: string }
function run(p: Person, plan: Plan, seed: number): { hits: Hit[]; notices: string[]; over: number } {
  const hour = [10, 15, 20, 13][seed % 4];
  const hits: Hit[] = [], saved: OnceSaved = {}, notices = new Set<string>();
  let led: Ledger = newLedger(''), last = 0, closes = 0, n = seed;
  const dice = () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
  // 흉내의 시각은 UTC 로 적혀 있다. 같은 시계의 이 기기 시각으로
  const real = (at: number) => at + new Date(at).getTimezoneOffset() * 60_000;
  const gate = (sort: NudgeSort, now: number, autos: number) => {
    const today = careDay(now);
    if (led.day !== today) led = newLedger(today);
    const from = new Date(`${today}T04:00:00`).getTime();
    return ledgerStop({ sort, autos, led, money: moneyDay({ now, from, to: from + DAY, sub: subAt(plan, now, hour), saved }), hello: true, careful: !!p.noFood });
  };
  /** 코치 물음까지 센 그날의 수가 이미 셋인데 돈 이야기가 네 번째로 뜬 날 */
  let over = 0;
  const say = (now: number, sort: NudgeSort, what: string) => { led = wrote(led, sort); hits.push({ day: careDay(now), at: now, sort, what }); };
  const hook: Hook = {
    open({ at, tab, autos }) {
      const now = real(at), sub = subAt(plan, now, hour), start = trialStart(sub);
      if (sub.status === 'trial') saved.trialEnd = sub.expiresAt!;
      // 오늘 정말 울리는 알림만. 해지하면 걸어 둔 무료 알림은 다시 짜인다
      const from = new Date(`${careDay(now)}T04:00:00`).getTime();
      if (subNotices(sub, from).some((x) => x.at.getTime() < from + DAY)) notices.add(careDay(now));
      const keep = moneyComing({ now, from, to: from + DAY, sub, saved }) ? 1 : 0;
      if (tab !== 'home') return { shown: 0, hold: false, keep };
      gate('talk', now, autos);
      const note = onceNote({ now, sub, saved, arrived: null });
      if ((note || paidNote({ now, sub, saved })) && autos >= DAY_ALL) over++;
      if (note) { saved[note.kind] = note.tag; say(now, 'money', note.kind); return { shown: 1, hold: true, keep: 0 }; }
      const paid = paidNote({ now, sub, saved });
      if (paid) { saved.paid = paid; say(now, 'money', 'paid'); return { shown: 1, hold: true, keep: 0 }; }
      const week = weekNote({ now, sub, saved, start });
      if (week && !gate('cheer', now, autos)) { saved.week = week; say(now, 'cheer', 'week'); return { shown: 1, hold: true, keep: 0 }; }
      const pro = ['trial', 'active', 'canceled'].includes(sub.status);
      if (!pro && dice() < 0.4 && !gate('offer', now, autos) && !offerResting(now, { last, closes, endedAt: sub.status === 'expired' ? Date.parse(sub.expiresAt!) : 0 })) {
        last = now; closes++; say(now, 'offer', 'offer'); return { shown: 1, hold: true, keep: 0 };
      }
      return { shown: 0, hold: moneyWaiting({ now, sub, saved }), keep };
    },
    cheer: (at, autos) => gate('cheer', real(at), autos) === null,
    said: (at, talk) => say(real(at), talk.cheer ? 'cheer' : 'talk', talk.id),
  };
  live(p, seed, FROM, hook);
  return { hits, notices: [...notices], over };
}

test('60일 : 하루 세 번을 넘지 않고, 결제 이야기가 있는 날에는 축하도 권유도 없다', () => {
  let days = 0, most = 0, fourth = 0; const seen: Record<string, number> = {};
  for (const p of PEOPLE) for (const plan of ['trial', 'trialStop', 'paidStop', 'free'] as const) for (let seed = 1; seed <= Number(process.env.SEEDS ?? 2); seed++) {
    const { hits, notices, over } = run(p, plan, seed * 7919);
    fourth += over;
    assert.equal(over, 0, p.name);
    const by = new Map<string, Hit[]>();
    for (const h of hits) { by.set(h.day, [...(by.get(h.day) ?? []), h]); seen[h.what] = (seen[h.what] ?? 0) + 1; }
    for (const [day, list] of by) {
      const tag = `${p.name} · ${plan} · ${seed} · ${day} · ${list.map((x) => x.what).join(' ')}`;
      days++; most = Math.max(most, list.length);
      const of = (s: NudgeSort) => list.filter((x) => x.sort === s).length;
      assert.ok(list.length <= DAY_ALL, tag);
      assert.ok(of('cheer') <= 1, tag);
      // 축하가 뜬 뒤에 권하지 않는다(권한 뒤의 축하는 된다). 결제 이야기가 있는 날에는 언제든 권하지 않는다
      const won = list.findIndex((x) => x.sort === 'cheer');
      assert.ok(won < 0 || !list.slice(won).some((x) => x.sort === 'offer'), tag);
      assert.ok(!(of('offer') && of('money')), tag);
      assert.ok(!(of('money') && of('cheer')), tag);
      if (notices.includes(day)) assert.equal(of('cheer') + of('offer'), 0, tag);
      if (p.noFood) assert.equal(of('cheer') + of('offer'), 0, tag);
    }
    const offers = hits.filter((h) => h.sort === 'offer').map((h) => h.at);
    offers.forEach((a, i) => { if (i) assert.ok(a - offers[i - 1] >= (i >= 3 ? 30 : 7) * DAY); });
    for (const once of ['soon', 'ended', 'paid', 'week']) assert.ok(hits.filter((h) => h.what === once).length <= 1, once);
  }
  assert.equal(most, DAY_ALL);
  // 정말 떠 보기는 했나
  for (const k of ['soon', 'ended', 'paid', 'week', 'offer', 'doneRun', 'months']) assert.ok(seen[k] > 0, k);
  if (process.env.SHOW) console.log(days, most, fourth, seen.offer, seen.week, seen.paid, seen.soon);
});

/** 1년 동안의 진행률 모양 넷. 체중은 날마다 흔들리니 진행률도 ±2 흔들린다 */
const wave = (d: number) => Math.round(2 * Math.sin(d * 1.7) * Math.cos(d * 0.6));
const YEAR = 364;
const SHAPES: Record<string, (d: number) => number> = {
  '1년에 100%': (d) => Math.max(0, Math.round((d / YEAR) * 100) + wave(d)),
  '1년에 60%': (d) => Math.max(0, Math.round((d / YEAR) * 60) + wave(d)),
  '처음에 빠르고 뒤에 느림': (d) => Math.max(0, Math.round(Math.sqrt(d / YEAR) * 95) + wave(d)),
  '석 달 멈췄다 다시': (d) => Math.max(0, Math.round((d < 120 ? d / 3 : d < 210 ? 40 : 40 + (d - 210) / 3)) + wave(d)),
};
test('52주 : 진행률이 오르는 동안 응원 사이가 길게 비지 않고, 같은 단계를 두 번 축하하지 않는다', () => {
  const rows: string[] = [];
  for (const [shape, pctAt] of Object.entries(SHAPES)) {
    const gaps: number[] = []; let n = 0, tens = 0, runs = 0;
    for (const who of PEOPLE.filter((x) => !x.noFood)) for (let seed = 1; seed <= Number(process.env.SEEDS ?? 1); seed++) {
      const p: Person = { ...who, pro: true, away: undefined, pain: undefined, total: 0, joined: 0, pct: 0, days: YEAR, pctAt };
      const { hits } = run(p, 'trial', seed * 7919);
      const mine = hits.filter((h) => /^pct/.test(h.what));
      const stages = mine.map((h) => h.what).filter((x) => /^pct\d/.test(x));
      assert.equal(new Set(stages).size, stages.length, `${shape} · ${p.name} · 두 번 축하`);
      assert.deepEqual([...stages].sort(), stages, `${shape} · ${p.name} · 거꾸로`);
      const by = new Map<string, number>(); for (const h of hits) if (h.sort === 'cheer') by.set(h.day, (by.get(h.day) ?? 0) + 1);
      assert.ok(Math.max(0, ...by.values()) <= 1, '축하는 하루 하나');
      const at = [local(0), ...mine.map((h) => h.at)].map((x) => (x - local(0)) / DAY);
      const last = Array.from({ length: YEAR }, (_, d) => d).find((d) => pctAt(d) >= 100) ?? YEAR;
      gaps.push(...at.map((x, i) => (at[i + 1] ?? Math.max(x, last)) - x)); n += mine.length; tens += stages.length; runs++;
    }
    gaps.sort((a, b) => a - b);
    rows.push(`${shape} : 한 사람 ${(n / runs).toFixed(1)}번(10%대 ${(tens / runs).toFixed(1)}) · 사이 가운데 ${gaps[gaps.length >> 1].toFixed(0)}일 · 가장 긴 ${gaps[gaps.length - 1].toFixed(0)}일`);
    if (process.env.SHOW) console.log(rows[rows.length - 1]);
    if (shape === '1년에 100%') assert.ok(gaps[gaps.length - 1] <= 31, rows[rows.length - 1]);
  }
});
