/** 코치가 루틴 · 기록 · 체중 · 식단을 한 벌로 읽는다 · 앞 대화에서 뜻있는 것만 고른다(2027-01-03) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planDaysOf, recordText, RECORD_MAX, volumeOf, type RecIn } from '../../../functions/src/coach/record';
import { askedExercises, datedTalk, pickTalk, RECENT, type TalkMsg } from '../../../functions/src/coach/talk';
import { alsoIntents, EDIT_Q } from '../../../functions/src/coach/intent';
import { editIn } from '../../../functions/src/coach/answer';
import { exByName } from '../exSearch';
import { hasDetail } from '../coachDetail';

const id = (n: string) => exByName(n, (x) => x)!;
const BENCH = id('벤치프레스');
const day = (k: number) => new Date(Date.parse('2027-01-03T00:00:00Z') - k * 86_400_000).toISOString().slice(0, 10);
const log = (k: number, w: number, reps = [10, 9, 8]) => ({ date: day(k), dayIdx: 0, dayName: '가슴', totalSets: reps.length, exercises: [{ id: BENCH, sets: reps.map((r) => ({ w, r })) }] }) as never;
const base = (o: Partial<RecIn> = {}): RecIn => ({
  today: '2027-01-03', level: 2, own: false, plan: planDaysOf([{ name: '가슴', ids: [BENCH], sets: { [BENCH]: 5 }, aim: { [BENCH]: { w: 62.5, r: 8 } } }]),
  logs: [], weights: [], meals: null, mealDays: 7, exNames: {}, ...o,
});

test('루틴은 회원이 정한 세트 · 무게까지 적는다(표의 3세트가 아니라)', () => {
  const t = recordText(base());
  assert.match(t, /벤치프레스 5세트/);
  assert.match(t, /62\.5kg × 8회로 정해 둠/);
});

test('운동 기록은 한 달 넘게, 짚은 종목은 더 오래된 것까지', () => {
  const logs = [2, 9, 20, 30, 45, 120, 200].map((k, i) => log(k, 70 - i * 2.5));
  const t = recordText(base({ logs }));
  for (const k of [2, 9, 20, 30, 45]) { const d = day(k); assert.ok(t.includes(`${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`), d); }
  const deep = recordText(base({ logs, deep: [BENCH] }));
  assert.ok(deep.length > t.length);
  assert.match(deep, /55kg/);
});

test('길어도 글자 수 상한 안에서 끝난다', () => {
  const logs = Array.from({ length: 56 }, (_, k) => ({ date: day(k), dayIdx: 0, dayName: '전신', totalSets: 40, exercises: Array.from({ length: 10 }, () => ({ id: BENCH, sets: Array.from({ length: 5 }, (_, i) => ({ w: 60 + i, r: 10 })) })) })) as never;
  assert.ok(recordText(base({ logs })).length <= RECORD_MAX + 200);
});

test('이상한 값은 받지 않는다', () => {
  assert.deepEqual(volumeOf([{ part: 'chest', sets: 9.5, goal: 14 }, { part: '<b>', sets: 1, goal: 1 }, { part: 'back', sets: 999, goal: 3 }, null]), [{ part: '가슴', sets: 9.5, goal: 14 }]);
  assert.deepEqual(volumeOf('x'), []);
  const d = planDaysOf([{ name: '<x>{y}', ids: [1, BENCH], sets: { a: 99 }, aim: { [BENCH]: { w: -1, r: 8 } } }])[0];
  assert.deepEqual([d.name, d.ids, d.sets, d.aim], ['xy', [BENCH], {}, { [BENCH]: { r: 8 } }]);
});

const talk = (...x: [string, string][]): TalkMsg[] => x.flatMap(([u, a]) => [{ role: 'user' as const, content: u }, { role: 'assistant' as const, content: a }]);
test('앞 대화는 최근 것과, 그보다 앞에서는 같은 이야기만', () => {
  const noise = Array.from({ length: 20 }, (_, i): [string, string] => [`오늘 저녁 메뉴 ${i} 어때요`, `메뉴 ${i} 좋아요`]);
  const list = [...talk(['목요일은 필라테스라 헬스장 못 가요', '알겠습니다']), ...talk(['벤치프레스 하면 왼쪽 어깨가 뻐근해요', '각도를 좁혀 보세요']), ...talk(...noise), { role: 'user' as const, content: '벤치프레스 무게 올려도 돼요?' }];
  const got = pickTalk(list, 30_000).map((m) => m.content);
  assert.ok(got.some((x) => x.includes('어깨가 뻐근')), '같은 종목 이야기');
  assert.ok(!got.some((x) => x.includes('필라테스')), '다른 이야기는 두고 온다');
  assert.ok(got.length <= RECENT * 2 + 2 * 8 + 1);
  assert.equal(got[got.length - 1], '벤치프레스 무게 올려도 돼요?');
  const when = pickTalk([...list.slice(0, -1), { role: 'user' as const, content: '하체는 무슨 요일에 하면 좋을까요' }], 30_000).map((m) => m.content);
  assert.ok(when.some((x) => x.includes('필라테스')), '낱말이 달라도 일정 이야기');
  assert.ok(pickTalk(list, 200).map((m) => m.content).join('').length <= 230);
});

test('날이 바뀐 말 앞에 날짜를 붙인다', () => {
  const t = datedTalk([{ role: 'user', content: 'a', on: '2026-12-28' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c', on: '2026-12-28' }, { role: 'user', content: 'd', on: '2027-01-03' }, { role: 'user', content: 'e', on: '2027-01-03' }], '2027-01-03');
  assert.deepEqual(t.map((m) => m.content), ['[12/28] a', 'b', 'c', 'd', 'e']);
});

test('물어본 종목 · 함께 든 주제 · 루틴을 고치는 말을 알아본다', () => {
  assert.deepEqual(askedExercises('벤치 정체기인데 어떡하죠', [BENCH, id('바벨 스쿼트')]), [BENCH]);
  assert.deepEqual(askedExercises('오늘 뭐 하지', [BENCH]), []);
  assert.ok(alsoIntents('운동 끝나고 뭐 먹어요?', 'workout').includes('diet'));
  assert.deepEqual(alsoIntents('안녕하세요', 'general'), []);
  assert.deepEqual(alsoIntents('세트 수는 어디서 바꿔요?', 'app'), [], '길을 묻는 말');
  assert.deepEqual(alsoIntents('루틴에 반영해 주세요 앱에', 'app'), ['workout']);
  for (const q of ['체스트프레스 4세트로 바꿔줘', '방금 말한 운동 루틴에 반영해 주세요', '주 4일로 늘리고 싶어요']) assert.ok(EDIT_Q.test(q), q);
  assert.ok(!EDIT_Q.test('오늘 점심 뭐 먹지'));
});

test('세트 수 · 무게 · 기한이 든 부탁은 앱이 혼자 받지 않고 코치가 읽는다', () => {
  for (const q of ['벤치프레스 5세트로 늘려줘', '다음 주 일요일까지는 집에서만 할게', '스쿼트 80kg 으로 바꿔줘', '무게 좀 올려줘', 'set bench to 5 sets', '来週まで家でやる']) assert.ok(hasDetail(q), q);
  for (const q of ['벤치프레스 오늘 루틴에 추가해줘', '푸시업 빼줘', '자유중량 위주로 바꿔줘']) assert.ok(!hasDetail(q), q);
});

test('모델이 적은 칸은 모양이 맞는 것만', () => {
  assert.equal(editIn({ kind: 'change', rows: [{ op: 'swap', ex: '벤치프레스' }] }, 'plan'), null);
  assert.equal(editIn({ kind: 'change', rows: [{ op: 'set', ex: '벤치프레스', sets: 4 }] }, 'body'), null);
  assert.deepEqual(editIn({ kind: 'build', days: 4 }, 'plan'), { kind: 'build', until: null, days: 4, rows: [] });
});
