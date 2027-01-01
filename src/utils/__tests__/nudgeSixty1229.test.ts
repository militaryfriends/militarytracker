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
import { closeDue, CLOSE_LEAST, shakeDue } from '../yearScenes';
import { firstScene, yearLive, type YearSaved } from '../year2027';
import { live, PEOPLE, wrong, type Hook, type Person } from './coachDailySim';

const DAY = 86_400_000;
const FROM = '2026-12-28';
const local = (d: number, h = 0, from = FROM) => { const x = new Date(`${from}T00:00:00`); x.setDate(x.getDate() + d); x.setHours(h); return x.getTime(); };
type Plan = 'trial' | 'trialStop' | 'paidStop' | 'free';
/** 가입한 날 · 무료를 며칠째에 시작하나 · 대기자 3개월인가 · 새해 장면까지 */
interface World { from: string; startDay: number; wait: boolean; year: boolean }
const OLD: World = { from: FROM, startDay: 3, wait: false, year: false };
/** 3일째에(시각은 사람마다 다르다) 14일 무료를 시작한 사람. trialStop 은 무료 8일째, paidStop 은 결제 뒤 해지. free 는 구독이 없다 */
function subOf(plan: Plan, now: number, hour: number, w: World = OLD): Subscription {
  const start = local(w.startDay, hour, w.from);
  const m3 = new Date(start); m3.setMonth(m3.getMonth() + 3);
  const end = w.wait ? m3.getTime() : start + 14 * DAY;
  const of = (o: object) => normalizeSub({ tier: 'pro', source: 'ios', productId: 'mt_pro_monthly', ...(w.wait ? { waitlist: 'claimed', waitlistDays: 90 } : {}), ...o });
  if (plan === 'free' || now < start) return normalizeSub(null);
  if (now < end) return of({ status: plan === 'trialStop' && now > start + 8 * DAY ? 'canceled' : 'trial', expiresAt: new Date(end).toISOString() });
  if (plan === 'trialStop') return of({ status: 'expired', expiresAt: new Date(end).toISOString() });
  let pay = end; while (pay <= now) pay += 30 * DAY;
  const stop = end + 30 * DAY;
  if (plan === 'paidStop' && now >= stop) return of({ status: 'expired', expiresAt: new Date(stop).toISOString() });
  return of({ status: plan === 'paidStop' && now > end + 12 * DAY ? 'canceled' : 'active', expiresAt: new Date(pay).toISOString() });
}
interface Hit { day: string; at: number; sort: NudgeSort; what: string }
interface Ran { hits: Hit[]; notices: string[]; over: number; opens: number[]; talks: ReturnType<typeof live>['shown'] }
function run(p: Person, plan: Plan, seed: number, w: World = OLD): Ran {
  const subAt = (pl: Plan, now: number, h: number) => subOf(pl, now, h, w);
  const opens: number[] = [];
  let year: YearSaved = {};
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
    open({ at, tab, autos, date, hour: clock, did, f, rest }) {
      const now = real(at), sub = subAt(plan, now, hour), start = trialStart(sub);
      if (sub.status === 'trial') saved.trialEnd = sub.expiresAt!;
      // 오늘 정말 울리는 알림만. 해지하면 걸어 둔 무료 알림은 다시 짜인다
      const from = new Date(`${careDay(now)}T04:00:00`).getTime();
      if (subNotices(sub, from).some((x) => x.at.getTime() < from + DAY)) notices.add(careDay(now));
      const keep = moneyComing({ now, from, to: from + DAY, sub, saved }) ? 1 : 0;
      if (tab !== 'home') return { shown: 0, hold: false, keep };
      opens.push(now);
      // 새해 장면이 돈 안내보다 먼저 보려고 하는 나쁜 차례로 둔다 : 장부만으로 막혀야 한다(components/year/YearOpen.tsx dueOf 와 같은 차례)
      if (w.year && yearLive(date) && !p.noFood) {
        const first = firstScene({ today: date, joined: w.from, saved: year, young: false, careful: false, body: true });
        const close = first ? null : closeDue({ today: date, joined: w.from, closed: year.closed ?? {} });
        const shut = !!close && (close.to < date || f.done || clock >= 20) && did.filter((x) => x >= close.from && x <= close.to).length >= CLOSE_LEAST;
        const lastLog = [...did, ...(rest ? [rest.back] : [])].reduce<string | null>((a, d) => (!a || d > a ? d : a), null);
        const shake = !first && !close && shakeDue({ today: date, saved: year, careful: false, doneToday: f.done, lastLog, days: p.goal, offDay: f.offDay });
        if ((first || shut || shake) && !gate('cheer', now, autos)) {
          // 첫 장면은 두 몸에서 다짐으로 이어지는 한 번이다
          year = first ? { ...year, open: date, asked: date, vow: { on: date, pick: 'shirt' } } : shut ? { ...year, closed: { ...year.closed, [close!.tag]: date } } : { ...year, shake: date };
          say(now, shut ? 'cheer' : 'talk', first ? 'yearFirst' : shut ? `yearClose ${close!.tag}` : 'yearShake');
          return { shown: 1, hold: true, keep };
        }
      }
      gate('talk', now, autos);
      const note = onceNote({ now, sub, saved, arrived: null, leave: !gate('offer', now, autos) });
      if ((note || paidNote({ now, sub, saved })) && autos >= DAY_ALL) over++;
      if (note) { saved[note.kind] = note.tag; say(now, note.kind === 'left' ? 'offer' : 'money', note.kind); return { shown: 1, hold: true, keep: 0 }; }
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
  const { shown } = live(p, seed, w.from, hook);
  return { hits, notices: [...notices], over, opens, talks: shown };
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
    const offers = hits.filter((h) => h.what === 'offer').map((h) => h.at);
    offers.forEach((a, i) => { if (i) assert.ok(a - offers[i - 1] >= (i >= 3 ? 30 : 7) * DAY); });
    for (const once of ['soon', 'ended', 'paid', 'week', 'left']) assert.ok(hits.filter((h) => h.what === once).length <= 1, once);
  }
  assert.equal(most, DAY_ALL);
  // 정말 떠 보기는 했나
  for (const k of ['soon', 'ended', 'paid', 'week', 'left', 'offer', 'doneRun', 'months']) assert.ok(seen[k] > 0, k);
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

const ON: Record<number, readonly number[]> = { 2: [2, 5], 3: [1, 3, 5], 5: [1, 2, 3, 4, 5] };
test('새해 장면과 케어 말까지 : 가입한 날 셋 × 무료 둘 × 주 2 · 3 · 5일', () => {
  const seen: Record<string, number> = {}; const table: string[] = []; const odd = new Map<string, string>();
  for (const from of ['2026-12-30', '2027-01-01', '2027-01-10']) for (const wait of [false, true]) for (const goal of [2, 3, 5]) {
    let days = 0, most = 0, fourth = 0, late = 0, asked = 0, soonMiss = 0, runs = 0, closeMiss = 0;
    for (const base of [PEOPLE[0], PEOPLE[1], PEOPLE[3], PEOPLE[7]]) for (const plan of ['trial', 'trialStop'] as const) for (let seed = 1; seed <= Number(process.env.SEEDS ?? 1); seed++) {
      const w: World = { from, startDay: 0, wait, year: true };
      const p: Person = { ...base, goal, on: ON[goal], pro: true, total: seed % 2 ? 0 : 20, joined: 0, pct: 0, days: wait ? 120 : 60, care: true, pain: [10, 24], restAt: 30 };
      const { hits, notices, over, opens, talks } = run(p, plan, seed * 7919, w);
      const tag = (day: string, list: Hit[]) => `${from} · ${wait ? '대기자' : '14일'} · 주 ${goal} · ${p.name} · ${plan} · ${seed} · ${day} · ${list.map((x) => x.what).join(' ')}`;
      runs++; fourth += over;
      const by = new Map<string, Hit[]>();
      for (const h of hits) { by.set(h.day, [...(by.get(h.day) ?? []), h]); const k = h.what.split(' ')[0]; seen[k] = (seen[k] ?? 0) + 1; }
      for (const [day, list] of by) {
        days++; most = Math.max(most, list.length);
        const of = (s: NudgeSort) => list.filter((x) => x.sort === s).length;
        const scene = list.filter((x) => x.what.startsWith('year')).length;
        assert.ok(list.length <= DAY_ALL, tag(day, list));
        assert.ok(of('cheer') <= 1 && scene <= 1, tag(day, list));
        assert.ok(!(of('money') && (of('cheer') || of('offer') || scene)), tag(day, list));
        if (notices.includes(day)) assert.equal(of('cheer') + of('offer') + scene, 0, tag(day, list));
      }
      // 돈 안내 : 그 기간에 오늘 탭을 한 번이라도 봤으면 반드시, 그 기간의 첫 방문에 떴나
      const start = local(0, [10, 15, 20, 13][(seed * 7919) % 4], from), m3 = new Date(start); m3.setMonth(m3.getMonth() + 3);
      const end = wait ? m3.getTime() : start + 14 * DAY;
      if (plan === 'trial') {
        const could = opens.find((x) => x >= end - 3 * DAY && x < end - DAY);
        const soon = hits.find((h) => h.what === 'soon');
        if (could !== undefined) { asked++; if (!soon) soonMiss++; else if (soon.at - could > 60_000) late++; }
      }
      for (const m of ['2027-01', '2027-02', '2027-03']) if (hits.some((h) => h.day > `${m}-31`) && !hits.some((h) => h.what === `yearClose ${m}` || (m === '2027-01' && h.what === 'yearClose first'))) closeMiss++;
      for (const x of talks) {
        // 아픈 곳을 묻는 말(hurtOff · hurtDay)은 부추기는 말이 아니다
        const bad = wrong(x).filter((y) => !(/^hurt/.test(x.talk.id) && /부추김|권함/.test(y)));
        if (bad.length) odd.set(`${x.talk.id} · ${bad.join(' ')}`, `${x.date} ${x.hour}시 ${x.text}`);
      }
      for (const once of ['yearFirst', 'yearShake', 'soon', 'paid', 'ended']) assert.ok(hits.filter((h) => h.what === once).length <= 1, once);
      assert.ok(hits.some((h) => h.what === 'yearFirst'), '첫 장면');
    }
    assert.equal(soonMiss + late + fourth, 0, `${from} ${wait} ${goal}`);
    table.push(`${from} · ${wait ? '대기자 3개월' : '14일 무료'} · 주 ${goal}일 : ${runs}명 ${days}일, 하루 최대 ${most}, 네 번째 ${fourth}, 끝나기 전 안내 ${asked - soonMiss}/${asked}(늦음 ${late}), 못 닫은 달 ${closeMiss}`);
  }
  if (process.env.SHOW) console.log(table.join('\n') + '\n' + JSON.stringify(seen));
  assert.deepEqual([...odd], []);
  for (const k of ['yearFirst', 'yearShake', 'yearClose', 'hurtOff', 'hurtDay', 'heavyNext', 'tried', 'resting', 'restBack', 'y27Gap', 'y27Week', 'soon', 'paid', 'ended']) assert.ok(seen[k] > 0, `${k} 가 한 번도 안 떴다`);
});
