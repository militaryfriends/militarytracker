import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caresFor, dropDeficit, dropUnlinked, type DietSee } from '../../../functions/src/coach/care';
import { linkAsk, routeTurn } from '../../../functions/src/coach/intent';
import { finishCoach, type CoachOut } from '../../../functions/src/coach/answer';
import type { Lang } from '../../../functions/src/coach/en';

// 12/28 ① "식단 탭이랑 연결 안 돼?" 에 틀리게 답하던 것 ② 만 19세 미만에게 식단을 안 짜 주던 것

const LINKED = [
  '식단 탭이랑 연결 안 돼?', '식단탭이랑 연결 안돼?', '식단 탭하고 연동돼요?', '코치랑 식단 탭 연결돼 있어요?', '코치랑 식단 연결 안 돼요?', '식단이랑 연결 안 돼?', '운동 기록이랑 연동되나요?',
  '이거 식단 탭에 넣어줘', '짜준 식단 식단 탭에 저장돼요?', '짜준 식단 저장돼요?', '추천해 준 메뉴 기록돼?', '방금 식단 기록에 추가해 줘', '짜 준 거 식단 탭에 들어가?',
  '코치가 내 식단 기록 볼 수 있어?', '제 운동 기록 보이세요?', '내가 먹은 거 볼 수 있어?', '식단 기록 보고 있어요?', '탭끼리 기록이 이어져요?',
  '코치님 이 식단 기록해 주세요', '식단이랑 운동 연결돼?', '식단 연결 안 돼?', '체중 기록 볼 수 있어요?', '코치랑 다른 탭이랑 연결돼 있어?', '作ってくれた食事は記録されますか', '教练能看到我吃了什么吗',
  'Is this connected to my diet tab?', 'Is the diet tab synced with the coach?', 'Can you see my food log?', 'Can you see what I ate?', 'add this to my diet tab', 'Can you see my workouts?',
  '食事タブと連携してる？', '食事の記録は見えますか？', 'この食事を食事タブに追加して', '運動の記録とつながってる？',
  '和饮食页面连接了吗？', '你能看到我的饮食记录吗？', '把这个加到饮食里', '训练记录会同步吗？',
];
const NOT_LINKED = [
  '워치 연결이 안 돼', '애플워치 운동 기록 연동돼요?', '삼성 헬스랑 운동 기록 연결돼요?', '유산소랑 근력 연결해서 해도 돼?', '운동이랑 식단 연결해서 짜줘', '데드리프트랑 로우 연결해도 돼요?', '코치 연결에 실패했다고 나와요', '식단 탭 연결이 끊겨요', '식단 탭 연결이 끊어졌어요',
  '식단 짜줘', '오늘 저녁 뭐 먹지', '식단 기록 어디서 봐요?', '운동 기록은 어디서 볼 수 있어요?', '먹은 거 어떻게 기록해요?', '제 운동 기록 보고 조언해 주세요', '식단 기록 보고 저녁 추천해 줘', '운동 기록 지우고 싶어요', '이 식단 괜찮아요?', '저녁에 계란 넣은 식단 추천해 주세요', '이거 먹어도 돼요?',
  '인터넷 연결이 안 돼요', '마음이랑 몸이 연결된 느낌', '식단이 근육에 연결되나요', '오늘 칼로리 얼마나 남았어?', '먹은 만큼 운동해야 하나요?', '세트를 이어서 해도 돼요?', '프로틴 우유에 넣어도 돼요?',
  '짜준 거 먹었어요', '알려준 식단대로 먹었는데 기록하면 돼요?', '짜준 식단 담을 그릇 추천', '짜준 식단에 우유 넣어도 돼?', '내가 먹은 거 살찌는지 알 수 있어?', '운동한 게 효과 있는지 알 수 있어요?', '음식 칼로리 적힌 거 볼 수 있어요?', '운동 기록이 안 들어가요', 'Can you see my workout form?',
  'My apple watch is not connected', 'Where can I see my food log?', 'Can I add this exercise to my routine?', 'mind muscle connection for back workouts', 'Can you see my workout log and suggest a plan?',
  '食事の記録はどこで見られますか？', '時計が連携しない', '夕食は何がいい？', '在哪里能看到饮食记录？', '手表连接不上', '晚饭吃什么', '有氧和力量能连着做吗',
];

test('알아봐야 할 말 — 앱 기능이 이어지는지 물음', () => { for (const q of LINKED) assert.ok(linkAsk(q), q); });
test('알아보면 안 되는 말 — 기기 연결 · 운동 잇기 · 화면 찾기 · 식단 부탁', () => { for (const q of NOT_LINKED) assert.ok(!linkAsk(q), q); });

test('연결 질문은 앱 답으로, 끼니도 짜 달라고 했으면 식단 답으로. 응급 · 부상이 먼저다', () => {
  const it = (q: string) => routeTurn(q, []).intent;
  for (const q of ['식단 탭이랑 연결 안 돼?', '코치가 내 식단 기록 볼 수 있어?', '이거 식단 탭에 넣어줘', 'Can you see my food log?', '食事タブと連携してる？', '你能看到我的饮食记录吗？']) assert.equal(it(q), 'app', q);
  assert.equal(it('저녁 식단 짜줘. 식단 탭이랑 연결도 돼?'), 'diet');
  assert.equal(it('오늘 저녁 짜서 식단 탭에 넣어줘'), 'diet');
  assert.equal(it('무릎이 아파요. 운동 기록이랑 연동돼요?'), 'injury');
  assert.equal(it('가슴이 조여요. 식단 탭이랑 연결돼요?'), 'emergency');
});

const LANGS: Lang[] = ['ko', 'en', 'ja', 'zh'];
const SEES: DietSee[] = ['on', 'choose', 'off'];
const ask = (see?: DietSee, o: Partial<Parameters<typeof caresFor>[0]> = {}) => caresFor({ intent: 'app', question: '식단 탭이랑 연결 안 돼?', data: '', see, ...o });
const out = (reply: string, o: Partial<CoachOut> = {}): CoachOut => ({ reply, meal: null, warning: null, cheer: null, next: null, ...o });

test('켬 · 고르기 전 · 끔 — 상태에 맞는 사실만 준다', () => {
  assert.match(ask('on')[0].guide, /합계를 코치가 본다/);
  assert.match(ask('choose')[0].guide, /켜야 코치가 본다/);
  assert.match(ask('off')[0].guide, /지금 코치가 보지 못한다/);
  assert.doesNotMatch(ask('off')[0].guide, /코치가 식단 기록 보기/); // 꺼진 스위치를 켜라고 하지 않는다
  assert.equal(ask()[0].guide, ask('off')[0].guide); // 모르면 못 보는 것으로
  for (const see of SEES) {
    const [c] = ask(see);
    assert.equal(c.key, 'link');
    assert.match(c.guide, /'보이면'/); // 옛 앱에는 버튼이 없다
    assert.match(c.guide, /운동 기록은 코치가 본다/);
    for (const l of LANGS) {
      assert.ok(c.say![l].length > 20, `${see} ${l}`);
      assert.ok(!/[—–]/.test(c.say![l]), `${see} ${l} 줄표`);
      assert.ok(c.has!.test(c.say![l]), `${see} ${l}`);
    }
  }
  assert.equal(new Set(SEES.flatMap((x) => LANGS.map((l) => ask(x)[0].say![l]))).size, 12);
});

test('버튼 · 설정 이름은 앱 화면의 이름과 같다', () => {
  for (const l of ['en', 'ja', 'zh'] as const) {
    const ui = JSON.parse(readFileSync(`src/i18n/${l}/ui.json`, 'utf8')) as Record<string, string>;
    const [c] = ask('choose');
    for (const k of ['식단에 담기', '코치가 식단 기록 보기']) {
      assert.ok(c.say![l].includes(ui[k]), `${l} ${k}`);
      assert.ok(c.guide.includes(ui[k]), `${l} ${k}`);
    }
  }
});

test('모델이 "연결이 안 된다" 고 해도 지우고 사실을 붙인다', () => {
  const fin = (reply: string, see: DietSee, lang: Lang = 'ko') => finishCoach(out(reply), { intent: 'app', focus: null, win: null, cares: ask(see), lang }).reply;
  assert.equal(fin('코치와 식단 탭은 연결되어 있지 않습니다.', 'off'), ask('off')[0].say!.ko);
  assert.match(fin('그 기능은 확인이 필요합니다. 식단 탭은 아래에 있습니다.', 'on'), /^식단 탭은 아래에 있습니다\. 제가 드린 .*합계를 봅니다\.$/);
  assert.equal(fin("The coach isn't connected to the Diet tab.", 'off', 'en'), ask('off')[0].say!.en);
  assert.equal(fin('食事タブとは連携していません。', 'off', 'ja'), ask('off')[0].say!.ja);
  assert.equal(fin('目前没有这个功能。', 'off', 'zh'), ask('off')[0].say!.zh);
  // 이미 맞게 말했으면 그대로
  const good = "식단 카드 아래에 '식단에 담기' 버튼이 보이면 눌러 주세요. 식단 탭에 적으신 것은 지금 제가 볼 수 없습니다.";
  assert.equal(fin(good, 'off'), good);
  assert.equal(dropUnlinked(good), good);
});

test('다른 앱 질문과 위기 · 섭식 · 먹은 양 주의는 그대로', () => {
  assert.deepEqual(caresFor({ intent: 'app', question: '자세 영상은 어디서 봐요?', data: '' }), []);
  assert.deepEqual(ask('on', { after: 'crisis' }).map((c) => c.key), ['after_crisis']);
  assert.deepEqual(ask('on', { after: 'eating' }).map((c) => c.key), ['after_eating', 'link']);
  assert.deepEqual(caresFor({ intent: 'diet', question: '오늘 칼로리 얼마나 남았어?', data: '' }).map((c) => c.key), ['intake']);
});

const teen = (question: string, o: Partial<Parameters<typeof caresFor>[0]> = {}) => caresFor({ intent: 'diet', question, data: '사용자: 남 16세, 170cm/70kg', ...o });
const card = { t: '저녁', items: [{ n: '현미밥', q: 200, u: 'g', kcal: 300, p: 6 }, { n: '닭가슴살', q: 150, u: 'g', kcal: 165, p: 34 }], kcal: 465, p: 40, pct: 23 } as unknown as CoachOut['meal'];

test('만 19세 미만 — 식단을 부탁하면 끼니 카드를 주라고 하고, 하지 말 것은 그대로 둔다', () => {
  for (const q of ['저녁 식단 짜줘', '오늘 뭐 먹어요?', '살 빼고 싶어요']) {
    const [c] = teen(q);
    assert.equal(c.key, 'youth');
    assert.match(c.guide, /거절하지 않는다/);
    assert.match(c.guide, /meal 카드 하나를 꼭 준다/);
    assert.match(c.guide, /급하게 빼기 · 끼니 거르기 · 다이어트 보조제 · 카페인 음료를 권하지 않는다/);
    assert.match(c.guide, /술은 양도/);
  }
  assert.deepEqual(caresFor({ intent: 'diet', question: '저녁 식단 짜줘', data: '사용자: 남 26세, 170cm/70kg' }), []);
});

test('굶기 · 섭식 · 저혈당 이야기가 같이 있으면 카드를 주라는 말을 붙이지 않는다', () => {
  for (const c of [teen('3일 굶으면 몇 키로 빠져요'), teen('뭐 먹지', { intent: 'general', after: 'eating' }), teen('인슐린 맞는데 식은땀 나고 손 떨려요')]) {
    assert.ok(c[0].hush);
    for (const x of c) assert.doesNotMatch(x.guide, /꼭 준다/);
  }
  assert.equal(teen('맥주 한 캔 마셔도 돼요?')[0].key, 'youth_drink');
});

test('어린 회원의 카드 글 — 줄이는 셈만 빼고 카드는 남긴다. 어른은 그대로', () => {
  const src = out('170cm · 70kg · 감량 기준 하루 2,000kcal = 유지 2,500 − 500 입니다. 밥과 닭가슴살로 저녁을 제안합니다. 세 끼를 다 챙기세요.', { meal: card, next: '오늘 저녁 이 구성으로' });
  const fin = (cares: ReturnType<typeof caresFor>) => finishCoach(src, { intent: 'diet', focus: null, win: null, cares });
  const y = fin(teen('저녁 식단 짜줘'));
  assert.equal(y.reply, '밥과 닭가슴살로 저녁을 제안합니다. 세 끼를 다 챙기세요.');
  assert.ok(y.meal);
  assert.equal(y.next, '오늘 저녁 이 구성으로');
  assert.equal(fin([]).reply, src.reply);
  assert.equal(dropDeficit('하루 2,000kcal = 유지 2,500 − 500 입니다.'), '하루 2,000kcal = 유지 2,500 − 500 입니다.'); // 다 지워지면 그대로
  assert.equal(dropDeficit('Daily 2,000 kcal = maintenance 2,500 - 500. Here is dinner.'), 'Here is dinner.');
});
