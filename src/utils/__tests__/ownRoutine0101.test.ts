/** 루틴 직접 만들기(2027-01-01) : 쓰던 것 읽기 · 날 수 · 이름 · 플랜으로 바꾸기 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { addEx, autoName, dayNames, dropEx, emptyDays, emptyDraft, hasAny, isOwn, OWN_REASON, ownPlan, readDraft, setCount, setName, type OwnDraft } from '../ownRoutine';
import { addExercise, MAX_DAY_EX } from '../planAddons';
import { normalizePlan } from '../planner';
import { EX } from '../../data/exercises';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const fill = (d: OwnDraft, ...days: string[][]): OwnDraft => days.reduce((x, ids, i) => ids.reduce((y, id) => addEx(y, i, id), x), d);

test('날 수를 줄였다 늘려도 넣어 둔 종목이 남는다', () => {
  let d = fill(emptyDraft(3), ['bench'], ['latpull'], ['backsquat']);
  d = setCount(d, 1);
  assert.equal(ownPlan(d)!.days.length, 1);
  d = setCount(d, 3);
  assert.deepEqual(ownPlan(d)!.days.map((x) => x.ids), [['bench'], ['latpull'], ['backsquat']]);
  for (const [n, want] of [[0, 1], [9, 7], [NaN, 3], [4, 4]] as const) { assert.equal(emptyDraft(n).n, want); assert.equal(setCount(d, n).n, want); }
});

test('빈 날이 있으면 쓸 수 없고 어느 날인지 안다. 같은 종목은 두 번 들어가지 않는다', () => {
  let d = fill(emptyDraft(3), ['bench', 'bench'], [], ['backsquat']);
  assert.deepEqual(emptyDays(d), [1]);
  assert.equal(ownPlan(d), null);
  assert.deepEqual(d.days[0].ids, ['bench']);
  d = dropEx(d, 0, 'bench');
  assert.deepEqual(emptyDays(d), [0, 1]);
  assert.equal(hasAny(d), true);
  assert.equal(hasAny(emptyDraft()), false);
});

test('이름: 안 적으면 많이 하는 부위로, 같은 이름은 뒤에 B를 붙인다', () => {
  let d = fill(emptyDraft(4), ['bench', 'incdbpress', 'pushdown'], ['latpull', 'bbrow', 'bbcurl'], ['bench', 'pushdown'], ['backsquat']);
  assert.deepEqual(dayNames(d), ['가슴 · 삼두', '등 · 이두', '가슴 · 삼두 B', '하체']);
  d = setName(d, 3, '  스쿼트 하는 날  ');
  assert.equal(dayNames(d)[3], '스쿼트 하는 날');
  assert.equal(setName(d, 3, '가'.repeat(60)).days[3].name.length, 24);
  assert.equal(autoName({ name: '', ids: [] }, 2), '3일차');
});

test('플랜: 규칙이 받는 모양이고, 앱이 다시 읽어도 · 편집해도 직접 만든 것으로 남는다', () => {
  const p = ownPlan(fill(emptyDraft(2), ['bench', 'latpull'], ['backsquat']))!;
  const rule = read('firestore.rules');
  assert.match(rule, /d\.planSrc in \['AI', 'LOCAL', 'PRESET'\]/);
  assert.ok(['AI', 'LOCAL', 'PRESET'].includes(p.planSrc));
  assert.deepEqual(Object.keys(p).sort(), ['days', 'planReason', 'planSrc', 'routineId']);
  const back = normalizePlan(JSON.parse(JSON.stringify(p)))!;
  assert.deepEqual(back.days.map((x) => [x.name, x.ids]), p.days.map((x) => [x.name, x.ids]));
  assert.ok(isOwn(back) && isOwn(addExercise(back, 0, 'latraise')));
  assert.equal(isOwn({ planReason: '자동', routineId: null }), false);
  assert.equal(isOwn({ planReason: OWN_REASON, routineId: 'ppl' }), false);
  assert.match(read('app/tabs/plan.tsx'), /isOwn\(plan\) \? OWN_REASON/);
});

test('쓰던 것: 모양이 다르거나 없어진 종목이 있어도 멈추지 않는다', () => {
  const d = fill(emptyDraft(3), ['bench'], ['latpull']);
  assert.deepEqual(readDraft(JSON.stringify(d)), d);
  for (const bad of [null, '', '{', '[]', '{"n":3}', '{"days":3}', 'null']) assert.equal(readDraft(bad), null, String(bad));
  const odd = readDraft(JSON.stringify({ n: 99, days: [{ ids: ['bench', 'bench', '없는종목', 3], name: 7 }, null, { ids: 'x' }] }))!;
  assert.equal(odd.n, 7);
  assert.equal(odd.days.length, 7);
  assert.deepEqual(odd.days[0], { name: '', ids: ['bench'] });
  const many = EX.slice(0, MAX_DAY_EX + 5).map((e) => e.id);
  assert.equal(readDraft(JSON.stringify({ n: 1, days: [{ ids: many }] }))!.days[0].ids.length, MAX_DAY_EX);
  assert.equal(fill(emptyDraft(1), many).days[0].ids.length, MAX_DAY_EX);
});

test('화면: 지금 플랜이 있으면 먼저 묻고, 운동 중에는 바꾸지 않고, 서버 플랜을 모르면 덮지 않는다', () => {
  const s = read('app/routine/new.tsx');
  const use = s.slice(s.indexOf('async function use()'), s.indexOf('function apply()'));
  const at = (x: string) => { const i = use.indexOf(x); assert.ok(i >= 0, x); return i; };
  assert.ok(at('.session)') < at('planKnown()') && at('planKnown()') < at("showAlert('플랜을 바꿀까요?'"));
  assert.match(s, /saveOwnDraft\(uid, null\)/);
  for (const f of ['app/tabs/plan.tsx', 'app/routine/index.tsx']) assert.match(read(f), /'\/routine\/new'/);
});
