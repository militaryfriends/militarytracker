/** 가상 인물 시뮬레이션에서 나온 흠(12/31) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLocalPlan } from '../planner';
import { startWeight, weighedOn } from '../body';
import { hasAvoid, avoidOf, mayHave } from '../myPlan';
import { normYear, tooFastVow, vowStop } from '../year2027';
import { allergyRegex } from '../allergy';
import { careKind } from '../coachCare';
import { hearMeals } from '../coachHear';
import { allergenLines, textFoods } from '../../../functions/src/coach/care';
import { foreignOne } from '../../../functions/src/mealForeign';
import { poundsLine } from '../../../functions/src/coach/en';
import { forget, leave } from '../leftHere';
import { nowLine } from '../../../functions/src/coach/clock';
import { statusFor } from '../../../functions/src/coach/signals';
import { coachRequest, pickCoachModel } from '../../../functions/src/coach/model';
import { suggestNext } from '../progression';
import { nutritionPoint } from '../reach';
import { lateFinish, totalSets, weekStreak } from '../stats';
import { checkinStatus } from '../projection';

test('4주 동안 한 발도 못 갔으면 계획대로라고 하지 않는다', () => {
  assert.equal(checkinStatus(0, 9), 'behind'); assert.equal(checkinStatus(-3, 9), 'behind');
  assert.equal(checkinStatus(4, 9), 'on'); assert.equal(checkinStatus(0, 2), 'on'); assert.equal(checkinStatus(25, 9), 'ahead');
});

test('몸풀기 세트를 같이 적어도 본세트를 다 채웠으면 무게를 올려 보자고 한다', () => {
  const s = (w: number, r: number) => ({ w, r });
  assert.equal(suggestNext([s(60, 10), s(112.5, 10), s(112.5, 10), s(112.5, 10), s(112.5, 10)], '6-10', { minSets: 5 })?.to, 115);
  assert.equal(suggestNext([s(112.5, 10), s(112.5, 10), s(60, 10)], '6-10'), null);
  assert.equal(suggestNext([s(100, 10), s(112.5, 10), s(112.5, 10)], '6-10'), null);
  assert.equal(suggestNext([s(60, 10), s(112.5, 10), s(112.5, 8)], '6-10'), null);
  assert.equal(suggestNext([s(60, 10), s(112.5, 10)], '6-10'), null);
  assert.equal(suggestNext([s(0, 20), s(0, 20)], '6-10'), null);
});

test('신경 쓰이는 부위를 고르면 보조 종목이 정말 늘어난다', () => {
  const p = { sex: 'male', age: '35', height: '178', weight: '92', env: 'gym', goal: 'muscle', allergy: '' };
  for (const focus of ['chest', 'back', 'shoulders', 'arms', 'abs', 'legs']) for (const level of [1, 2, 3]) for (const days of [3, 4, 5]) {
    const n = (f: string[]) => buildLocalPlan({ ...p, level, days, focus: f } as never).days.reduce((a, d) => a + d.ids.length, 0);
    if (n([focus]) <= n([])) console.log('안 늘어남', focus, level, days);
  }
  const ids = (f: string[]) => buildLocalPlan({ ...p, level: 3, days: 5, focus: f } as never).days.reduce((a, d) => a + d.ids.length, 0);
  assert.ok(ids(['shoulders']) > ids([]));
});

test('자정을 넘겨 끝낸 운동은 네 시간 동안 그날의 운동으로 본다', () => {
  const l = (date: string, end: string, dayIdx = 0) => ({ userId: 'u', date, dayIdx, dayName: '하체', exercises: [], totalSets: 10, totalVolume: 0, durationSec: 0, createdAt: new Date(end).toISOString() }) as never;
  const night = l('2027-01-10', '2027-01-11T00:11:00'); const at = (s: string) => new Date(s).getTime();
  assert.ok(lateFinish([night], at('2027-01-11T00:12:00'))); assert.ok(lateFinish([night], at('2027-01-11T03:50:00')));
  assert.equal(lateFinish([night], at('2027-01-11T04:30:00')), null);
  assert.equal(lateFinish([l('2027-01-10', '2027-01-10T23:50:00')], at('2027-01-11T00:12:00')), null);
  const week = [l('2027-01-04', '2027-01-04T20:00:00'), l('2027-01-06', '2027-01-06T20:00:00'), l('2027-01-08', '2027-01-08T20:00:00'), night];
  assert.equal(weekStreak(week, new Date('2027-01-10T12:00:00')).filter(Boolean).length, 4);
  assert.equal(totalSets(week, { weekOnly: true, at: new Date('2027-01-10T12:00:00') }), 40);
});

test('체크인 칸에는 오늘 잰 값', () => {
  const w = [{ userId: 'u', date: '2027-01-29', kg: 74.5, createdAt: 'b' }, { userId: 'u', date: '2027-01-29', kg: 75, createdAt: 'a' }, { userId: 'u', date: '2027-01-28', kg: 76 }];
  assert.equal(weighedOn(w, '2027-01-29'), 74.5); assert.equal(weighedOn(w, '2027-01-30'), null);
});

test('더 정확한 코치 모델은 정한 금액까지만', () => {
  const m = { best: 'claude-sonnet-5-6', base: 'claude-haiku-5-5' };
  assert.equal(pickCoachModel({ spent: 0, upTo: 0, ...m }), m.base);
  assert.equal(pickCoachModel({ spent: 2999, upTo: 3000, ...m }), m.best);
  assert.equal(pickCoachModel({ spent: 3000, upTo: 3000, ...m }), m.base);
  assert.equal(pickCoachModel({ spent: NaN, upTo: 3000, ...m }), m.base);
  const s = coachRequest(m.best), h = coachRequest(m.base);
  assert.deepEqual([(s.body.thinking as { type: string }).type, s.maxTokens], ['adaptive', 4000]);
  assert.deepEqual([(h.body.thinking as { type: string }).type, h.maxTokens], ['disabled', 1200]);
});

test('목표를 늦게 고르면 그때 체중에서 시작한다', () => {
  const now = new Date('2027-01-15T12:00:00Z').getTime(); const a = { weightKg: 82, createdAt: '2027-01-01T00:00:00Z' };
  const w = (date: string, kg: number, src?: 'profile') => ({ userId: 'u', date, kg, createdAt: `${date}T09:00:00Z`, ...(src ? { src } : {}) });
  assert.equal(startWeight(a, [w('2027-01-01', 82, 'profile')], now), null);
  assert.equal(startWeight(a, [w('2027-01-14', 83), w('2027-01-13', 83)], now), 83);
  assert.equal(startWeight(a, [w('2027-01-14', 82.2)], now), null);
});

test('폭식을 털어놓은 글에는 담자고 하지 않는다', () => {
  const at = new Date('2027-01-09T23:00:00').getTime();
  assert.equal(hearMeals('저 진짜 한심해요.. 참다참다 라면이랑 치킨 반마리 다 먹어버렸어요', at).length, 0);
  assert.equal(hearMeals('밤에 터진 건데 라면이랑 아이스크림 먹으면서도 울었어요', at).length, 0);
  assert.ok(hearMeals('저녁에 라면이랑 김밥 먹었어요', at).length > 0);
});

test('영어로 적은 음식 — 조리 말이 앞뒤에 붙어도 읽는다', () => {
  const to = (s: string) => foreignOne(s)?.find;
  assert.deepEqual(['200g firm tofu, baked', '150g cooked lentils', '120g canned tuna in water', '150g lean ground beef', '200g skinless chicken breast, grilled', '100g mixed berries', 'vegetable bibimbap', 'grilled salmon'].map(to),
    ['두부', '강낭콩', '참치캔', '소고기', '닭가슴살', '블루베리', '야채비빔밥', '연어구이']);
});

test('오늘 어땠는지 물으면 운동과 먹은 것을 보여 준다', () => {
  const r = { status: [{ g: 'week', t: '이번 주' }, { g: 'diet_today', t: '오늘 먹은 것' }], signals: [] } as never;
  assert.deepEqual(statusFor('general', r, null, "Hi! I'm Emily. How did I do today?"), ['이번 주', '오늘 먹은 것']);
  assert.deepEqual(statusFor('general', r, null, '오늘 저 어땠어요?'), ['이번 주', '오늘 먹은 것']);
  assert.deepEqual(statusFor('general', r, null, '안녕하세요'), []);
});

test('못 먹는 음식 칸에 문장으로 적어도 음식만 걸린다', () => {
  const re = allergyRegex('땅콩 알레르기 있어요. 당뇨 전단계예요')!;
  assert.ok(re.test('땅콩버터'));
  assert.ok(!re.test('당뇨 전단계인데 뭐 먹어요') && !re.test('무릎이 아픈 것 같은 느낌이 있어요'));
  assert.ok(!allergyRegex('돼지고기는 안 먹어요')!.test('안내'));
  assert.ok(allergyRegex('우유 못 먹어요')!.test('라떼'));
});

test('몸무게 이야기에는 방금 적은 체중을 준다', () => {
  const r = { status: [{ g: 'weight', t: '최근 체중: 64kg (오늘 기록)' }], signals: [] } as never;
  assert.deepEqual(statusFor('diet', r, null, '하루만에 6키로 빠짐 ㅋㅋㅋ'), ['최근 체중: 64kg (오늘 기록)']);
  // 1/3 부터 식단 질문에는 늘 지금 체중을 같이 준다(기록을 이어서 답하게)
  assert.deepEqual(statusFor('diet', r, null, '점심 뭐 먹지'), ['최근 체중: 64kg (오늘 기록)']);
});

test('살 빼는 약을 물으면 앱이 바로 막는다 — 말끝이 "빠짐?" 이어도', () => {
  assert.equal(careKind('이뇨제나 설사약 먹으면 더 빨리 빠짐?'), 'pills');
  assert.notEqual(careKind('혈압 때문에 이뇨제 처방받아 먹어요'), 'pills');
});

test('못 먹는 음식이 들었는지 확인하라는 말은 지우지 않는다', () => {
  const f = textFoods(allergyRegex('땅콩 알레르기 있어요'));
  const bad = (s: string) => allergenLines(s, f, '뭐 먹을까').length > 0;
  for (const s of ['주문할 때 땅콩이 들어갔는지 꼭 물어봐.', '땅콩 소스가 숨어 있는 경우가 많아요.', '땅콩이나 견과류가 들어간 제품이 많아서 원재료에 땅콩이 있는지 먼저 봐.', 'Ask staff whether the sauce has peanuts.']) assert.ok(!bad(s), s);
  for (const s of ['간식은 땅콩버터 토스트가 좋아.', '땅콩버터를 먹고, 땅콩이 있는지 확인해.', '아몬드 한 줌을 드세요.', 'Have a handful of almonds.']) assert.ok(bad(s), s);
});

test('무리하게 빠른 감량은 다짐으로 받지 않는다', () => {
  for (const s of ['2주 안에 10kg 빼기', '한 달에 10kg 감량', '10일 만에 5키로 빼기', 'lose 10kg in 2 weeks']) assert.ok(tooFastVow(s), s);
  for (const s of ['한 달에 5kg 빼기', '3개월 안에 10kg 감량', '10kg 빼기', '일주일에 3번 운동하기', '주 4회 가고 10kg 빼기', '6개월 동안 5kg 늘리기']) assert.ok(!tooFastVow(s), s);
  assert.deepEqual(vowStop('2주 안에 10kg 빼기', 175), { care: null });
});

test('못 먹는 음식이 든 조합은 권하지 않는다', () => {
  const nuts = avoidOf('땅콩 알레르기 있어요. 당뇨 전단계예요');
  assert.ok(hasAvoid('그릭요거트 · 바나나 · 견과류', nuts) && hasAvoid('아몬드', nuts));
  assert.ok(!hasAvoid('그릭요거트 · 바나나', nuts));
});

test('체크인하지 않으면 더 먹는 단계로 넘어가지 않는다', () => {
  const pt = (phase: string, weightKg: number) => ({ phase, weightKg }) as never;
  const track = [pt('cut', 70), pt('cut', 69), pt('keep', 68), pt('keep', 68), pt('gain', 68), pt('gain', 69)];
  const p = { track, trackOffset: 0, months: 5 };
  const at = (x: object, m: number) => nutritionPoint({ ...p, ...x }, m);
  assert.equal(at({ lastCheckinId: null }, 1).weightKg, 69);
  assert.equal(at({ lastCheckinId: null }, 3).phase, 'cut');
  assert.equal(at({ lastCheckinId: null }, 3).weightKg, 69);
  assert.equal(at({ lastCheckinId: 'a', lastCheckMonth: 2 }, 3).phase, 'keep');
  assert.equal(at({ lastCheckinId: 'a', lastCheckMonth: 2 }, 5).phase, 'keep');
  assert.equal(at({ lastCheckinId: 'a', lastCheckMonth: 4 }, 5).phase, 'gain');
  assert.equal(at({ lastCheckinId: 'a' }, 5).phase, 'gain'); // 옛 자료 — 언제 했는지 모르면 달력 그대로
});

test('파운드로 물으면 킬로 값을 바꿔서 준다', () => {
  assert.equal(poundsLine('is my bench improving?', '벤치 27.5kg'), null);
  assert.match(poundsLine('how much is 25 kg in pounds?', '벤치 27.5kg')!, /25kg = 55lb · 27\.5kg = 61lb/);
});

test('영어 회원이 겪은 것 — 채식, 오늘 기록, 세 끼 한 문장', () => {
  assert.ok(!allergyRegex('vegetarian, no meat or fish')!.test('Is tofu enough protein for a vegetarian who lifts?'));
  assert.ok(allergyRegex('vegetarian, no meat or fish')!.test('grilled chicken'));
  const c = { d: '2027-01-02', h: 19, m: 0 } as never;
  assert.match(nowLine('workout', c, 'How heavy did I squat today?')!, /오늘은 1월 2일 토요일/);
  assert.equal(nowLine('workout', c, '스쿼트 자세 알려줘요'), null);
  const r = { status: [{ g: 'trend', t: '벤치 추이', ex: '벤치프레스' }], signals: [] } as never;
  assert.deepEqual(statusFor('workout', r, null, "How did today's workout log look?"), ['벤치 추이']);
  const heard = hearMeals('I had oatmeal for breakfast, a veggie burger for lunch and spaghetti for dinner', Date.parse('2027-01-02T20:00:00'));
  assert.equal(heard.length, 3);
});

test('땅콩 알레르기 — 단백질바 · 시리얼은 들어 있을 수 있다고 본다', () => {
  assert.ok(mayHave('단백질바 50g', avoidOf('땅콩')));
  assert.ok(mayHave('protein bar', avoidOf('peanut')));
  assert.ok(!mayHave('단백질바 50g', avoidOf('새우')));
  assert.ok(!mayHave('두유 190ml', avoidOf('땅콩')));
  assert.ok(!mayHave('단백질바 50g', null));
});

test('로그아웃해도 이 기기의 내 설정은 계정마다 남는다', () => {
  let box = leave<{ diet: string }>({}, 'a', { diet: '네 끼' });
  box = leave(box, 'b', { diet: '세 끼' });
  assert.deepEqual(box, { a: { diet: '네 끼' }, b: { diet: '세 끼' } });
  assert.deepEqual(leave(box, null, { diet: '빈 것' }), box); // 두 번째 resetAll 이 덮지 않는다
  assert.deepEqual(Object.keys(leave(box, 'c', { diet: '한 끼' })), ['b', 'c']);
  assert.deepEqual(forget(box, 'a'), { b: { diet: '세 끼' } });
  assert.deepEqual(forget(undefined, 'a'), {});
});

test('예전에 저장된 무리한 다짐은 읽을 때 버린다', () => {
  assert.equal(normYear({ vow: { on: '2027-01-01', text: '2주 안에 10kg 빼기' } }).vow, undefined);
  assert.equal(normYear({ vow: { on: '2027-01-01', text: '12개월 안에 10kg 빼기' } }).vow?.text, '12개월 안에 10kg 빼기');
});
