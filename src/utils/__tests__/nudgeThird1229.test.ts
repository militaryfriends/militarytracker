/** 구독 넛지 3차(12/29) : 월 결산 · 이 몸 유지하기 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { BodyInput, BodyProject, WeightRecord, WorkoutLog } from '../../types';
import { weekGain } from '../../components/body/progress';
import { analyzeBody } from '../bodyAnalysis';
import { keepPlan } from '../keepPlan';
import { monthBefore, monthCard, type MonthIn } from '../monthCard';
import { normalizeSub } from '../subscription';

const read = (p: string) => readFileSync(p, 'utf8');
const DAY = 86_400_000;
const NOW = new Date('2027-02-27T19:00:00').getTime();
const PAY = new Date('2027-03-01T10:00:00').getTime();
const log = (ago: number, id: string, kg: number, sets = 3): WorkoutLog => ({
  id: `l${ago}-${id}`, userId: 'me', date: new Date(NOW - ago * DAY).toISOString().slice(0, 10), createdAt: new Date(NOW - ago * DAY).toISOString(),
  exercises: [{ id, sets, reps: sets * 10, best: { w: kg, r: 10 } }],
}) as unknown as WorkoutLog;
const base = (o: Partial<MonthIn> = {}, sub: object = {}): MonthIn => ({
  now: NOW, uid: 'me', keep: 60, project: null, checkins: [], weights: [],
  logs: [log(40, 'bench', 60), log(20, 'bench', 60), log(15, 'bench', 65), log(10, 'bench', 65), log(5, 'bench', 70)],
  sub: normalizeSub({ tier: 'pro', status: 'active', source: 'ios', productId: 'mt_pro_monthly', expiresAt: new Date(PAY).toISOString(), ...sub }), ...o,
});

test('결제일 사흘 전부터, 한 달 동안 한 것만 센다', () => {
  const c = monthCard(base())!;
  assert.deepEqual([c.workouts, c.records, c.part, c.gain], [4, 1, 'chest', 0]);
  assert.equal(new Date(c.from).getDate(), 1);
  assert.equal(monthCard(base({ now: PAY - 3.1 * DAY })), null);
  assert.equal(monthCard(base({ now: PAY + 1 })), null);
});
test('거의 안 쓴 달 · 무료 · 해지한 사람 · 연간 · 이미 본 달에는 없다. 기록을 다 모를 때도 말하지 않는다', () => {
  assert.equal(monthCard(base({ logs: [log(20, 'bench', 60), log(15, 'bench', 60), log(5, 'bench', 60)] })), null);
  for (const s of [{ status: 'trial' }, { status: 'canceled' }, { productId: 'mt_max_yearly' }, { source: 'admin' }]) assert.equal(monthCard(base({}, s)), null, JSON.stringify(s));
  assert.equal(monthCard(base({ seen: new Date(PAY).toISOString() })), null);
  assert.ok(monthCard(base({ seen: new Date(monthBefore(PAY)).toISOString() })));
  assert.equal(monthCard(base({ keep: 4, logs: base().logs.slice(1) })), null);
});
test('한 달 전 : 31일은 짧은 달의 마지막 날로', () => {
  assert.equal(new Date(monthBefore(new Date('2027-03-31T10:00:00').getTime())).getDate(), 28);
  assert.equal(new Date(monthBefore(new Date('2027-01-15T10:00:00').getTime())).getMonth(), 11);
});
test('저절로 창을 띄우지 않고, 안 썼다는 말 · 아쉽다는 말이 없다', () => {
  const s = read('src/components/MonthCard.tsx');
  assert.match(s, /onPress=\{\(\) => \{ void markOnce\(uid, \{ month: card\.tag \}\); wroteNow\('money', true\); setOpen\(card\)/);
  assert.match(s, /carefulNow\(\)/);
  assert.doesNotMatch(s.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), /아쉽|못 하|안 하|할인|—/);
});

const input = { sex: 'male', age: 30, heightCm: 175, weightKg: 80, days: 5, level: 2, env: 'gym', food: 'out' } as unknown as BodyInput;
const project = (i: BodyInput, monthsAgo: number): BodyProject => {
  const a = analyzeBody(i);
  const c = a.projects[0];
  return { ...c, userId: 'me', status: 'active', trackOffset: 0, trackHistory: [], reachedAt: null, cutDoneAt: null, input: a.input, baseline: a.comp, startedAt: new Date(Date.now() - monthsAgo * 30.44 * DAY).toISOString() } as unknown as BodyProject;
};
test('유지 숫자 : 줄이면 덜 먹고, 60세부터는 줄이라고 하지 않는다. 식단 탭이 아직 계획대로면 같은 숫자라고 하지 않는다', () => {
  const p = project(input, 0);
  const now = { weightKg: 75, nffmi: p.baseline.nffmi };
  const k = keepPlan(p, now, { kcal: 1900, protein: 150 });
  assert.equal(k.same, false);
  assert.ok(k.kcal > 1900 && k.less !== null && k.less < k.kcal && k.ease);
  const old = keepPlan(project({ ...input, age: 63 }, 0), now, null);
  assert.deepEqual([old.ease, old.less], [false, null]);
  assert.equal(keepPlan(project({ ...input, days: 3 }, 0), now, null).less, null);
});
test('고른 것은 이 기기에만, 다음 몸으로 가는 길은 남는다', () => {
  assert.doesNotMatch(read('src/stores/keepBody.ts'), /setDoc|httpsCallable|firebase/);
  const s = read('app/project/keep.tsx');
  assert.match(s, /다음 몸 고르기/);
  assert.match(s, /<SourcesLink/);
});
test('오늘 탭의 +% : 지난주보다 오른 만큼만. 그대로 · 내려감 · 시작한 지 일주일 안이면 0', () => {
  const at0 = Date.now();
  const p = project({ ...input }, 2);
  const w = (ago: number, kg: number) => { const at = new Date(at0 - ago * 86_400_000).toISOString(); return { id: String(ago), userId: 'me', kg, date: at.slice(0, 10), createdAt: at, src: 'manual' } as WeightRecord; };
  const from = p.input.weightKg; const to = p.end.weightKg; const step = (x: number) => from + (to - from) * x;
  const was = [w(20, step(0.2)), w(16, step(0.2)), w(12, step(0.2))];
  assert.equal(weekGain(p, [], was, at0), 0);
  assert.ok(weekGain(p, [], [...was, w(3, step(0.5)), w(2, step(0.5)), w(1, step(0.5)), w(0.5, step(0.5))], at0) > 0);
  assert.equal(weekGain(p, [], [...was, w(3, step(0)), w(2, step(0)), w(1, step(0)), w(0.5, step(0))], at0), 0);
  assert.equal(weekGain({ ...p, startedAt: new Date(at0 - 5 * 86_400_000).toISOString() }, [], [w(1, step(0.5))], at0), 0);
  // 화면 : 조심할 회원과 다 온 회원에게는 붙이지 않는다
  assert.match(read('src/components/body/HomeHero.tsx'), /up: n\.reached \|\| carefulNow\(\) \? 0 : weekGain\(project, checkins, weights\)/);
});
