/**
 * 코치 답 언어(서버) — 영어 · 일본어 · 중국어 질문이 같은 길로 가는지, 고정 문장이 그 언어로 나오는지.
 * AI 를 부르지 않는 부분만 본다(의도 분류 · 안전 안내 · 응원/경고 문장 · 금지어 · 알레르기 거르기).
 * 실제 AI 답이 그 언어로 오는지는 여기서 못 본다 — 프롬프트에 언어 블록이 붙는지만 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { route, safetyReply, injuryNote, asksFasterLoss, mentionsInjury } from '../../../functions/src/coach/intent';
import { langOf } from '../../../functions/src/coach/en';
import { pickCheer, finishCoach, isFallbackReply } from '../../../functions/src/coach/answer';
import { checkText } from '../../../functions/src/coach/validate';
import { allergyRegex } from '../../../functions/src/engine/allergy';
import { FALLBACK_REPLY_ZH, LANG_BLOCK_ZH } from '../../../functions/src/coach/zh';

const HANGUL = /[가-힣]/;
const KANA = /[ぁ-んァ-ヶ]/;

test('답 언어 — 앱이 보낸 lang 을 그대로 받는다(모르는 값은 한국어)', () => {
  assert.equal(langOf('en'), 'en');
  assert.equal(langOf('ja'), 'ja');
  assert.equal(langOf('zh'), 'zh');
  assert.equal(langOf('fr'), 'ko');
  assert.equal(langOf(undefined), 'ko');
});

test('의도 분류 — 같은 뜻의 질문은 세 언어 모두 같은 의도', () => {
  const cases: [string, string, string, string][] = [
    ['diet', 'What should I eat for dinner?', '夕食は何を食べればいいですか？', '晚餐吃什么好？'],
    ['workout', 'What should I train today?', '今日は何をトレーニングすればいいですか？', '今天练什么？'],
    ['progress', "My weight isn't dropping. I'm stuck.", '体重が減らないです。停滞しています。', '体重一直不掉，进入平台期了。'],
    ['motivation', "I don't feel like working out, no motivation.", 'やる気が出ない、面倒です。', '今天不想练，没动力。'],
    ['app', 'Where can I cancel my subscription?', 'サブスクの解約はどこでできますか？', '在哪里取消订阅？'],
    ['injury', 'My right knee hurts.', '右の膝が痛いです。', '我右膝盖疼。'],
    ['emergency', "I can't breathe and my chest hurts.", '胸が痛くて息ができない。', '胸口疼，喘不过气。'],
  ];
  for (const [want, en, ja, zh] of cases) {
    assert.equal(route(en).intent, want, en);
    assert.equal(route(ja).intent, want, ja);
    assert.equal(route(zh).intent, want, zh);
  }
});

test('중국어 — 흔한 낱말이 부상 · 응급으로 새지 않는다', () => {
  // 痛苦(괴롭다) · 麻婆豆腐 · 心疼(아깝다) · 肌肉(근육)의 肉
  assert.equal(route('减肥太痛苦了，坚持不下去').intent, 'motivation');
  assert.equal(route('晚上吃麻婆豆腐可以吗？').intent, 'diet');
  assert.notEqual(route('蛋白粉好贵，好心疼').intent, 'injury');
  assert.equal(mentionsInjury('怎么增加肌肉量？'), false);
  // 근육통은 부상 안내로 가지 않는다 · 관절이 같이 나오면 부상
  assert.notEqual(route('昨天练腿，今天肌肉酸痛，还能练吗？').intent, 'injury');
  assert.equal(route('深蹲的时候膝盖酸痛').intent, 'injury');
  // 가슴 운동 중 어깨 통증은 응급이 아니다 · 가슴 통증은 응급
  assert.equal(route('练胸的时候肩膀痛').intent, 'injury');
  assert.equal(route('胸口有点闷，还有点疼').intent, 'emergency');
  // 아픈 곳을 빼고 짜 달라 → 운동 답(부상 부위 제외)
  const r = route('膝盖疼，除了深蹲还能练什么？');
  assert.equal(r.intent, 'workout');
  assert.equal(r.injury, true);
});

test('한자가 겹쳐도 서로의 묶음에 걸리지 않는다 — 일본어 근육통 · 중국어 가슴 운동', () => {
  // 일본어 '筋肉痛' 은 중국어 痛 에 걸려 부상이 되면 안 된다
  assert.notEqual(route('昨日の脚トレで筋肉痛がひどいです').intent, 'injury');
  assert.equal(mentionsInjury('筋肉痛です'), false);
  // 중국어 '胸肌酸痛' 은 일본어 CHEST(胸…痛)에 걸려 응급이 되면 안 된다
  assert.notEqual(route('昨天练完胸肌酸痛').intent, 'emergency');
  // 응급 낱말은 가나가 없어도(한자만 적은 일본어) 잡는다
  assert.equal(route('呼吸困難').intent, 'emergency');
  assert.equal(route('呼吸困难').intent, 'emergency');
});

test('안전 안내 — 그 언어로만 나온다(한글이 섞이지 않는다), 부위와 좌우를 넣는다', () => {
  const en = safetyReply('injury', 'My right knee hurts.', 'en');
  const ja = safetyReply('injury', '右の膝が痛いです。', 'ja');
  const zh = safetyReply('injury', '我右膝盖疼。', 'zh');
  assert.match(en.text, /right knee/);
  assert.match(ja.text, /右膝/);
  assert.match(zh.text, /右膝盖/);
  for (const r of [en, ja, zh, safetyReply('emergency', '', 'en'), safetyReply('emergency', '', 'ja'), safetyReply('emergency', '', 'zh')]) {
    assert.doesNotMatch(r.text + r.warning, HANGUL);
  }
  assert.doesNotMatch(zh.text + zh.warning, KANA);
  assert.match(safetyReply('emergency', '', 'zh').text, /119/);
  // 같은 질문에서 '더 적게 먹어 더 빨리'도 물으면 한 줄을 덧붙인다
  assert.equal(asksFasterLoss('膝盖疼。另外少吃点能瘦得更快吗？'), true);
  assert.match(safetyReply('injury', '膝盖疼。另外少吃点能瘦得更快吗？', 'zh').text, /不建议/);
  assert.equal(injuryNote('我右膝盖疼。', 'zh'), '说过右膝盖疼');
  assert.equal(injuryNote('今天好累', 'zh'), null);
});

test('응원 · 경고 · 기본 문장 — 중국어', () => {
  const base = { reply: '好的。', next: null, warning: null, cheer: null, meal: null } as never;
  assert.equal(pickCheer(base, { intent: 'motivation', win: null as never, lang: 'zh' }), '正因为难，才值得去做。');
  const out = finishCoach({ reply: '可乐尽量别喝。', next: null, warning: null, cheer: null, meal: null } as never,
    { intent: 'diet', focus: null as never, win: null as never, warnTarget: '탄산음료', lang: 'zh' });
  assert.equal(out.warning, '我知道不容易，但碳酸饮料一定要避开。');
  assert.equal(isFallbackReply(FALLBACK_REPLY_ZH), true);
  assert.doesNotMatch(FALLBACK_REPLY_ZH, HANGUL);
});

test('서버가 붙이는 한 문장(신호) — 일본어판이 있는 곳에는 중국어판도 있다', () => {
  const src = readFileSync('functions/src/coach/signals.ts', 'utf8');
  const ja = (src.match(/sayJa:/g) ?? []).length;
  const zh = (src.match(/sayZh:/g) ?? []).length;
  assert.ok(ja >= 11);
  assert.equal(zh, ja);
});

test('프롬프트 언어 블록 — 중국어 지시 · 화면 이름은 앱 사전과 같다', () => {
  assert.match(LANG_BLOCK_ZH, /^<lang>zh/);
  const ui = JSON.parse(readFileSync('src/i18n/zh/ui.json', 'utf8')) as Record<string, string>;
  for (const k of ['오늘', '운동', '코치', '식단', '내 몸', '설정', '체크인', '내 변화 프로젝트', '내 몸 맞추기']) {
    assert.ok(LANG_BLOCK_ZH.includes(`${k}=${ui[k]}`), `${k}=${ui[k]}`);
  }
  assert.match(readFileSync('functions/src/coach/prompt.ts', 'utf8'), /o\.lang === 'zh' \? \[LANG_BLOCK_ZH\]/);
});

test('금지어 — 결과 약속 · 분석/스캔 · 굶기 권유는 막고, 흔한 말은 통과', () => {
  const bad = ['保证能瘦5公斤', '这个方法一定能瘦', '应用会扫描你的身体', '可以断食试试'];
  for (const t of bad) assert.equal(checkText(t, []).ok, false, t);
  const fine = ['保证蛋白质的摄入，每餐都吃一点。', '不要断食，饿肚子会掉肌肉。'];
  for (const t of fine) assert.deepEqual(checkText(t, []).banned, [], t);
  // 데이터에 없는 숫자 — 중국어 단위도 본다
  assert.equal(checkText('今天吃2000千卡', [1800]).ok, false);
  assert.equal(checkText('今天吃1800千卡', [1800]).ok, true);
  assert.equal(checkText('蛋白质120克', [100]).ok, false);
});

test('알레르기 — 중국어로 적어도, 중국어 음식 이름을 거른다', () => {
  const milk = allergyRegex('牛奶')!;
  assert.ok(milk.test('希腊酸奶 150g'));
  assert.ok(milk.test('拿铁 1杯'));
  assert.ok(!milk.test('鸡胸肉 150g'));
  const egg = allergyRegex('鸡蛋')!;
  assert.ok(egg.test('水煮蛋 2个'));
  assert.ok(!egg.test('蛋白质'));
  // 한국어 칩으로 골랐어도 중국어 식단 카드에서 걸러진다
  assert.ok(allergyRegex('견과류')!.test('杏仁 20g'));
  // 고기를 안 먹는다 — 肌肉(근육)에는 걸리지 않고 鸡胸肉 에는 걸린다
  const veg = allergyRegex('素食')!;
  assert.ok(veg.test('鸡胸肉 150g'));
  assert.equal(allergyRegex('无'), null);
  assert.equal(allergyRegex('没有'), null);
});

test('너무 빠른 감량 고정 안내 · 플랜 · 식단 · 체크인 리포트 — 중국어 지시가 있다(서버 모듈은 firebase 를 물고 있어 글로 확인)', () => {
  const bp = readFileSync('functions/src/bodyProject.ts', 'utf8');
  assert.match(bp, /Record<'en' \| 'ja' \| 'zh'/);
  assert.match(bp, /headline: '减得太快了/);
  const idx = readFileSync('functions/src/index.ts', 'utf8');
  assert.match(idx, /if \(lang === 'zh'\) return \['m\(음식 구성\)과 tip 은 자연스러운 중국어 간체/);
  assert.match(idx, /rLang === 'zh' \?/);
  assert.match(idx, /const zh = planLang === 'zh';/);
});
