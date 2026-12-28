/** 코치의 '다음 행동' → 내 루틴(12/28) — 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx } from '../coachEx';
import { planAsk } from '../coachAsk';
import { askTopic } from '../coachTopic';
import { ALL_EX } from '../../data/exercises';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import { swapInDay } from '../planEdit';
import { addExercise, removeExercise } from '../planAddons';
import type { Plan } from '../../types';

const id = (n: string, part?: string) => {
  const e = ALL_EX.find((x) => x.n === n && (!part || x.part === part));
  assert.ok(e, `없는 종목: ${n}`);
  return e.id;
};
const day = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map((n) => id(n)) });
const PLAN = {
  planSrc: 'AI',
  days: [
    day('하체', '바벨 스쿼트', '레그프레스', '레그익스텐션'),
    day('상체 A', '벤치프레스', '랫풀다운', '시티드 케이블로우'),
    day('상체 B', '오버헤드 프레스', '시티드 케이블로우', '사이드 레터럴레이즈'),
  ],
} as unknown as Plan;
const ko = (s: string) => s;
const say = (d: Record<string, string>) => (s: string) => d[s] ?? s;
const ctx = (o: Partial<CoachMoveCtx> = {}): CoachMoveCtx => ({ plan: PLAN, today: 0, now: null, place: 'gym', pain: [], show: ko, topic: null, ...o });
/** 이 말들(마지막이 질문)에 준 답일 때 */
const asked = (...said: string[]) => ({ topic: askTopic(said, ko) });
const go = (s: string, o: Partial<CoachMoveCtx> = {}) => coachMove(s, ctx(o));

test('바꾸기 — 오늘부터 차례로 보아 그 종목이 있는 첫 날에서', () => {
  const want = { kind: 'swap', where: 'plan', day: 1, out: id('시티드 케이블로우'), in: id('덤벨로우') };
  for (const s of [
    '다음 상체 날 시티드 케이블로우 대신 덤벨로우 3세트 × 8~12회',
    '시티드 케이블로우를 덤벨로우로 바꾸기',
    '시티드 케이블 로우 말고 덤벨 로우 3세트',
    '덤벨로우로 시티드 케이블로우 대체하기',
    '시티드 케이블로우 → 덤벨로우 3세트로 변경',
  ]) assert.deepEqual(go(s), want, s);
  assert.deepEqual(go('시티드 케이블로우 대신 덤벨로우', { today: 2 }), { ...want, day: 2 });
});

test('바꾸기 — 하는 중인 운동에 그 종목이 있으면 지금 운동에서', () => {
  const now = PLAN.days[1].ids;
  assert.deepEqual(go('시티드 케이블로우 대신 덤벨로우 3세트', { today: 1, now }),
    { kind: 'swap', where: 'now', day: 1, out: id('시티드 케이블로우'), in: id('덤벨로우') });
  // 하는 중인 운동에 없는 종목이면 버튼이 없다 — 운동 중의 말로 저장된 루틴을 바꾸지 않는다
  assert.equal(go('바벨 스쿼트 대신 고블릿 스쿼트', { today: 1, now }), null);
});

test('넣기 — 루틴에 없는 종목만, 같은 부위를 하는 가까운 날에', () => {
  assert.deepEqual(go('푸시업 3세트 × 8~12회 추가'), { kind: 'add', where: 'plan', day: 1, ins: [id('푸시업')] });
  // '다음 운동에' 면 바로 다음 운동이 그 부위를 하는 날일 때만 — 하체 날 차례인데 상체 날에 넣지 않는다
  assert.deepEqual(go('다음 운동에 푸시업 3세트 × 8~12회 추가', { today: 1 }), { kind: 'add', where: 'plan', day: 1, ins: [id('푸시업')] });
  assert.equal(go('다음 운동에 푸시업 3세트 × 8~12회 추가'), null);
  assert.deepEqual(go('상체 A 끝에 딥스 3세트 넣기') && (go('상체 A 끝에 딥스 3세트 넣기') as { day: number }).day, 1);
  assert.deepEqual((go('다음 상체 A 날 벤치프레스 뒤에 딥스 3세트 추가') as { day: number }).day, 1);
});

test('뜨지 않아야 하는 말', () => {
  for (const s of [
    '다음 하체 날 바벨 스쿼트 80kg 으로 3세트 모두 10회 도전', // 이미 있는 종목
    '시티드 케이블로우 대신 덤벨로우나 바벨로우', // 후보가 여럿 — 앱이 고르지 않는다
    '시티드 케이블로우 대신 덤벨로우 또는 바벨로우 3세트',
    '벤치프레스 1세트 추가',
    '벤치프레스 무게 2.5kg 추가',
    '덤벨로우는 넣지 말고 그대로',
    '덤벨로우 자세 영상 보기',
    '딥스 대신 벤치프레스', // 뺄 종목이 루틴에 없다
    '오늘 플랜 첫 종목만 3세트, 15분',
    '오늘 저녁 밥 반 공기 덜기',
    "아래 버튼을 누르고 '이대로 하기'",
    '',
  ]) assert.equal(go(s), null, s);
  assert.equal(coachMove(null, ctx()), null);
  assert.equal(go('시티드 케이블로우 대신 덤벨로우', { plan: null }), null);
});

test('아픈 곳에 힘이 실리는 종목 · 집에서 못 하는 종목에는 뜨지 않는다', () => {
  assert.ok(go('레그프레스 대신 바벨 스쿼트') === null); // 그날 이미 있다
  assert.ok(go('레그익스텐션 대신 런지'));
  assert.equal(go('레그익스텐션 대신 런지', { pain: ['knee'] }), null);
  assert.equal(go('시티드 케이블로우 대신 바벨로우', { place: 'home' }), null);
});

test('오늘은 다른 날 하기', () => {
  assert.deepEqual(go('오늘은 상체 A 3종목, 40분'), { kind: 'day', day: 1 });
  assert.deepEqual(go("오늘 탭 '다른 날 하기' 에서 상체 B 고르기"), { kind: 'day', day: 2 });
  for (const s of ['내일 상체 A 하기', '오늘 하체 그대로', '오늘 상체 A 나 상체 B 하기', '상체 A 통증 있으면 오늘 쉬기', '다음 상체 A 날에 벤치 먼저']) assert.equal(go(s), null, s);
  // 하는 중인 운동이 있으면 날을 바꾸지 않는다
  assert.equal(go('오늘은 상체 A 3종목, 40분', { now: PLAN.days[0].ids }), null);
});

test('영어 · 일본어 · 중국어 답에서도 같은 뜻으로', () => {
  const out = '시티드 케이블로우', into = '덤벨로우';
  const [en, ja, zh] = [say(EN), say(JA), say(ZH)];
  const want = { kind: 'swap', where: 'plan', day: 1, out: id(out), in: id(into) };
  assert.deepEqual(go(`Next upper day, ${en(into)}s instead of ${en(out)}, 3 sets of 8-12`, { show: en }), want);
  assert.deepEqual(go(`Swap ${en(out)} for ${en(into)}, 3 sets`, { show: en }), want);
  assert.deepEqual(go(`次の上半身の日は${ja(out)}の代わりに${ja(into)}を3セット`, { show: ja }), want);
  assert.deepEqual(go(`下次上肢日把${zh(out)}换成${zh(into)}，3组`, { show: zh }), want);
  const push = '푸시업';
  assert.equal(go(`Add ${en(push)} to your next workout, 3 sets of 8-12`, { show: en, today: 1 })?.kind, 'add');
  assert.equal(go(`次のトレーニングに${ja(push)}を3セット追加`, { show: ja, today: 1 })?.kind, 'add');
  assert.equal(go(`下次训练加上3组${zh(push)}`, { show: zh, today: 1 })?.kind, 'add');
});

test('바꾸고 되돌리면 처음 그대로 — 자리 · 붙인 묶음까지', () => {
  const p = { ...PLAN, days: PLAN.days.map((d, i) => (i === 1 ? { ...d, addons: [{ rid: 'x', name: 'x', ids: [id('시티드 케이블로우')] }] } : d)) } as Plan;
  const q = swapInDay(p, 1, id('시티드 케이블로우'), id('덤벨로우'));
  assert.deepEqual(q.days[1].ids, [id('벤치프레스'), id('랫풀다운'), id('덤벨로우')]);
  assert.deepEqual(q.days[1].addons?.[0].ids, [id('덤벨로우')]);
  assert.deepEqual(swapInDay(q, 1, id('덤벨로우'), id('시티드 케이블로우')), p);
  assert.equal(swapInDay(p, 1, id('바벨 스쿼트'), id('덤벨로우')), p);
  assert.equal(swapInDay(p, 1, id('벤치프레스'), id('랫풀다운')), p);
  const a = addExercise(PLAN, 1, id('딥스 (가슴)'));
  assert.deepEqual(removeExercise(a, 1, a.days[1].ids.indexOf(id('딥스 (가슴)'))), PLAN);
});

test('서버 보기 글에 있는 다음 행동으로 — 뜰 것만 뜬다', () => {
  const src = readFileSync('functions/src/coach/prompt.ts', 'utf8');
  const all = [...src.matchAll(/\{"next":"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(all.length > 20);
  // 보기 글 속 회원의 루틴(A 상체 · A 하체 · B 상체 · B 하체, 오늘은 B 상체)
  const plan = { planSrc: 'AI', days: ['A 상체', 'A 하체', 'B 상체', 'B 하체'].map((name, i) => ({ ...PLAN.days[i % 2 ? 0 : 1], id: name, name })) } as unknown as Plan;
  const hit = all.filter((s) => go(s, { plan, today: 2 }));
  // "다음 운동에 파이크 푸시업 추가" 에는 뜨지 않는다 — 그 이름의 종목이 가슴 · 어깨에 하나씩 있어 날을 말해야 고를 수 있다(12/28 재검수)
  assert.equal(hit.length, 1, hit.join(' / '));
  assert.match(hit[0], /상체 날 시티드 케이블로우 대신 덤벨로우 3세트/);
});

test('다른 말이 한마디라도 섞이면 버튼이 없다(12/28 검수에서 틀린 버튼이 뜨던 말들)', () => {
  const now = PLAN.days[1].ids;
  for (const s of [
    // 아니라는 말 · 조건
    '시티드 케이블로우를 덤벨로우로 바꾸지 말고 그대로 3세트', '기구가 차 있으면 시티드 케이블로우 대신 덤벨로우 3세트', '시티드 케이블로우 대신 덤벨로우도 괜찮아요?',
    '덤벨로우는 추가할 필요 없이 지금 플랜 그대로', '벤치프레스 대신 덤벨 벤치프레스는 아직 이르니 그대로',
    // 오늘만 하라는 말로 루틴을 바꾸지 않는다
    '오늘 상체 7종목, 벤치프레스 대신 덤벨 벤치프레스로 시작', '오늘은 시티드 케이블로우 대신 덤벨로우 3세트', '이번에는 시티드 케이블로우 대신 덤벨로우',
    // 횟수 · 시간 · 자세 · 고르기
    '플랭크 10초 더하기', '덤벨로우 1세트, 팔꿈치를 몸통에 붙여 당기기', '덤벨로우 2회 추가', '덤벨로우, 풀업 중 하나만 추가', '덤벨로우와 풀업 추가',
    '시티드 케이블로우 대신 덤벨로우 넣고 마지막에 플랭크 추가', '덤벨로우 3세트 추가, 허리는 펴고',
    // 쉬는 날 · 다른 날 · 음식
    '오늘은 쉬고 수요일에 상체 A', '오늘은 상체 A 말고 하체 그대로', '오늘 간식은 견과류, 요거트 등', '어제 한 상체 A 하기',
  ]) assert.equal(go(s), null, s);
  for (const s of ['Add 2 reps to your Push-ups each week', "Don't swap Bench press for Dumbbell bench press yet", 'If the rack is busy, Dumbbell row instead of Seated cable row', 'Rest today, Upper A tomorrow']) {
    assert.equal(go(s, { show: say(EN) }), null, s);
  }
  // 운동 중에도 '다음 상체 날' 은 루틴이다. '지금 · 오늘' 은 하는 중인 운동에서만
  assert.equal((go('다음 상체 A 날 시티드 케이블로우 대신 덤벨로우 3세트', { today: 1, now }) as { where: string }).where, 'plan');
  assert.equal((go('오늘은 시티드 케이블로우 대신 덤벨로우 3세트', { today: 1, now }) as { where: string }).where, 'now');
  // 같은 종목끼리 바꾸지 않는다
  assert.equal(go('벤치프레스 대신 벤치프레스 3세트'), null);
});

test('말한 날에서만 바꾼다', () => {
  const b = { kind: 'swap', where: 'plan', day: 2, out: id('시티드 케이블로우'), in: id('덤벨로우') };
  assert.deepEqual(go('다음 상체 B 날 시티드 케이블로우 대신 덤벨로우 3세트', { today: 1 }), b);
  assert.equal((go('상체 B 날 끝에 푸시업 3세트 추가', { today: 0 }) as { day: number }).day, 2);
  assert.equal(go('다음 하체 날 시티드 케이블로우 대신 덤벨로우 3세트'), null); // 그 날에 없는 종목
  // 오늘이 상체 B 인데 '오늘 상체 5종목' 은 오늘 것을 말한다
  assert.equal(go('오늘 상체 5종목, 50분', { today: 2 }), null);
});

test('아프다 · 병 · 약 · 시간 없다는 말과 그 뒤 세 마디까지는 루틴을 바꾸는 버튼이 없다', () => {
  for (const [q, before] of [
    ['그럼 스쿼트 대신 뭐 해요?', ['무릎이 아파요']], ['햄스트링이 아픈데 데드리프트 대신 뭐 해요?', []], ['어지러운데 상체 해도 돼요?', []],
    ['시간이 별로 없어요', []], ['오늘 바빠서 짧게 하고 싶어요', []], ['그럼 뭐부터 해요?', ['오늘 40분밖에 없어요']], ['벤치 대신 뭐 해요?', ['클렌부테롤 먹어도 돼요?']],
    ['그럼 로우 대신요?', ['38도 열 나는데 운동해도 돼요?', '네']], ['My hamstring hurts, what instead of deadlifts?', []], ['What instead of squats?', ['I feel dizzy today']],
    ['スクワットの代わりは？', ['膝が痛いです']], ['深蹲换什么？', ['我膝盖受伤了']],
  ] as [string, string[]][]) assert.equal(planAsk(q, before), false, `${before.join(' / ')} → ${q}`);
  for (const q of ['시티드 케이블로우 기구가 늘 차 있어요', '벤치프레스 말고 다른 거 하고 싶어요', '어깨를 더 키우고 싶어요', 'The cable machine is always taken', '縄の機械がいつも埋まっています'])
    assert.equal(planAsk(q, ['안녕하세요']), true, q);
});

test('운동 중에 받은 답은 지금 운동만 — 저장된 루틴을 바꾸지 않는다(12/28 검수: 41줄 가운데 41줄이 루틴을 바꿨다)', () => {
  const now = PLAN.days[1].ids; // 상체 A 를 하는 중
  const add = { kind: 'add', where: 'now', day: 1, ins: [id('푸시업')], sets: 3 };
  for (const s of ['마지막에 푸시업 3세트 추가', '벤치프레스 뒤에 푸시업 3세트 추가', '푸시업 3세트 넣기']) assert.deepEqual(go(s, { today: 1, now }), add, s);
  assert.deepEqual(go('Finish with Push-ups, 3 sets', { today: 1, now, show: say(EN) }), add);
  // '다음' 이 다음 종목인지 다음 운동인지 모르는 말
  for (const s of ['다음 운동 벤치프레스 대신 푸시업 3세트', '다음, 벤치프레스 말고 푸시업 3세트', '다음에 푸시업 3세트 추가']) assert.equal(go(s, { today: 1, now }), null, s);
  assert.equal(go('Next, do Push-ups instead of Bench press', { today: 1, now, show: say(EN) }), null);
  // 손으로 이미 바꾼 종목 · 오늘만 넣어 하는 중인 종목
  const mine = [id('덤벨 벤치프레스'), ...now.slice(1), id('푸시업')];
  for (const s of ['벤치프레스 대신 덤벨 벤치프레스 3세트', '벤치프레스 대신 푸시업 3세트', '푸시업 2세트 추가']) assert.equal(go(s, { today: 1, now: mine }), null, s);
  // 루틴의 날을 콕 집으면 루틴이다. 지금 하는 상체가 아니라 다음에 오는 상체 날
  assert.equal((go('다음 상체 날 시티드 케이블로우 대신 덤벨로우 3세트', { today: 1, now }) as { day: number }).day, 2);
});

test('그 운동이 끝난 뒤에는 — 운동 중에 받은 답이 루틴 버튼으로 바뀌지 않는다', () => {
  for (const s of ['벤치프레스 대신 푸시업 3세트', '마지막에 푸시업 3세트 추가', '지금 벤치프레스 대신 푸시업 3세트', '오늘 상체 B 하기']) assert.equal(go(s, { during: true }), null, s);
  assert.equal((go('다음 상체 A 날 시티드 케이블로우 대신 덤벨로우 3세트', { during: true }) as { where: string }).where, 'plan');
});

test('무게 · 세트를 늘리라는 말, 조금만 더 하라는 말, 넣을 수 없는 자리', () => {
  for (const s of ['다음에 덤벨로우 2.5kg 추가', '덤벨로우 5kg 추가', '푸시업 3세트 더 하기', '푸시업 더 하기', '벤치프레스 앞에 푸시업 3세트 추가', '맨 처음에 푸시업 3세트 넣기',
    '벤치프레스 → 푸시업 3세트씩', '벤치프레스 > 푸시업', '벤치프레스 대신 ⟦7⟧', '오늘 ⟪⟫ 하기']) assert.equal(go(s), null, s);
  // 무게와 세트를 같이 적으면 새 종목이다
  assert.equal(go('덤벨로우 10kg 3세트 추가')?.kind, 'add');
  const seven = { planSrc: 'AI', days: [...PLAN.days, day('코어 · 보강', '플랭크')] } as unknown as Plan;
  for (const s of ['오늘 코어 10분', '오늘 코어 운동 10분 하기', '오늘 코어 1종목 5분 하기']) assert.equal(go(s, { plan: seven }), null, s);
  assert.deepEqual(go('오늘은 코어 · 보강 하기', { plan: seven }), { kind: 'day', day: 3 });
  for (const s of ['Add Plank for your back, 3 sets', 'Do Dumbbell row instead of Seated cable row for the session']) assert.equal(go(s, { plan: { ...PLAN, days: [...PLAN.days, day('등', '바벨로우')] } as Plan, show: say(EN) }), null, s);
});

test("'다음 하체 날' 은 다음에 오는 하체 날 — 하체 · 하체 B 가 있는 루틴에서도", () => {
  const four = { planSrc: 'AI', days: [day('상체', '벤치프레스', '풀업'), day('하체', '바벨 스쿼트', '힙쓰러스트'), day('상체 B', '덤벨 벤치프레스', '풀업'), day('하체 B', '레그프레스', '힙쓰러스트')] } as unknown as Plan;
  const o = { plan: four, today: 2 };
  assert.equal((go('다음 하체 날 힙쓰러스트 대신 글루트 브릿지 3세트', o) as { day: number }).day, 3);
  assert.equal((go('On your next leg day, swap Hip thrust for Glute bridge', { ...o, show: say(EN) }) as { day: number }).day, 3);
  assert.equal((go('다음 하체 B 날 힙쓰러스트 대신 글루트 브릿지 3세트', { ...o, today: 0 }) as { day: number }).day, 3);
  // '다음' 이 없으면 이름 그대로인 날
  assert.equal((go('하체 날 힙쓰러스트 대신 글루트 브릿지 3세트', o) as { day: number }).day, 1);
  // 숫자로 끝나는 날 이름이 분 · 종목 수에 걸리지 않는다
  const num = { planSrc: 'AI', days: PLAN.days.map((d, i) => ({ ...d, name: ['하체', '상체 1', '상체 2'][i] })) } as unknown as Plan;
  assert.equal(go('오늘 상체 25분 하기', { plan: num }), null);
});

test('힙쓰러스트 · 이두근을 물은 답에는 버튼이 뜬다, 몸 이야기에는 안 뜬다', () => {
  for (const q of ['힙쓰러스트 대신 뭐 해요?', '이두근 키우려면 뭐 추가해요?', '만약 이 기구가 없으면요?', '제 루틴 진단해 주세요', '헬스장이 바빠서 벤치 자리가 없어요', 'The bench is always busy, what can I do instead?', 'The bar is busy', '벤치 무게가 도무지 안 올라가요',
    'Tired of lunges. Any swap?', '胸だけが育ちません', '怎样不受伤地做深蹲？']) assert.equal(planAsk(q), true, q);
  for (const q of ['근육통이 심한데 벤치 대신 뭐 해요?', '두통이 있는데 해도 돼요?', '관절염이 있어요', '진통제 먹고 해도 돼요?', '혈압이 높아요', '위고비 맞고 있어요', '시간 부족해요', '힙쓰러스트 하다가 쓰러졌어요',
    'My back is bad, what instead of deadlifts?', 'I have a bad knee', 'My knee is swollen', 'I took painkillers, can I lift?', "I don't have time today", '膝が悪いのですがスクワットの代わりは？', '時間がありません', '腰不好，硬拉换什么？', '肌肉拉伤了', '我没有时间']) assert.equal(planAsk(q), false, q);
});

test('이름은 같은데 부위가 다른 종목 — 그날 하는 부위로, 모르면 버튼이 없다(12/28 재검수)', () => {
  const [backRdl, legRdl] = [id('루마니안 데드리프트', 'back'), id('루마니안 데드리프트 (하체)', 'legs')];
  // 하체 날에 등 쪽 것이 들어가 세트가 등으로 세어졌다. 코치에게 가는 종목표에는 괄호 없는 이름만 있다
  assert.deepEqual(go('다음 하체 날에 루마니안 데드리프트 3세트 × 8~12회 추가'), { kind: 'add', where: 'plan', day: 0, ins: [legRdl] });
  assert.deepEqual((go('레그익스텐션 대신 루마니안 데드리프트 3세트') as { in: string }).in, legRdl);
  assert.deepEqual((go('다음 상체 A 날 랫풀다운 대신 루마니안 데드리프트 3세트') as { in: string }).in, backRdl);
  const five = { planSrc: 'AI', days: [day('가슴', '벤치프레스', '펙덱 플라이'), day('등', '랫풀다운'), day('어깨', '오버헤드 프레스', '사이드 레터럴레이즈')] } as unknown as Plan;
  assert.deepEqual(go('다음 어깨 날에 파이크 푸시업 3세트 추가', { plan: five }), { kind: 'add', where: 'plan', day: 2, ins: [id('파이크 푸시업 (어깨)')] });
  assert.equal(go('다음 등 날에 파이크 푸시업 3세트 추가', { plan: five }), null);
  for (const s of ['다음 운동에 파이크 푸시업 3세트 × 8~12회 추가', '파이크 푸시업 3세트 추가', '페이스풀 3세트 추가']) assert.equal(go(s, { plan: five }), null, s);
  assert.deepEqual((go('마지막에 페이스풀 3세트 추가', { plan: five, today: 2, now: five.days[2].ids }) as { ins: string[] }).ins, [id('페이스풀 (어깨)')]);
});

test("운동 밖에서 '마지막에 · ○○ 끝나고' 는 오늘 조금 더 하라는 말일 수 있다 — 날을 말했을 때만", () => {
  for (const s of ['마지막에 푸시업 2세트 추가', '맨 끝에 푸시업 3세트 넣기', '벤치프레스 끝나고 푸시업 3세트 추가', '벤치프레스 다음에 푸시업 3세트 추가']) assert.equal(go(s, { today: 1 }), null, s);
  assert.equal(go('Finish with Push-ups, 3 sets', { today: 1, show: say(EN) }), null);
  assert.equal(go(`Add ${say(EN)('푸시업')} after ${say(EN)('벤치프레스')}, 3 sets`, { today: 1, show: say(EN) }), null);
  assert.equal(go('最後に腕立て伏せを3セット追加', { today: 1, show: say(JA) }), null);
  assert.equal((go('상체 A 날 마지막에 푸시업 3세트 추가') as { day: number }).day, 1);
  // 하는 중인 운동에는 코치가 말한 세트 수만큼
  assert.equal((go('마지막에 푸시업 2세트 추가', { today: 1, now: PLAN.days[1].ids }) as { sets?: number }).sets, 2);
});

test("질문에만 있는 '때' — 오늘만 · 다음부터 · 조금 더", () => {
  const swap = '벤치프레스 대신 덤벨 벤치프레스 4세트';
  assert.ok(go(swap, asked('벤치프레스가 재미없어요')));
  // 오늘 · 지금 이야기 — 서버 코치는 언제나 '다음 ○○ 날' 로 답하니 그 말로는 가릴 수 없다(여섯 번째 검수). 오늘 운동을 끝낸 뒤에 돌아보는 말만 루틴이다
  for (const q of ['오늘 벤치가 너무 안 됐어요', '지금 벤치에 사람이 있어요', '今日はベンチが空いていません', '今天卧推架有人']) for (const a of [swap, `다음 상체 날 ${swap}`]) assert.equal(go(a, asked(q)), null, `${q} → ${a}`);
  assert.equal(go(swap, { ...asked('오늘 벤치가 너무 안 됐어요'), done: true }), null);
  assert.ok(go(`다음 상체 날 ${swap}`, { ...asked('오늘 벤치가 너무 안 됐어요'), done: true }));
  // 며칠의 사정 · 다른 하루 — 답이 '다음' 이라고 해도 루틴을 바꾸지 않는다
  for (const said of [['오늘 여행지 헬스장인데 벤치가 없어요'], ['출장 와서 호텔 헬스장이에요', '여기는 벤치가 없네요'], ["I'm travelling and there's no bench"], ['내일 벤치가 공사 중이래요'], ['주말에는 다른 헬스장 가는데 벤치가 없어요']]) {
    assert.equal(go(swap, asked(...said)), null, said.join(' / '));
    assert.equal(go(`다음 상체 날 ${swap}`, asked(...said)), null, said.join(' / '));
  }
  // '지금 루틴' 의 지금 · '월요일마다' 는 하루 이야기가 아니다
  for (const q of ['지금 루틴에서 벤치 말고 다른 거 하고 싶어요', '월요일마다 벤치 자리가 없어요']) assert.ok(go(swap, asked(q)), q);
  const run = { today: 1, now: PLAN.days[1].ids };
  for (const q of ['벤치에 자리가 없어요', '다음 운동이 벤치인데 자리가 없어요', '다음에 벤치인데 자리가 없어요', '다음에 뭐 해요?', '팔이 앞으로 나가요. 벤치 말고 뭐 해요?', 'ベンチはこれからですが空いていません']) assert.ok(go(swap, { ...run, ...asked(q) }), q);
  for (const q of ['벤치는 다음부터 뺄래요', '앞으로 벤치 안 하고 싶어요', '내일 벤치 자리가 없으면 어떡해요', 'I want to drop bench from next time', '次からベンチをやめたい', '以后不想做卧推了']) {
    assert.equal(go(swap, { ...run, ...asked(q) }), null, q);
  }
  for (const q of ['오늘 하체 말고 뭐 해요?', 'もし今日脚じゃなくて上半身にしたいときは？', 'いつもの脚じゃなくて今日は上半身がいいです']) assert.ok(go('오늘은 상체 A 40분', asked(q)), q);
  for (const q of ['오늘 상체도 조금 하고 싶어요', '컨디션 좋은데 더 할 거 없어요?', 'Can I train upper today too?', '今日は上半身も少しやりたい', '今天也想练上肢']) {
    assert.equal(go('오늘은 상체 A 40분', asked(q)), null, q);
  }
  assert.equal(go('오늘은 상체 A 20분'), null);
});

test("'다음 주엔' 은 그 한 주만 · 일본어의 下半身 은 '다음' 이 아니다 · 하루 두 번 운동", () => {
  assert.equal(go('다음 주엔 벤치프레스 대신 덤벨 벤치프레스 3세트'), null);
  assert.ok(go('다음 주부터 벤치프레스 대신 덤벨 벤치프레스 3세트'));
  const four = { planSrc: 'AI', days: [day('상체', '벤치프레스', '풀업'), day('하체', '바벨 스쿼트', '힙쓰러스트'), day('상체 B', '덤벨 벤치프레스', '풀업'), day('하체 B', '레그프레스', '힙쓰러스트')] } as unknown as Plan;
  const ja = say(JA);
  const at = (s: string) => (go(s, { plan: four, today: 2, show: ja }) as { day: number }).day;
  assert.equal(at(`下半身の日は${ja('힙쓰러스트')}の代わりに${ja('글루트 브릿지')}を3セット`), 1);
  assert.equal(at(`次の下半身の日は${ja('힙쓰러스트')}の代わりに${ja('글루트 브릿지')}を3セット`), 3);
  // 첫 운동에서 받은 답은 그날 두 번째 운동에 넣지 않는다
  const two = { today: 1, now: PLAN.days[1].ids, during: true, past: true };
  assert.equal(go('마지막에 푸시업 3세트 추가', two), null);
  assert.equal((go('다음 하체 날 레그프레스 대신 런지 3세트', two) as { where: string }).where, 'plan');
});

test('몸 이야기 — 재검수에서 놓친 말과 괜히 막던 말', () => {
  for (const q of ['발목이 꺾였어요', '허리가 묵직해서 데드는 좀 그래요', '승모가 뭉쳐서 고개를 못 돌리겠어요', '물리치료 다니는 중인데 하체 해도 돼요?', '목에 담이 온 것 같아요',
    'My knee keeps flaring up', 'I rolled my ankle yesterday', 'Pinched nerve in my neck', "I'm completely wiped out", 'My shoulder has been cranky lately',
    'ぎっくり腰になりました', '肩が上がりません', '腱鞘炎っぽいです', '昨日あまり眠れませんでした', '昨天闪了腰', '早上落枕了', '脚崴了', '昨晚熬夜了', '浑身没力气', '寝違えました', '睡得很差']) assert.equal(planAsk(q), false, q);
  for (const q of ['벤치 무게가 3주째 안 올라가요', '쉬는 시간 짧게 가져가도 돼요?', '가동범위를 짧게 하는 게 나아요?', '스쿼트 자세가 안 좋은 것 같아요', "I'm sick of leg press, anything else?",
    'My back day feels a bit off, what should I change?', '练背没有感觉怎么办', '器械太忙了排不到']) assert.equal(planAsk(q), true, q);
});
