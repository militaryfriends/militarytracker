import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alive, ASK_TWICE, DAY_ASKS, goneEx, hear, leftFoods, leftMove, markShown, nextAsk, NO_BOOK, normBook, noteCoachList, patchNote, shutAsk, type CoachBook, type HearCtx, type MealNote, type MoveNote, type Now } from '../coachBook';
import { onlyIds, onlyOf, withOnly } from '../todayOnly';
import { appMay, quietAfter } from '../coachAsk';
import { hearMove } from '../coachHearPlan';
import type { MealRecord, Plan, WorkoutLog } from '../../types';

const plan = { planSrc: 'local', days: [{ name: '가슴', focus: '', ids: ['bench', 'incdbpress', 'pushdown'] }, { name: '하체', focus: '', ids: ['squat', 'legpress', 'legcurl'] }] } as unknown as Plan;
const at = (d: string, h: number, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();
const D = '2026-12-29';
const c: HearCtx = { plan, today: 0, ids: plan.days[0].ids, place: 'gym', pain: [], show: (x) => x, allergy: '', weight: 73, have: new Set(['bb', 'db']) };
const now = (p: Partial<Now> = {}): Now => ({ uid: 'u', date: D, care: D, ms: at(D, 13), plan, today: 0, ids: plan.days[0].ids, done: false, doing: null, meals: [], allergy: '', have: c.have, env: 'gym', pain: [], weights: [], ...p });
const meal = (t: string, names: string[], h: number, date = D, userId = 'u') => ({ userId, date, t, createdAt: new Date(at(D, h)).toISOString(), items: names.map((n) => ({ n, q: 1, u: '인분', kcal: 100, p: 1 })), kcal: 100, p: 1, src: 'manual' }) as unknown as MealRecord;
const say = (b: CoachBook, q: string, h: number, m = 0) => hear(b, q, at(D, h, m), c).book;
const picked = (b: CoachBook, tab: 'diet' | 'plan' | 'home' | 'my', n = now()) => { const p = nextAsk(b, tab, n, []); return p && 'notes' in p ? p.notes : null; };

test('점심에 먹었다는 말 → 식단 탭에서만, 두 번까지, 나중에를 누르면 끝', () => {
  let b = say(NO_BOOK, '점심에 김치찌개랑 밥 먹었어', 13);
  assert.equal(picked(b, 'plan'), null);
  const p = nextAsk(b, 'diet', now(), []);
  assert.ok(p && 'notes' in p);
  const n = p.notes[0] as MealNote;
  assert.deepEqual([n.slot, n.date, n.foods.map((f) => f.n)], ['점심', D, ['김치찌개', '밥']]);
  for (let i = 0; i < ASK_TWICE; i++) { assert.ok(picked(b, 'diet')); b = markShown(b, p, D); }
  assert.equal(picked(b, 'diet'), null);
  assert.ok(alive(n, now()), '코치 탭에는 남는다');
  assert.equal(picked(shutAsk(say(NO_BOOK, '점심에 김치찌개랑 밥 먹었어', 13), p), 'diet'), null);
});
test('같은 말 두 번 · 이미 적은 끼니 · 다른 사람의 기록 · 자정 넘김', () => {
  let b = say(NO_BOOK, '점심에 김치찌개랑 밥 먹었어', 13);
  b = say(b, '점심에 김치찌개 먹었어', 13, 5);
  assert.equal(b.notes.length, 1);
  const n = b.notes[0] as MealNote;
  assert.deepEqual(leftFoods(n, now({ meals: [meal('점심', ['김치찌개'], 12)] })).map((f) => f.n), ['밥']);
  // '밥' 이라고 말하고 '공기밥' 으로 적었다 — 같은 것이다
  assert.deepEqual(leftFoods(n, now({ meals: [meal('점심', ['김치찌개', '공기밥'], 12)] })).map((f) => f.n), []);
  assert.equal(alive(n, now({ meals: [meal('점심', ['김치찌개', '밥'], 12)] })), false);
  assert.ok(alive(n, now({ meals: [meal('점심', ['김치찌개', '밥'], 12, D, '남')] })));
  // 말한 뒤에 그 끼니를 다른 이름으로 직접 적었다 — 저절로는 묻지 않는다
  assert.equal(picked(b, 'diet', now({ meals: [meal('점심', ['한식 정식'], 14)] })), null);
  // 자정이 지나도 그날 끼니로, 사흘 뒤에는 묻지 않는다
  assert.equal((picked(b, 'diet', now({ date: '2026-12-30', care: '2026-12-29' }))![0] as MealNote).date, D);
  assert.equal(picked(b, 'diet', now({ date: '2027-01-01', care: '2027-01-01' })), null);
});
test('고쳐 말하면 그 자리에서 고친다 · 담은 것은 다시 묻지 않는다', () => {
  let b = say(NO_BOOK, '점심에 김치찌개랑 밥 먹었어', 13);
  b = say(b, '김치찌개 아니고 된장찌개였어', 13, 3);
  assert.deepEqual((b.notes[0] as MealNote).foods.map((f) => f.n).sort(), ['된장찌개', '밥'].sort());
  b = patchNote(b, b.notes[0].id, { state: 'done', rec: 'x' });
  assert.equal(picked(b, 'diet'), null);
});
test('운동 — 오늘만 · 앞으로 · 하는 중 · 이미 그렇게 되어 있음', () => {
  let b = say(NO_BOOK, '플랭크 오늘 루틴에 추가해줘', 13);
  const n = b.notes[0] as MoveNote;
  assert.deepEqual(leftMove(n, now())!.where, ['today', 'plan']);
  assert.deepEqual(leftMove(n, now({ doing: ['bench'] }))!.where, ['now', 'plan']);
  assert.equal(leftMove(n, now({ care: '2026-12-30' })), null, '오늘이라고 한 말은 그날만');
  assert.equal(leftMove(n, now({ ids: ['bench', 'plank'] }))?.add.length ?? 0, 0);
  assert.equal(leftMove(n, now({ plan: { ...plan, routineId: 'new' } as Plan })), null, '루틴을 다시 짰다');
  assert.ok(picked(b, 'plan'));
  assert.equal(picked(b, 'plan', now({ doing: ['bench'] })), null, '운동 중에는 저절로 안 뜬다');
  b = say(NO_BOOK, '하체 날에 런지 추가해줘', 13);
  assert.deepEqual(leftMove(b.notes[0] as MoveNote, now())!.where, ['plan']);
  const l = noteCoachList(NO_BOOK, ['pushup', 'plank', 'squat', 'lunge'], at(D, 13), plan).note;
  assert.deepEqual(leftMove(l, now())!.where, ['only', 'today', 'plan']);
});
test('저절로 뜨는 창은 하루 상한, 날이 바뀌면 다시', () => {
  const b: CoachBook = { ...say(NO_BOOK, '점심에 라면 먹었어', 13), day: D, autos: DAY_ASKS };
  assert.equal(picked(b, 'diet'), null);
  assert.ok(picked(b, 'diet', now({ care: '2026-12-30', date: '2026-12-30' })));
  const hint = [{ key: 'back:1', tabs: ['plan'] as const, hint: true }];
  assert.ok(nextAsk(NO_BOOK, 'plan', now(), hint));
  assert.equal(nextAsk({ ...NO_BOOK, day: D, autos: 1, hints: 1 }, 'plan', now(), hint), null);
  assert.equal(nextAsk(shutAsk(NO_BOOK, { other: hint[0] }), 'plan', now(), hint), null);
  for (const x of [null, 3, 'x', { notes: 3 }, { notes: [null, { kind: 'meal' }], seen: 1 }]) assert.deepEqual(normBook(x).notes, []);
});
test('오늘만 바꾼 운동 — 루틴은 그대로, 날이 바뀌거나 운동을 끝내면 풀린다', () => {
  const src = { plan, logs: [] as WorkoutLog[], today: D };
  const a = withOnly(null, 0, { add: ['plank'], drop: ['pushdown'], swap: [['bench', 'dbbench']] }, src)!;
  assert.deepEqual(onlyIds(plan.days[0].ids, 0, onlyOf(a, src)), ['dbbench', 'incdbpress', 'plank']);
  assert.deepEqual(onlyIds(plan.days[1].ids, 1, onlyOf(a, src)), plan.days[1].ids);
  assert.equal(onlyOf(a, { ...src, today: '2026-12-30' }), null);
  assert.equal(onlyOf(a, { ...src, logs: [{ dayIdx: 0, createdAt: '2026-12-29T10:00:00Z' } as WorkoutLog] }), null);
  assert.equal(withOnly(withOnly(null, 0, { add: ['plank'] }, src), 0, { drop: ['plank'] }, src), null, '넣은 것을 빼면 없던 일');
  assert.deepEqual(onlyIds(['bench'], 0, { ...a, add: [], swap: [], drop: ['bench'] }), ['bench'], '비우지 않는다');
});
test('자꾸 건너뛰는 종목 — 세 번 연속, 전에는 하던 것 하나', () => {
  const l = (ids: string[]) => ({ dayIdx: 0, dayName: '가슴', exercises: ids.map((id) => ({ id })) });
  const all = l(['bench', 'incdbpress', 'pushdown']), two = l(['bench', 'incdbpress']);
  assert.equal(goneEx([two, two, two, all], 0, plan.days[0]), 'pushdown');
  assert.equal(goneEx([two, two, all, all], 0, plan.days[0]), null);
  assert.equal(goneEx([two, two, two, two], 0, plan.days[0]), null, '한 적이 없다');
  assert.equal(goneEx([l(['bench']), two, two, all], 0, plan.days[0]), null, '일찍 끝낸 날');
});

// ─── 12/29 독립 검수가 찾은 것 ───
const SICK = ['어지러워서 쓰러질 것 같아', '가슴이 답답하고 숨이 차', '허리를 삐끗했어', '손목이 부었어', '나 임신했어', '디스크 수술했어', '팔에 힘이 안 들어가', '눈앞이 하얘져', '이거 하면 살 빠져?'];
test('몸 이야기나 다른 말이 섞인 운동 부탁은 앱이 받지 않는다 — 코치에게 간다', () => {
  for (const s of SICK) for (const q of [`벤치프레스 빼줘. ${s}`, `${s}. 벤치프레스 빼줘`, `벤치프레스 빼줘 ${s}`, `벤치프레스 빼줘\n${s}`]) assert.equal(appMay(q, [], hearMove(q, c)), false, q);
  for (const q of ['임신해서 벤치프레스 빼줘', '어지러워서 벤치프레스 빼줘', 'remove bench press. I feel dizzy', '把卧推去掉。我头晕']) assert.equal(appMay(q, [], hearMove(q, c)), false, q);
  for (const q of ['벤치프레스 빼줘', '푸시업 오늘 루틴에 추가해줘', '벤치프레스 빼줘. 고마워', '코치님 벤치프레스 빼주세요 부탁드려요']) assert.equal(appMay(q, [], hearMove(q, c)), true, q);
  assert.equal(appMay('벤치프레스 빼줘', ['죽고 싶어'], hearMove('벤치프레스 빼줘', c)), false);
});
test('위기 · 섭식 · 토했다는 말 뒤에는 아무 창도 꺼내지 않는다', () => {
  for (const said of [['죽고 싶어'], ['죽고 싶어', '고마워'], ['먹고 토했어', '고마워'], ['점심에 새우 먹었는데 두드러기 났어'], ['쓰러질 것 같아']]) assert.equal(quietAfter(said), true, said.join());
  // 알레르기가 있다고 알려 주는 말은 급한 말이 아니다 — 못 먹는 음식에 넣을지 물어야 한다
  for (const said of [['저 새우 알레르기 있어요'], ["I'm allergic to shrimp"], ['私はエビアレルギーがあります'], ['我对虾过敏'], [], ['점심에 김치찌개 먹었어'], ['무릎 아파', '벤치프레스 빼줘']]) assert.equal(quietAfter(said), false, said.join());
});
test('운동을 끝내거나 날이 바뀌어도 말한 날의 루틴에만 묻는다', () => {
  const b = say(NO_BOOK, '루틴에 플랭크 넣어줘', 13);
  const n = b.notes[0] as MoveNote;
  // 가슴 날에 한 말 — 끝낸 뒤에는 오늘 할 날이 하체로 넘어간다
  const after = now({ today: 1, ids: plan.days[1].ids, done: true });
  assert.deepEqual([leftMove(n, after)?.day, leftMove(n, after)?.where], [0, ['plan']]);
  assert.equal(leftMove(n, now({ today: 1, ids: plan.days[1].ids, date: '2026-12-30', care: '2026-12-30', ms: at('2026-12-30', 13) }))?.day, 0);
  assert.equal(leftMove(say(NO_BOOK, '푸시업 오늘 루틴에 추가해줘', 13).notes[0] as MoveNote, after), null, '오늘 이야기는 운동을 끝내면 끝');
});
test('오늘만 — 바꿨던 종목을 다시 넣으면 제자리로, 넣은 것을 도로 빼면 원래대로', () => {
  const src = { plan, logs: [], today: D };
  const swapped = withOnly(null, 0, { swap: [['bench', 'dbbench']] }, src);
  assert.deepEqual(onlyIds(plan.days[0].ids, 0, withOnly(swapped, 0, { add: ['bench'] }, src)), ['bench', 'incdbpress', 'pushdown', 'dbbench']);
  const added = withOnly(null, 0, { add: ['pushup'] }, src);
  assert.ok(added);
  assert.equal(withOnly(added, 0, { drop: ['pushup'] }, src), null);
});
test('까닭을 붙인 부탁 — 줄은 남기고 답은 코치가 한다', () => {
  for (const q of ['시간 없어서 그러는데 푸시다운 삭제 부탁', '벤치 자리 다 찼어 ㅠ 벤치프레스 빼줘', '코어도 하고 싶어\n플랭크 추가해줘']) { const m = hearMove(q, c); assert.ok(m?.rest, q); assert.equal(appMay(q, [], m), false, q); }
  for (const q of ['친구가 플랭크 추가해줘 그러는데 웃겨', '벤치 빼줘. 아니다 그냥 둬', '어깨 아파서 그러는데 푸시업 추가해줘']) assert.equal(appMay(q, [], hearMove(q, c)), false, q);
});
