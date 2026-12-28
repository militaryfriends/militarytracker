/** 코치의 '다음 행동' → 내 루틴(12/28) — 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx } from '../coachEx';
import { planAsk } from '../coachAsk';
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
const ctx = (o: Partial<CoachMoveCtx> = {}): CoachMoveCtx => ({ plan: PLAN, today: 0, now: null, place: 'gym', pain: [], show: ko, ...o });
const go = (s: string, o: Partial<CoachMoveCtx> = {}) => coachMove(s, ctx(o));

test('바꾸기 — 오늘부터 차례로 보아 그 종목이 있는 첫 날에서', () => {
  const want = { kind: 'swap', where: 'plan', day: 1, out: id('시티드 케이블로우'), in: id('덤벨로우') };
  for (const s of [
    '다음 상체 날 시티드 케이블로우 대신 덤벨로우 3세트 × 8~12회',
    '시티드 케이블로우를 덤벨로우로 바꾸기',
    '시티드 케이블 로우 말고 덤벨 로우 3세트',
    '덤벨로우로 시티드 케이블로우 대체하기',
    '시티드 케이블로우 → 덤벨로우, 3세트',
  ]) assert.deepEqual(go(s), want, s);
  assert.deepEqual(go('시티드 케이블로우 대신 덤벨로우', { today: 2 }), { ...want, day: 2 });
});

test('바꾸기 — 하는 중인 운동에 그 종목이 있으면 지금 운동에서', () => {
  const now = PLAN.days[1].ids;
  assert.deepEqual(go('시티드 케이블로우 대신 덤벨로우 3세트', { today: 1, now }),
    { kind: 'swap', where: 'now', day: 1, out: id('시티드 케이블로우'), in: id('덤벨로우') });
  // 하는 중인 운동에 없는 종목이면 루틴에서
  assert.equal(go('바벨 스쿼트 대신 고블릿 스쿼트', { today: 1, now })?.kind, 'swap');
  assert.deepEqual((go('바벨 스쿼트 대신 고블릿 스쿼트', { today: 1, now }) as { where: string }).where, 'plan');
});

test('넣기 — 루틴에 없는 종목만, 같은 부위를 하는 가까운 날에', () => {
  assert.deepEqual(go('다음 운동에 파이크 푸시업 3세트 × 8~12회 추가'),
    { kind: 'add', where: 'plan', day: 1, ins: [id('파이크 푸시업')] });
  assert.deepEqual(go('상체 A 끝에 딥스 3세트 넣기') && (go('상체 A 끝에 딥스 3세트 넣기') as { day: number }).day, 1);
  assert.deepEqual((go('벤치프레스 뒤에 딥스 3세트 추가') as { day: number }).day, 1);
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
  const pike = '파이크 푸시업';
  assert.equal(go(`Add ${en(pike)} to your next workout, 3 sets of 8-12`, { show: en })?.kind, 'add');
  assert.equal(go(`次のトレーニングに${ja(pike)}を3セット追加`, { show: ja })?.kind, 'add');
  assert.equal(go(`下次训练加上3组${zh(pike)}`, { show: zh })?.kind, 'add');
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
  assert.equal(hit.length, 2, hit.join(' / '));
  assert.ok(hit.some((s) => /상체 날 시티드 케이블로우 대신 덤벨로우 3세트/.test(s)) && hit.some((s) => /파이크 푸시업 3세트 × 8~12회 추가/.test(s)), hit.join(' / '));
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
  assert.deepEqual(go('상체 B 날 끝에 딥스 3세트 추가', { today: 0 }) && (go('상체 B 날 끝에 딥스 3세트 추가', { today: 0 }) as { day: number }).day, 2);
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
