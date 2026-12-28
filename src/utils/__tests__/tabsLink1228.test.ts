/** 탭끼리 잇기(12/28) — 내 몸 → 종목 넣기, 식단 → 코치, 코치 → 루틴에 쓰는 작은 판단들 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_EX } from '../../data/exercises';
import { dayForPart } from '../planEdit';
import { leftAsk } from '../leftAsk';
import { firstName } from '../nudge';
import { planAsk, saidUntil } from '../coachAsk';
import { movedAt, moveFresh } from '../coachEx';
import { careDay } from '../todayFit';
import type { Plan } from '../../types';

const of = (part: string, n: number) => ALL_EX.filter((e) => e.part === part).slice(0, n).map((e) => e.id);
const plan = {
  planSrc: 'AI',
  days: [
    { id: 'a', name: '푸시데이', focus: '', ids: [...of('chest', 3), ...of('triceps', 1)] },
    { id: 'b', name: '풀데이', focus: '', ids: [...of('back', 3), ...of('biceps', 2)] },
    { id: 'c', name: '레그데이', focus: '', ids: of('legs', 3) },
    { id: 'd', name: '가슴', focus: '', ids: of('chest', 3) },
  ],
} as unknown as Plan;

test('부위를 넣을 날 — 그 부위를 가장 많이 하는 날, 같으면 오늘부터 가까운 날', () => {
  assert.equal(dayForPart(plan, 'chest', 0), 0);
  assert.equal(dayForPart(plan, 'chest', 1), 3);
  assert.equal(dayForPart(plan, 'biceps', 0), 1);
  // 하는 날이 없으면 종목이 가장 적은 날
  assert.equal(dayForPart(plan, 'core', 0), 2);
  assert.equal(dayForPart(plan, 'core', 3), 3);
  assert.equal(dayForPart({ ...plan, days: [] }, 'core', 0), -1);
});

test('코치에게 물을 말 — 남은 만큼만, 안 적은 날 · 다 채운 날에는 없다', () => {
  const goal = { kcal: 2100, protein: 140 };
  assert.equal(leftAsk(goal, 0, 0), null);
  assert.equal(leftAsk(goal, 1483, 95), '오늘 620kcal, 단백질 45g 남았어요. 뭘 먹으면 좋을까요?');
  assert.equal(leftAsk(goal, 900, 139), '오늘 1,200kcal 남았어요. 뭘 먹으면 좋을까요?');
  assert.equal(leftAsk(goal, 2080, 100), '칼로리는 거의 채웠는데 단백질이 40g 모자라요. 어떻게 할까요?');
  assert.equal(leftAsk(goal, 2080, 138), null);
  assert.equal(leftAsk(goal, 2500, 150), null);
});

test('운동 시간 알림의 이름 — 오늘 울리면 오늘 할 날, 내일부터면 다음 차례', () => {
  const now = new Date(2026, 11, 28, 14, 0).getTime();
  assert.equal(firstName(new Date(2026, 11, 28, 19, 0), '가슴', '하체', now), '하체');
  assert.equal(firstName(new Date(2026, 11, 29, 19, 0), '가슴', '하체', now), '가슴');
  // 아픈 곳이 있으면 둘 다 없다
  assert.equal(firstName(new Date(2026, 11, 28, 19, 0), undefined, undefined, now), undefined);
});

test('루틴을 바꾸는 버튼은 아픈 곳 · 시간 · 위기 이야기 뒤에는 뜨지 않는다', () => {
  assert.equal(planAsk('시티드 로우 대신 할 거 있어요?'), true);
  assert.equal(planAsk('어깨가 아픈데 대신 할 거 있어요?'), false);
  assert.equal(planAsk('오늘 40분밖에 없어요'), false);
  assert.equal(planAsk('죽고 싶어요'), false);
  assert.equal(planAsk('랫풀다운 대신 할 거 있어요?', ['죽고 싶어요']), false);
});

test('그 답까지 한 말 — 화면은 새것부터라 거꾸로 읽는다', () => {
  const list = [
    { role: 'assistant', content: '답2' }, { role: 'user', content: '질문\n2' },
    { role: 'assistant', content: '답1' }, { role: 'user', content: '질문1' },
  ];
  assert.deepEqual(saidUntil(list, 0), ['질문1', '질문 2']);
  assert.deepEqual(saidUntil(list, 2), ['질문1']);
});

test('반영한 것이 그대로 있을 때만 했다고 한다', () => {
  const [out, into] = [plan.days[1].ids[0], ALL_EX.find((e) => e.part === 'back' && !plan.days[1].ids.includes(e.id))!.id];
  const done = { ...plan, days: plan.days.map((d, i) => (i === 1 ? { ...d, ids: d.ids.map((x) => (x === out ? into : x)) } : d)) };
  const m = { kind: 'swap', where: 'plan', day: '풀데이', ins: [into], out, at: 1, ids: done.days[1].ids } as const;
  assert.equal(movedAt({ ...m, ins: [into] }, { plan: done, today: 0 }), 1);
  assert.equal(movedAt({ ...m, ins: [into] }, { plan, today: 0 }), -1);
  // 이름이 같은 날이 둘이어도 바꾼 그 날만(홈 푸시 · 홈 푸시), 그 뒤 손으로 고쳤거나 다시 짠 루틴이면 되돌리기를 보이지 않는다
  const twin = { ...done, days: [done.days[1], done.days[1], done.days[0]] };
  assert.equal(movedAt({ ...m, ins: [into] }, { plan: twin, today: 0 }), 1);
  assert.equal(movedAt({ ...m, ins: [into] }, { plan: { ...done, days: done.days.map((d, i) => (i === 1 ? { ...d, ids: d.ids.slice(1) } : d)) }, today: 0 }), -1);
  assert.equal(movedAt({ kind: 'swap', where: 'plan', day: '풀데이', ins: [into], out }, { plan: done, today: 0 }), -1);
  assert.equal(movedAt({ kind: 'add', where: 'now', day: '풀데이', ins: [into] }, { plan, today: 0, now: [out, into] }), 0);
  assert.equal(movedAt({ kind: 'add', where: 'now', day: '풀데이', ins: [into] }, { plan, today: 0, now: null }), -1);
  assert.equal(movedAt({ kind: 'day', where: 'plan', day: '레그데이', ins: [] }, { plan, today: 2 }), 2);
  assert.equal(movedAt({ kind: 'day', where: 'plan', day: '레그데이', ins: [] }, { plan, today: 0 }), -1);
  // 되돌리면 갈 날이 그대로일 때만 — 그사이 루틴을 다시 짜면 같은 번호가 다른 날이다
  const day = { kind: 'day', where: 'plan', day: '레그데이', ins: [], was: 0, wasDay: '푸시데이' } as const;
  assert.equal(movedAt({ ...day, ins: [] }, { plan, today: 2 }), 2);
  assert.equal(movedAt({ ...day, ins: [] }, { plan: { ...plan, days: [{ ...plan.days[0], name: '코어' }, ...plan.days.slice(1)] }, today: 2 }), -1);
  // 운동 중에 바꾼 것은 그 운동에서만 되돌린다 — 다음 번 운동에 같은 종목이 있어도
  const now = { kind: 'swap', where: 'now', day: '풀데이', ins: [into], out, run: 111 } as const;
  assert.equal(movedAt({ ...now, ins: [into] }, { plan, today: 0, now: [into], run: 111 }), 0);
  assert.equal(movedAt({ ...now, ins: [into] }, { plan, today: 0, now: [into], run: 222 }), -1);
});

test('오래된 답에는 버튼이 없다 — 루틴은 이레, 오늘 이야기는 그날만', () => {
  const now = new Date(2026, 11, 28, 14, 0).getTime();
  const ago = (h: number) => now - h * 3_600_000;
  assert.equal(moveFresh({ kind: 'swap', where: 'plan' }, ago(24 * 6), now, careDay), true);
  assert.equal(moveFresh({ kind: 'swap', where: 'plan' }, ago(24 * 8), now, careDay), false);
  assert.equal(moveFresh({ kind: 'day' }, ago(3), now, careDay), true);
  assert.equal(moveFresh({ kind: 'day' }, ago(20), now, careDay), false);
  assert.equal(moveFresh({ kind: 'add', where: 'now' }, ago(20), now, careDay), false);
  assert.equal(moveFresh({ kind: 'swap', where: 'plan' }, undefined, now, careDay), false);
});
