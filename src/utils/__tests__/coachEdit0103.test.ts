/** 코치에게 말한 대로 루틴에 반영 · 기한을 정한 루틴 · 회원 한 명에게 더 준 횟수(2027-01-03) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backPlan, canUndo, doneOf, draftEdit, editOf, findEx, undoEdit, type CoachEdit, type EditCtx, type EditRow } from '../coachEdit';
import { buildLocalPlan, normalizePlan } from '../planner';
import { fillAuto, tuneSets, volumeCtx } from '../volume';
import { daySets, prescription } from '../prescription';
import { ALL_EX, exById } from '../../data/exercises';
import { grantOf } from '../../../functions/src/subPure';
import type { Plan, UserProfile } from '../../types';

const P = { sex: 'male', age: '27', height: '176', weight: '78', food: 'home', allergy: '', env: 'gym', level: 2, goal: 'muscle', days: 3 } as UserProfile;
const V = volumeCtx(P);
const plan: Plan = tuneSets(buildLocalPlan(P), V);
const TODAY = '2027-01-03';
const ctx = (o: Partial<EditCtx> = {}): EditCtx => ({ plan, level: 2, today: TODAY, fill: (p) => fillAuto(p, V), build: (days) => tuneSets(buildLocalPlan({ ...P, ...(days ? { days: days as 3 } : {}) }), V), ...o });
const row = (o: Partial<EditRow>): EditRow => ({ day: null, op: 'set', ex: '', to: null, sets: null, kg: null, reps: null, ...o });
const change = (...rows: EditRow[]): CoachEdit => ({ kind: 'change', until: null, days: null, rows });
const D0 = plan.days[0];
const lift = D0.ids.map((id) => exById(id)!).find((e) => e.eq.includes('bb'))!;
const spare = ALL_EX.find((e) => e.part === 'back' && !plan.days.some((d) => d.ids.includes(e.id)) && !/\(/.test(e.n))!;
const setsAt = (p: Plan, i: number, id: string) => prescription(exById(id)!, 2, daySets(p.days[i])).sets;

const N = setsAt(plan, 0, lift.id) === 4 ? 5 : 4;

test('세트 · 무게 · 횟수를 말한 대로, 그 종목만 바꾼다', () => {
  const d = draftEdit(change(row({ day: D0.name, ex: lift.n, sets: N, kg: 62.5, reps: 8 })), ctx())!;
  assert.equal(d.lines.length, 1);
  assert.deepEqual(d.lines[0].sets, [setsAt(plan, 0, lift.id), N]);
  assert.equal(setsAt(d.plan, 0, lift.id), N);
  assert.deepEqual(d.plan.days[0].aim?.[lift.id], { w: 62.5, r: 8, at: TODAY });
  for (const id of D0.ids.filter((x) => x !== lift.id)) assert.equal(setsAt(d.plan, 0, id), setsAt(plan, 0, id), id);
  assert.deepEqual(d.plan.days.slice(1), plan.days.slice(1));
});

test('날을 잘못 적어도 그 종목이 있는 날에, 없는 날에 더하지 않는다', () => {
  const d = draftEdit(change(row({ day: '없는 날', ex: lift.n, sets: N })), ctx())!;
  assert.ok(d.lines.length >= 1 && d.lines.every((l) => l.id === lift.id));
  assert.deepEqual(draftEdit(change(row({ day: '없는 날', op: 'add', ex: spare.n })), ctx())!.lines, []);
});

test('넣기 · 빼기 · 바꾸기 — 새로 넣은 종목의 세트 수도 이 회원에게 맞춘다', () => {
  const add = draftEdit(change(row({ day: D0.name, op: 'add', ex: spare.n })), ctx())!;
  assert.ok(add.plan.days[0].ids.includes(spare.id));
  assert.ok(add.lines[0].sets![1] >= 2 && add.lines[0].sets![1] === setsAt(add.plan, 0, spare.id));
  const drop = draftEdit(change(row({ day: D0.name, op: 'drop', ex: lift.n })), ctx())!;
  assert.ok(!drop.plan.days[0].ids.includes(lift.id));
  const swap = draftEdit(change(row({ day: D0.name, op: 'swap', ex: lift.n, to: spare.n, sets: 4 })), ctx())!;
  assert.ok(swap.plan.days[0].ids.includes(spare.id) && !swap.plan.days[0].ids.includes(lift.id));
  assert.equal(setsAt(swap.plan, 0, spare.id), 4);
});

test('앱에 없는 운동은 넣지 않고 무엇이 없는지 남긴다. 비슷한 것으로 고르면 그렇다고 알린다', () => {
  const d = draftEdit(change(row({ day: D0.name, op: 'add', ex: 'ㅋㅋㅋ' })), ctx())!;
  assert.deepEqual([d.lines.length, d.missing, d.same], [0, ['ㅋㅋㅋ'], false]);
  const f = findEx('수건 로우 머신');
  if (f) assert.ok(exById(f.id)!.eq.includes('bw'), '수건이라고 했는데 기구가 있어야 하는 종목을 고르지 않는다');
  // 이미 그렇게 되어 있으면
  assert.equal(draftEdit(change(row({ day: D0.name, ex: lift.n, sets: setsAt(plan, 0, lift.id) })), ctx())!.same, true);
});

test('기한을 정한 루틴은 하던 루틴을 간직하고, 저장했다 읽어도 돌아갈 수 있다', () => {
  const home = ['푸시업', '맨몸 스쿼트'].map((n) => row({ day: '홈트', op: 'add', ex: n, sets: 4 }));
  const d = draftEdit({ kind: 'new', until: '2027-01-10', days: null, rows: home }, ctx())!;
  assert.equal(d.until, '2027-01-10');
  assert.equal(d.plan.days.length, 1);
  const saved = normalizePlan(JSON.parse(JSON.stringify(d.plan)))!;
  assert.equal(saved.days[0].back?.until, '2027-01-10');
  const old = backPlan(saved)!;
  assert.deepEqual(old.days.map((x) => x.ids), plan.days.map((x) => x.ids));
  assert.deepEqual(old.days.map((x) => x.auto), plan.days.map((x) => x.auto));
  // 임시 루틴 위에 또 임시 루틴을 얹어도 맨 처음 루틴으로 돌아간다
  const twice = draftEdit({ kind: 'new', until: '2027-01-12', days: null, rows: [home[0]] }, ctx({ plan: saved }))!;
  assert.deepEqual(backPlan(twice.plan)!.days.map((x) => x.ids), plan.days.map((x) => x.ids));
  // 지난 날짜는 기한으로 치지 않는다
  assert.equal(draftEdit({ kind: 'new', until: '2026-12-31', days: null, rows: home }, ctx())!.until, null);
});

test("지금 있는 날에만 넣는 '새 루틴'은 더하기로 본다 — 한 종목짜리 루틴으로 갈아 끼우지 않는다", () => {
  const d = draftEdit({ kind: 'new', until: null, days: null, rows: [row({ day: D0.name, op: 'add', ex: spare.n })] }, ctx())!;
  assert.equal(d.kind, 'change');
  assert.equal(d.plan.days.length, plan.days.length);
});

test('일수를 바꿔 새로 짜기', () => {
  const d = draftEdit({ kind: 'build', until: null, days: 4, rows: [] }, ctx())!;
  assert.equal(d.plan.days.length, 4);
  assert.deepEqual(backPlan(d.plan)!.days.map((x) => x.ids), plan.days.map((x) => x.ids));
});

test('되돌리기 — 반영한 그대로일 때만. 손으로 더 고쳤으면 그것을 지우지 않는다', () => {
  const d = draftEdit(change(row({ day: D0.name, ex: lift.n, sets: N })), ctx())!;
  const done = doneOf(d, plan, 1);
  assert.equal(canUndo(d.plan, done), true);
  assert.deepEqual(undoEdit(d.plan, done).days, plan.days);
  const more: Plan = { ...d.plan, days: d.plan.days.map((x, i) => (i ? x : { ...x, sets: { ...x.sets, [lift.id]: 6 } })) };
  assert.equal(canUndo(more, done), false);
  assert.equal(undoEdit(more, done), more);
  const b = draftEdit({ kind: 'build', until: null, days: 4, rows: [] }, ctx())!;
  assert.deepEqual(undoEdit(b.plan, doneOf(b, plan, 1)).days.map((x) => x.ids), plan.days.map((x) => x.ids));
});

test('서버 답의 이상한 칸은 버린다', () => {
  for (const x of [null, 3, {}, { kind: 'change', rows: [] }, { kind: 'change', rows: [{ op: 'boom', ex: 'x' }, { op: 'set' }] }]) assert.equal(editOf(x), null);
  const e = editOf({ kind: 'change', until: '내일', rows: [{ op: 'set', ex: '벤치프레스', sets: 99, kg: -3, reps: '8' }] })!;
  assert.deepEqual([e.until, e.rows[0].sets, e.rows[0].kg, e.rows[0].reps], [null, null, null, null]);
});

test('화면: 누르기 전에는 바뀌지 않고, 기한이 있는 루틴은 오늘 · 운동 탭에서 돌아갈 수 있다', () => {
  const chat = readFileSync('app/tabs/coach.tsx', 'utf8');
  assert.match(chat, /item\.edit \? <CoachEdit msg=\{item\} \/>/);
  assert.match(chat, /plan \? weekVolume\(plan, volumeNow\(\)\) : \[\]/);
  const card = readFileSync('src/components/CoachEdit.tsx', 'utf8');
  assert.match(card, /onPress=\{\(\) => void run\(\(\) => applyEdit\(uid, msg, d\)\)\}/);
  assert.match(readFileSync('app/tabs/home.tsx', 'utf8'), /<BackPlan where="home" \/>/);
  assert.match(readFileSync('app/tabs/plan.tsx', 'utf8'), /<BackPlan where="plan" \/>/);
});

test('한 회원에게 더 준 횟수 — 그날까지만, 이상한 값은 없는 것으로', () => {
  assert.equal(grantOf({ coach: 100, until: '2027-04-05' }, '2027-04-05'), 100);
  assert.equal(grantOf({ coach: 100, until: '2027-04-05' }, '2027-04-06'), null);
  for (const x of [undefined, null, {}, { coach: 9999, until: '2027-04-05' }, { coach: '100', until: '2027-04-05' }, { coach: 100 }, { coach: 100, until: '4월' }]) assert.equal(grantOf(x, '2027-01-03'), null);
});
