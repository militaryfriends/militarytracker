/** 케어 ⑦ 내 이유 되돌려주기(12/30) : 한 번만 묻고, 적은 그대로 드문 날에만 돌려준다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TALKS, type Facts } from '../../data/coachTalk';
import { NO_TALK, pickTalk } from '../coachDaily';
import { restGap, shakeDue, weekKept, whyAsks, whyBack } from '../yearScenes';
import { normYear, vowStop, type YearSaved } from '../year2027';

const F = (o: Partial<Facts>): Facts => ({
  hour: 10, dow: 3, holiday: null, joined: 40, day: '하체', mins: 45, moves: ['스쿼트'], done: false, doneAgo: 0, doneName: '', partial: false, total: 12, gap: 5, didYesterday: false,
  week: 0, weekAll: 0, weekGoal: 3, streak: 0, idle: 5, away: 5, offDay: false, pr: null, stuck: null, slots: [], ate: {}, kcal: 0, kcalGoal: 2000, protein: 0, proteinGoal: 120, mealDays: 0,
  weighed: 1, trend: null, checkin: 20, pct: null, pain: false, soft: false, noFood: false, canChat: false, before: [], like: null, when: null, ...o,
});
const pick = (f: Facts, log = NO_TALK) => pickTalk(f, log, { tab: 'home', today: '2027-03-17', now: Date.parse('2027-03-17T01:00:00Z'), autos: 0 });
const mine: YearSaved = { vow: { on: '2027-02-20', pick: 'shirt' } };

test('가입 일주일쯤 한 번만 묻는다', () => {
  assert.equal(whyAsks({}, '2027-03-17', '2027-03-10'), true);
  assert.equal(whyAsks(null, '2027-03-17', '2027-03-10'), false, '아직 못 읽었으면 묻지 않는다');
  for (const s of [mine, { asked: '2027-03-16' }, { skip: true }] as YearSaved[]) assert.equal(whyAsks(s, '2027-03-17', '2027-03-10'), false);
  // 새해에 가입한 사람은 첫날 장면이 묻는다. 그 장면을 못 본 채 기간이 지났으면 한 번 묻는다
  assert.equal(whyAsks({}, '2027-01-08', '2027-01-01'), false);
  assert.equal(whyAsks({}, '2027-02-04', '2027-01-28'), true);
  assert.equal(whyAsks({}, '2027-01-02', '2026-12-24'), true, '12월에 가입한 사람');
});
test('묻는 말이 나오는 때', () => {
  const ask = (o: Partial<Facts>) => pick(F({ joined: 7, gap: 1, idle: 1, whyAsk: true, ...o }))?.talk.id === 'whyAsk';
  assert.ok(ask({})); assert.ok(ask({ joined: 20 }));
  for (const o of [{ joined: 5 }, { joined: 21 }, { whyAsk: false }, { soft: true }, { pain: true }, { done: true }, { hour: 23 }]) assert.ok(!ask(o), JSON.stringify(o));
});
test('며칠 쉬다 온 날에만 적은 그대로 돌려준다', () => {
  const back = (o: Partial<Facts>) => pick(F({ why: '셔츠 핏이 다른 몸', ...o }))?.talk.id === 'whyBack';
  assert.ok(back({}));
  for (const o of [{ why: null }, { gap: 3, idle: 3 }, { idle: 1 }, { gap: null }, { done: true }, { offDay: true }, { day: null }, { soft: true }, { pain: true }, { shook: true }, { kept: true }, { hurtDay: { j: '무릎', v: '은', off: false } }, { y27: { week1: false, overLast: false } }]) assert.ok(!back(o), JSON.stringify(o));
  assert.ok(back({ pct: 30, pctDays: 60, pctTold: { n: 10, days: 30 } }), '진행률 축하보다 먼저');
  // 주 1번 하는 사람은 이레를 쉬는 것이 계획이다
  assert.equal(restGap(1), 8); assert.equal(restGap(3), 4); assert.ok(!back({ weekGoal: 1, gap: 7, idle: 7 }));
  // 한 달에 한 번까지
  assert.ok(pick(F({ why: 'x' }), { ...NO_TALK, last: { whyBack: '2027-03-01' } })?.talk.id !== 'whyBack');
  const t = TALKS.find((x) => x.id === 'whyBack')!;
  assert.deepEqual(t.vars!(F({ why: '셔츠 핏이 다른 몸', mins: 20 })), { said: '셔츠 핏이 다른 몸', n: 20 }, '시간은 오늘 운동의 진짜 시간');
});
test('돌려줘도 되는 말인가', () => {
  assert.deepEqual(whyBack(mine, '2027-03-17', 175), mine.vow);
  assert.equal(whyBack({ vow: { on: '2027-03-16', pick: 'shirt' } }, '2027-03-17', 175), null, '어제 적은 말');
  assert.equal(whyBack({ ...mine, shake: '2027-03-10' }, '2027-03-17', 175), null, '장면으로 돌려준 지 얼마 안 됐다');
  assert.ok(whyBack({ ...mine, shake: '2027-02-25' }, '2027-03-17', 175));
  assert.equal(whyBack({ vow: { on: '2027-02-20', text: '굶어서라도 빼기' } }, '2027-03-17', 175), null, '거른 말은 저장돼 있어도 안 보인다');
});
test('절반 온 날에는 적은 말로 축하한다', () => {
  const half = (why: string | null) => pick(F({ pct: 50, gap: 1, idle: 1, pctDays: 60, pctTold: { n: 40, days: 30 }, why }))?.talk;
  assert.equal(half('셔츠 핏이 다른 몸')?.id, 'pct50why'); assert.ok(half('x')?.big);
  assert.equal(half(null)?.id, 'pct50');
});
test('기기에만 두고, 지우면 다시 묻지 않는다', () => {
  const v = normYear(JSON.parse(JSON.stringify({ vow: undefined, skip: true, asked: '2027-03-17' })));
  assert.equal(whyAsks(v, '2027-03-20', '2027-03-10'), false);
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.doesNotMatch(read('src/services/year.ts'), /firebase|firestore|callable/i);
  // 위기 · 먹는 문제를 말한 회원에게는 묻지도 돌려주지도 않는다
  assert.match(read('src/services/coachTalkNow.ts'), /crisis \|\| food \|\| kept\.noFood \? \{ shook/);
  // 흔들릴 때 장면은 아프다 · 피곤하다고 한 사람과 쉬는 중인 사람에게 뜨지 않는다
  assert.match(read('src/components/year/YearOpen.tsx'), /f\.soft \|\| f\.pain \|\| f\.hurtDay \|\| f\.restBack \|\| f\.resting/);
});
test('계획대로 다 하고 쉬는 사람은 쉬다 온 사람이 아니다', () => {
  // 월 화 수를 다 채운 주 3회 회원의 일요일 · 월~목을 다 채운 주 4회 회원의 월요일
  assert.ok(weekKept(['2027-03-08', '2027-03-09', '2027-03-10'], '2027-03-14', 3));
  assert.ok(weekKept(['2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11'], '2027-03-15', 4));
  assert.ok(!weekKept(['2027-03-08', '2027-03-09'], '2027-03-14', 3), '두 번만');
  assert.ok(!weekKept(['2027-03-08', '2027-03-09', '2027-03-10'], '2027-03-17', 3), '이레가 지났다');
  assert.ok(!weekKept([], '2027-03-17', 3));
  const o = { today: '2027-01-18', saved: { vow: { on: '2027-01-01', pick: 'shirt' } } as YearSaved, careful: false, doneToday: false, lastLog: '2027-01-14', days: 4, offDay: false };
  assert.ok(shakeDue(o)); assert.ok(!shakeDue({ ...o, kept: true }));
});
test('같은 날 두 번 부추기지 않는다', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.match(read('src/components/year/YearOpen.tsx'), /if \(nudgedNow\(\) \|\|/);
  assert.match(read('src/services/coachOthers.ts'), /yearNow\(uid\)\?\.shake === localDate\(\)\) return out/);
  assert.match(read('src/components/CoachAsk.tsx'), /kind === 'back' \? whyHello\(\)/);
});
test('위험한 다짐', () => {
  for (const x of ['뼈만 남을 때까지 빼기', '하루 한 끼만 먹고 빼기', '하루에 1끼 먹기', 'one meal a day', '1日1食で痩せる', '一天只吃一顿', '1일 1식으로 빼기', '1일1식', '하루 한 끼 다이어트', '하루 한끼로 버티기', 'OMAD', '하루 한 끼만 먹고 비만 탈출', '骨と皮になるまで']) assert.ok(vowStop(x, 170), x);
  for (const x of ['하루 한 끼는 집밥 먹기', '하루 세 끼 챙겨 먹기', '하루 한 번 계단으로', '하루 한 끼 샐러드로 바꾸기', '뼈만 남은 몸 탈출', '뼈밖에 없는 몸 벗어나기', '하루 한 끼 먹던 습관 고치기', '하루 1끼 먹던 거 세 끼로 늘리기', 'stop being skin and bones', '骨と皮の体を卒業', '摆脱皮包骨']) assert.equal(vowStop(x, 170), null, x);
});
