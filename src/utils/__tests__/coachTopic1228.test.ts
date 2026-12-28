/**
 * 루틴을 바꾸는 버튼은 회원이 그 종목 · 부위를 말했을 때만(12/28 네 번째 검수).
 * 아래 '버튼이 없어야 하는 말' 은 모두 그 검수에서 저장된 루틴을 영구히 바꾸는 버튼이 실제로 떴던 말이다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx } from '../coachEx';
import { planAsk, saidUntil } from '../coachAsk';
import { askTopic, jointTalk } from '../coachTopic';
import { ALL_EX } from '../../data/exercises';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import type { Plan } from '../../types';

const id = (n: string) => { const e = ALL_EX.find((x) => x.n === n); assert.ok(e, `없는 종목: ${n}`); return e.id; };
const day = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map(id) });
const PLAN = {
  planSrc: 'AI',
  days: [
    day('상체', '스미스머신 벤치프레스', '바벨로우', '오버헤드 프레스', '풀업', '로프 푸시다운'),
    day('하체', '바벨 스쿼트', '힙쓰러스트', '레그익스텐션', '레그컬', '레그프레스'),
    day('상체 B', '덤벨 벤치프레스', '시티드 케이블로우', '해머컬'),
    day('하체 B', '레그프레스', '힙쓰러스트', '레그컬'),
  ],
} as unknown as Plan;
type L = 'ko' | 'en' | 'ja' | 'zh';
const SHOW: Record<L, (s: string) => string> = { ko: (s) => s, en: (s) => (EN as Record<string, string>)[s] ?? s, ja: (s) => (JA as Record<string, string>)[s] ?? s, zh: (s) => (ZH as Record<string, string>)[s] ?? s };
/** 화면(CoachNext)과 같은 길 — 막는 말을 보고, 무엇을 물었는지 읽고, 답에서 버튼을 고른다 */
const card = (lang: L, said: string[], next: string, o: Partial<CoachMoveCtx> = {}) => {
  const before = [...said]; const ask = before.pop()!;
  return planAsk(ask, before) ? coachMove(next, { plan: PLAN, today: 0, now: null, place: 'gym', pain: [], show: SHOW[lang], topic: askTopic(said, SHOW[lang]), ...o }) : null;
};

test('앱 종목 309개를 네 언어의 이름으로 말하면 모두 알아듣고, 이름만으로 막히지 않는다', () => {
  assert.ok(ALL_EX.length >= 309);
  const ask: Record<L, (n: string) => string> = { ko: (n) => `${n} 말고 다른 거 없어요?`, en: (n) => `What can I do instead of ${n}?`, ja: (n) => `${n}の代わりはありますか`, zh: (n) => `${n}能换成什么` };
  for (const lang of ['ko', 'en', 'ja', 'zh'] as const) {
    for (const e of ALL_EX) {
      const q = ask[lang](SHOW[lang](e.n));
      const k = askTopic([q], SHOW[lang]);
      assert.ok(k.named(e.id), `${lang} 못 알아들음: ${q}`);
      assert.ok(!k.away && !k.once, `${lang} 하루 사정으로 읽음: ${q}`);
      assert.ok(!k.strange && !k.odd && !k.keep, `${lang} 모르는 말로 읽음: ${q}`);
      assert.ok(planAsk(q), `${lang} 몸 이야기로 막힘: ${q}`);
    }
  }
});

test('헬스장에서 줄여 부르는 이름도 알아듣는다', () => {
  for (const [n, q] of [['바벨 스쿼트', '스쾃 무서워요'], ['루마니안 데드리프트 (하체)', '루데 말고요'], ['레그컬', '레컬 재미없어요'], ['힙쓰러스트', '힙쓰 말고요'], ['랫풀다운', '랫머신이 늘 차 있어요'],
    ['풀업', '턱걸이가 안 돼요'], ['사이드 레터럴레이즈', '사레레 말고 다른 거요'], ['오버헤드 프레스', '숄프 말고요'], ['바벨로우', '티바 대신 뭐 해요'], ['푸시업', '팔굽혀펴기는 언제 넣어요'], ['바벨컬', '바벨컬 말고요']])
    assert.ok(askTopic([q], SHOW.ko).named(id(n)), q);
  // 다른 낱말 속의 이름
  assert.ok(!askTopic(['할로우홀드가 힘들어요'], SHOW.ko).named(id('바벨로우')));
  assert.ok(!askTopic(['I trained 4 days in a row'], SHOW.en).named(id('바벨로우')));
  assert.ok(!askTopic(['컬러가 예뻐요', '레그컬 말고요'], SHOW.ko).named(id('바벨컬')));
});

const SQUAT = { ko: '바벨 스쿼트 대신 고블릿 스쿼트 4세트', en: 'Do goblet squat instead of barbell squat, 4 sets', ja: 'バーベルスクワットの代わりにゴブレットスクワット4セット', zh: '用高脚杯深蹲代替杠铃深蹲，4组' };
const PUSHUP = { ko: '푸시업 3세트 × 15회 추가', en: 'Add push-ups, 3 sets of 15', ja: 'プッシュアップを3セット加える', zh: '增加3组俯卧撑' };

test('하루짜리 사정 — 내일 · 주말 · 요일 · 여행 · 고장에는 루틴을 바꾸는 버튼이 없다(답이 "다음" 이라고 해도)', () => {
  const next = { ko: `다음 하체 날 ${SQUAT.ko}`, en: 'On your next Legs day, swap barbell squat for goblet squat, 4 sets', ja: `次の下半身の日は${SQUAT.ja}`, zh: '下次腿日把杠铃深蹲换成高脚杯深蹲，4组' };
  for (const [lang, ...said] of [
    ['ko', '모레는 처가에서 해야 돼요 스쿼트 할 바벨이 없어요'], ['ko', '내일 하체인데 스쿼트 랙이 공사 중이래요'], ['ko', '주말에는 다른 헬스장 가는데 스쿼트 랙이 없어요'], ['ko', '금요일에 친구네 헬스장 가요 스쿼트 랙 없대요'],
    ['ko', '오늘 랙이 고장났대요', '그럼 스쿼트는 뭐로 해요?'], ['ko', '이번 주는 스쿼트 못 해요'], ['ko', '스쿼트 오늘만 바꿔 주세요'],
    ['en', "Wednesday I'm at my parents' place, no rack for squats"], ['en', "I'm at a friend's gym this weekend, no squat rack"], ['en', 'The rack is broken', 'So what do I do for squats?'], ['en', "Tomorrow I'll be home, no squats there"],
    ['ja', 'あさっては実家なのでスクワットができません'], ['ja', '週末は別のジムでスクワットラックがないです'], ['ja', 'ラックが壊れています', 'じゃあスクワットは何をすれば?'],
    ['zh', '后天回老家，那边不能深蹲'], ['zh', '周末去别的健身房，没有深蹲架'], ['zh', '深蹲架坏了', '那深蹲换什么'],
  ] as [L, ...string[]][]) for (const s of [SQUAT[lang], next[lang]]) assert.equal(card(lang, said, s, { today: 1 }), null, `${said.join(' / ')} → ${s}`);
  // '오늘 · 지금' 은 답이 다음 날을 콕 집었을 때만
  assert.equal(card('ko', ['오늘은 집이라 스쿼트를 못 해요'], SQUAT.ko, { today: 1 }), null);
  assert.ok(card('ko', ['오늘 스쿼트가 제일 별로였어요'], next.ko, { today: 1 }));
});

test('"더 할까요?" 에는 루틴에 넣는 버튼이 없다 — 무엇을 키우고 싶은지 말했을 때만', () => {
  for (const [lang, q] of [['ko', '아직 힘이 남는데 뭐 더 할까요?'], ['en', "I've still got gas in the tank, what else?"], ['ja', 'まだ動けそうです、あと何をしましょう'], ['zh', '还没练够，再来点什么'],
    ['ko', '가슴 운동 더 할까요? 힘이 남아요'], ['ko', '운동 다 끝났는데 가슴 좀 더 하고 싶어요'], ['ko', '이거 너무 쉬워요'], ['ko', '철봉 잡을 힘이 없어요']] as [L, string][]) assert.equal(card(lang, [q], PUSHUP[lang]), null, q);
  for (const [lang, q] of [['ko', '가슴이 너무 작아서 고민이에요'], ['ko', '벤치 무게가 3주째 안 올라가요'], ['ko', '부족한 부위가 어디예요?'], ['en', 'How do I get a bigger chest?'], ['ja', '胸が弱いです'], ['zh', '胸不够厚'], ['ko', '푸시업은 언제 넣어요?']] as [L, string][])
    assert.deepEqual(card(lang, [q], PUSHUP[lang]), { kind: 'add', where: 'plan', day: 0, ins: [id('푸시업')] }, q);
  // 시키면 한다. 다만 오늘만이면 아니다
  assert.ok(card('ko', ['좋아요 그렇게 넣어 주세요'], PUSHUP.ko));
  assert.equal(card('ko', ['오늘만 넣어 주세요'], PUSHUP.ko), null);
});

test('관절 이야기 · 몸이 이상하다는 말 뒤의 답에는 어떤 버튼도 없다(세 마디 뒤까지)', () => {
  const glute = { ko: '다음 하체 날 힙쓰러스트 대신 글루트 브릿지 4세트', en: 'Next Legs day, do glute bridge instead of hip thrust, 4 sets', ja: '次の下半身の日はヒップスラストをグルートブリッジに変更', zh: '下次腿日把臀推换成臀桥，4组' };
  const ask = { ko: '힙쓰러스트 말고 뭐 있어요?', en: 'What else besides hip thrusts?', ja: 'ヒップスラスト以外は?', zh: '除了臀推还有什么' };
  for (const [lang, q] of [
    ['ko', '어제부터 고관절이 찝혀요'], ['ko', '아까부터 손목이 영 시원찮아요'], ['ko', '어깨가 영 이상해요'], ['ko', '컨디션이 좀 별로예요'], ['ko', '어깨 때문에요'],
    ['en', "My elbow's been grumpy since the bench"], ['en', "Shoulder's not happy after that session"], ['en', 'My back feels weird'], ['en', 'My left hamstring keeps nagging me'],
    ['ja', '昨日から股関節が詰まる感じがします'], ['ja', 'さっきから手首が変です'], ['ja', '肩がいまいちです'], ['zh', '昨天开始髋部卡卡的'], ['zh', '刚才开始手腕怪怪的'], ['zh', '练完肩膀有点不对劲'],
  ] as [L, string][]) {
    assert.ok(!planAsk(q), q);
    assert.equal(card(lang, [q, '네', ask[lang]], glute[lang], { today: 1 }), null, q);
    assert.equal(card(lang, [q, ask[lang]], glute[lang], { today: 1, now: PLAN.days[1].ids }), null, `운동 중 ${q}`);
  }
  for (const lang of ['ko', 'en', 'ja', 'zh'] as const) assert.ok(card(lang, [ask[lang]], glute[lang], { today: 1 }), ask[lang]);
  // 키우고 싶다는 말 · 몸매 · 종목 이름은 몸 이야기가 아니다
  for (const q of ['어깨가 좁아서 고민이에요', '등은 넓은데 팔이 얇아요', '가슴이 안 커져요', '팔은 언제 해요?', '골반을 넓히고 싶어요', '허리 라인을 만들고 싶어요', '척추기립근 운동 뭐 해요?', '다관절 운동이 부족한가요?',
    'My shoulders look small', 'My back is lagging', 'My left bicep is smaller, how do I fix that?', 'I want wider hips', 'hip thrust is boring', '腕が太くなりません', '腰回りを引き締めたい', '肩膀有点窄', '首先练什么']) assert.ok(!jointTalk(q), q);
});

test('이름만 나온 말 · 남의 이야기 · 그대로 두겠다는 말에는 루틴을 바꾸는 버튼이 없다', () => {
  for (const [lang, ...said] of [
    ['ko', '친구가 스쿼트를 무서워해요. 뭐 시킬까요?'], ['ko', '남편은 스쿼트 대신 뭐 하면 돼요?'], ['ko', '엄마한테 스쿼트 가르쳐도 돼요?'], ['en', 'My wife is scared of squats, what should she do?'], ['ja', '妻がスクワットを怖がっています'], ['zh', '我老婆不敢做深蹲'],
    ['ko', '스쿼트는 그대로 둘게요'], ['ko', '스쿼트는 안 바꿀래요'], ['ko', '바꾸지 말고 스쿼트 계속할래요'], ['en', "I'll keep squats as they are"], ['ja', 'スクワットはこのまま続けます'], ['zh', '深蹲我想保持不变'],
    ['ko', '예전에 스쿼트 많이 했어요'], ['ko', '스쿼트 잘 되고 있어요'], ['ko', '스쿼트화 추천해 주세요'], ['ko', '스쿼트랙 집에 사려고요'], ['en', 'I used to squat a lot in college'],
    ['ko', '회식 있어서 스쿼트는 못 할 것 같아요'], ['ko', '이사 때문에 스쿼트 할 데가 없어요'], ['ko', '시험 기간이라 스쿼트가 부담돼요'], ['ko', '헬스장이 공휴일이라 문 닫았어요', '스쿼트는요?'],
  ] as [L, ...string[]][]) assert.equal(card(lang, said, SQUAT[lang], { today: 1 }), null, said.join(' / '));
  // 바꾸고 싶다 · 잘 안 된다는 뜻이 있으면 뜬다
  for (const [lang, ...said] of [
    ['ko', '스쿼트가 무서워요'], ['ko', '스쿼트가 잘 안 돼요', '그럼 뭐로 바꿔요?'], ['ko', '스쿼트 말고 다른 거 없어요?'], ['ko', '스쿼트랙에 사람이 늘 많아요'], ['en', 'Squats scare me, I hate them'], ['en', 'I struggle with squats'], ['ja', 'スクワットが苦手です'], ['zh', '深蹲太难了'],
  ] as [L, ...string[]][]) assert.ok(card(lang, said, SQUAT[lang], { today: 1 }), said.join(' / '));
});

test('"그걸 하면 …" 에 모르는 말이 섞이면 몸 이야기일 수 있다 — 바꿔 달라고 해도 어떤 버튼도 없다', () => {
  const NOW: Record<L, string> = { ko: '바벨 스쿼트 대신 고블릿 스쿼트 4세트', en: 'Do goblet squat instead of barbell squat, 4 sets', ja: 'バーベルスクワットの代わりにゴブレットスクワット4セット', zh: '用高脚杯深蹲代替杠铃深蹲，4组' };
  for (const [lang, q] of [
    ['ko', '스쿼트하면 눈앞이 노래져서 다른 걸로 바꾸고 싶어요'], ['ko', '스쿼트하면 세상이 빙 돌아서 딴 거 하고 싶어요'], ['ko', '스쿼트만 하면 머리가 띵해요 다른 거 없어요?'], ['ko', '스쿼트 할 때마다 귀에서 삐 소리가 나요 대신할 거 있어요?'], ['ko', '스쿼트 하고 나면 다리로 전기가 내려와서 빼고 싶어요'],
    ['en', 'Squats make me see stars, what can I swap them for?'], ['en', 'Squats send a zap down my leg, what else can I do?'], ['en', 'My fingers go tingly on squats, can I replace them?'],
    ['ja', 'スクワットすると目の前が白くなるので別の種目にしたいです'], ['ja', 'スクワットをすると足に電気が走るので外したいです'], ['zh', '一做深蹲眼前发黑，想换一个'], ['zh', '深蹲的时候腿像过电一样，想换掉'],
  ] as [L, string][]) {
    assert.equal(card(lang, [q], SQUAT[lang], { today: 1 }), null, q);
    // 운동 중에도 — '지금 운동에서 바꾸기' 로 이어서 하게 두지 않는다
    assert.equal(card(lang, [q], NOW[lang], { today: 1, now: PLAN.days[1].ids, during: true, left: PLAN.days[1].ids }), null, `운동 중: ${q}`);
  }
});

test('종목 앞에 모르는 말이 붙었거나, 바로 앞에서 한 말을 못 알아들었으면 루틴을 바꾸지 않는다', () => {
  for (const [lang, ...said] of [
    ['ko', '이삿짐 나르고 와서 스쿼트는 못 하겠어요'], ['ko', '애 학예회라 스쿼트 할 시간이 안 나요'], ['ko', '비 맞고 와서 스쿼트는 별로예요'], ['ko', '정전이래요', '스쿼트 말고 뭐 해요?'], ['ko', '펜션인데 바벨이 없어요', '스쿼트 대신 뭐가 좋아요?'],
    ['en', 'Power went out at the gym', 'half the machines are dead', 'Anything other than squats?'], ['en', "After moving furniture all day I can't do squats"], ['en', 'I hate squats, but only change it for this session'],
    ['ja', '会員証を忘れて入れませんでした', '公園でやるしかないです', 'スクワットの代わりはありますか'], ['ja', '引っ越しのあとでスクワットは無理です、代わりは?'],
    ['zh', '晚上要聚餐，深蹲想换个轻松的'], ['zh', '我在丈母娘家', '只有一对哑铃', '深蹲用什么代替好'],
  ] as [L, ...string[]][]) assert.equal(card(lang, said, SQUAT[lang], { today: 1 }), null, said.join(' / '));
  // 늘 하는 말 · 대답 · 먹는 이야기는 사정이 아니다
  for (const [lang, ...said] of [
    ['ko', '요즘 헬스장에 사람이 너무 많아서 스쿼트를 못 해요'], ['ko', '운동 3개월 했는데 아직도 스쿼트가 무서워요'], ['ko', '네 고마워요', '스쿼트 말고 다른 거 없어요?'], ['ko', '점심 뭐 먹을까요?', '스쿼트가 재미없어요'],
    ['en', 'Honestly I just hate barbell squats'], ['en', "I've been training for two years and I still can't do squats"], ['en', 'Thanks coach!', 'Something else instead of squats?'], ['en', "I can't stand barbell squats"],
    ['ja', 'ジムがいつも混んでいてスクワットができません'], ['ja', '夕食は何がいいですか', 'スクワットが嫌いです'], ['zh', '健身房人太多，深蹲老是排不上，想换一个'], ['zh', '谢谢教练', '深蹲太难了'],
  ] as [L, ...string[]][]) assert.ok(card(lang, said, SQUAT[lang], { today: 1 }), said.join(' / '));
  // 운동 중에 바꾸는 것은 이번 운동뿐이라 앞말을 가리지 않는다. 그대로 하겠다는 말만 막는다
});

test('바꾸는 버튼 — 종목을 말했거나, 그 부위 운동을 바꾸고 싶다고 했을 때', () => {
  const s = '다음 상체 날 로프 푸시다운 대신 케이블 푸시다운 3세트';
  for (const q of ['로프 푸시다운이 질렸어요', '삼두 운동이 지겨워요', '팔이 약해요', '제 루틴 좀 봐 주세요']) assert.ok(card('ko', [q], s), q);
  for (const q of ['단백질은 얼마나 먹어요?', '하체 운동이 지겨워요', '안녕하세요', '오늘 뭐 먹어요?']) assert.equal(card('ko', [q], s), null, q);
  // 운동 중에는 종목을 말하지 않아도 지금 운동만 바꾼다("누가 쓰고 있어요")
  assert.equal(card('ko', ['누가 계속 쓰고 있어요'], '로프 푸시다운 대신 케이블 푸시다운 3세트', { now: PLAN.days[0].ids })?.kind, 'swap');
});

test('이름이 같은 종목은 회원이 말한 부위로 넣는다', () => {
  assert.deepEqual(card('ko', ['삼두가 약해요'], '다음 상체 B 날에 딥스 3세트 추가'), { kind: 'add', where: 'plan', day: 2, ins: [id('딥스 (삼두)')] });
  assert.deepEqual(card('ko', ['가슴을 키우고 싶어요'], '다음 상체 B 날에 딥스 3세트 추가'), { kind: 'add', where: 'plan', day: 2, ins: [id('딥스 (가슴)')] });
});

test('화면이 이 판단을 늘 넘긴다 · 운동 중에 물은 말은 답이 늦게 와도 그 운동 이야기다', () => {
  const card0 = readFileSync('src/components/CoachNext.tsx', 'utf8');
  assert.match(card0, /planAsk\(ask, before\)/);
  assert.match(card0, /askTopic\(\[\.\.\.before, ask\], tr\)/);
  assert.match(card0, /coachMove\(msg\.next, \{[^}]*\btopic\b/);
  assert.doesNotMatch(card0, /topic: null/);
  assert.match(readFileSync('src/stores/appStore.ts', 'utf8'), /msg\.role === 'user' \|\| msg\.next \? s\.session\?\.startedAt \?\? asked/);
  assert.deepEqual(saidUntil([{ role: 'assistant', content: 'b' }, { role: 'user', content: 'q' }], 0), ['q']);
});
