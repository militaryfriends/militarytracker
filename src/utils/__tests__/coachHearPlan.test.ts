import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAsk, askedRoutine, exInReply, hearAvoid, hearKit, hearMove, hearWeight, type MoveCtx } from '../coachHearPlan';
import type { Plan } from '../../types';

const plan = { planSrc: 'local', days: [{ name: '가슴', focus: '', ids: ['bench', 'incdbpress', 'pushdown'] }, { name: '하체', focus: '', ids: ['squat', 'legpress', 'legcurl'] }] } as unknown as Plan;
const c: MoveCtx = { plan, today: 0, ids: plan.days[0].ids, place: 'gym', pain: [], show: (x) => x };
const mv = (q: string) => { const m = hearMove(q, c); return m ? `${m.scope ?? '-'}${m.day !== undefined ? `@${m.day}` : ''} +${m.add} -${m.drop} ~${m.swap.map((x) => x.join('>'))}` : null; };

test('앞에서 말한 것을 넣어 달라는 말', () => {
  const rows: [string, string | null][] = [
    ['코치야 지금까지 내가 말한 식단들 식단탭에 반영해줘', 'diet'], ['잘 정리해서 오늘의 루틴에 추가해줘', 'plan'], ['방금 말한 거 반영해줘', 'any'],
    ['오늘 먹은 거 식단에 기록해 주세요', 'diet'], ['이거 오늘 루틴에 추가해줘', 'plan'], ['네가 추천한 운동 루틴에 넣어줘', 'plan'], ['log everything I ate today', 'diet'],
    ['하체 루틴 짜서 넣어줘', null], ['식단 짜줘', null], ['오늘 뭐 먹지', null], ['스쿼트 추가해줘', null], ['점심에 먹을 메뉴 추천해줘', null], ['반영하지 마', null],
  ];
  assert.deepEqual(rows.map(([q]) => [q, applyAsk(q)]), rows);
});
test('운동 넣기 · 빼기 · 바꾸기', () => {
  const rows: [string, string | null][] = [
    ['푸시업이랑 플랭크 오늘 루틴에 추가해줘', 'today +pushup,plank - ~'], ['오늘 루틴에 푸시업 추가해줘', 'today +pushup - ~'], ['하체 날에 런지 추가해줘', 'plan@1 +lunge - ~'],
    ['앞으로 루틴에 플랭크 넣어줘', 'plan +plank - ~'], ['루틴에 플랭크 넣어줘', '- +plank - ~'], ['오늘 벤치프레스 빼줘', 'today + -bench ~'],
    ['벤치프레스 대신 덤벨 벤치프레스로 바꿔줘', '- + - ~bench>dbbench'], ['플랭크 추가해도 돼?', null], ['푸시업 어떻게 해?', null], ['플랭크 10초 더', null], ['내일 플랭크 추가해줘', null], ['무릎 아픈데 플랭크 추가해줘', null],
  ];
  assert.deepEqual(rows.map(([q]) => [q, mv(q)]), rows);
  assert.ok(askedRoutine('오늘 할 가슴 루틴 짜줘') && !askedRoutine('식단 추천해줘') && !askedRoutine('운동 힘들어'));
  assert.deepEqual(exInReply('오늘은 이렇게 해요.\n1. 푸시업 3세트\n2. 플랭크 3세트\n스쿼트는 피하세요', c, false), ['pushup', 'plank']);
});
test('운동 — 차례 · 말투가 다른 부탁, 그리고 부탁이 아닌 말', () => {
  const rows: [string, string | null][] = [
    ['벤치 빼고 티바로우 넣어줘', '- + - ~bench>tbarrow'], ['바벨로우 빼고 티바로우 넣어줘', null], ['벤치 자리가 없네요 오늘은 벤치프레스 대신 덤벨프레스로 바꿔주세요', 'today + - ~bench>dbbench'],
    ['벤치 빼고 딥스 넣어줘', '- + - ~bench>dipschest'], ['벤치프레스 대신 덤벨프레스로 바꿔줘 오늘만', 'today + - ~bench>dbbench'], ['레그컬은 이제 안할래요 루틴에서 빼주세요', 'plan@1 + -legcurl ~'],
    ['벤치 빼지 말고 인클라인만 빼줘', '- + -incdbpress ~'], ['어깨 아파서 그러는데 벤치 오늘만 빼줄래?', 'today + -bench ~'], ['플랭크 추가 ㄱㄱ 오늘', 'today +plank - ~'], ['플랭크 넣어주세요. 그리고 벤치프레스는 빼주세요', '- +plank -bench ~'],
    ['벤치프레스 한 세트 빼줘', null], ['벤치 빼지 말아줘', null], ['벤치프레스 넣을까 말까', null], ['벤치 빼줘. 아니다 그냥 둬', null], ['벤치프레스 빼도 돼?', null], ['어깨 아파서 벤치 말고 딥스 넣어줘', null], ['벤치 무게 올려줘', null], ['플랭크 뺐어', null],
  ];
  assert.deepEqual(rows.map(([q]) => [q, mv(q)]), rows);
});
test('체중 · 못 먹는 음식 · 기구', () => {
  const w: [string, number | null][] = [['오늘 몸무게 72.4kg', 72.4], ['아침에 재보니 71.8이야', 71.8], ['체중이 71.5로 줄었어', 71.5], ['체중 2kg 빠졌어', null], ['몸무게 70까지 빼고 싶어', null], ['친구가 몸무게 80kg야', null], ['벤치 80kg 들었어', null], ['키 175cm 몸무게 72kg이야', 72], ['몸무게 72kg이면 단백질 얼마나 먹어?', null], ['칠십이 키로 나왔어 체중', 72], ['방금 인바디 쟀는데 체중 71.9 골격근 34.2 체지방률 17', 71.9], ['대학때 몸무게 65키로였는데', null]];
  assert.deepEqual(w.map(([q]) => [q, hearWeight(q, 73)]), w);
  const a: [string, string][] = [['나 새우 못 먹어', '새우'], ['저 땅콩 알레르기 있어요', '땅콩'], ['유당불내증 있어요', '우유'], ['오이랑 가지 못 먹어요', '오이,가지'], ['오늘 점심 못 먹었어', ''], ['바빠서 아침을 못 먹어', ''], ['동생이 우유 못 먹어', ''], ['새우 못 먹나요?', ''], ['땅콩 먹으면 두드러기 나요 식단에서 빼주세요', '땅콩'], ['우유 마시면 배탈나서 못먹어요', '우유'], ['어릴때 계란 알레르기 있었는데 지금은 괜찮아요', '']];
  assert.deepEqual(a.map(([q]) => [q, hearAvoid(q, '').join()]), a);
  assert.deepEqual(hearAvoid('나 새우 못 먹어', '새우'), []);
  assert.deepEqual(hearKit('집에 덤벨이랑 밴드 있어', 'home', new Set(['bw'])), { add: ['db', 'band'], drop: [] });
  assert.deepEqual(hearKit('우리 헬스장에는 스미스머신이 없어요', 'gym', new Set(['sm', 'mc'])), { add: [], drop: ['sm'] });
  assert.equal(hearKit('오늘 헬스장에 덤벨이 없어', 'gym', new Set(['db'])), null);
  assert.equal(hearKit('집에 덤벨 있으면 좋겠다', 'home', new Set()), null);
});
