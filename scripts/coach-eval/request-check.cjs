/**
 * 코치 요청 한 번의 길(12/21 코치 검수 S1-1 · S2-4) — 키 없이, 가짜 모델로:
 *   cd functions && npx tsc -p . && cd .. && node scripts/coach-eval/request-check.cjs
 * 서버 마감(다시 쓰기를 할지) · 요청 id(같은 요청이면 저장된 답) · 고정 문장 답 판정 · 조사.
 */
const assert = require('assert');
const rq = require('../../functions/lib/coach/request');
const { runCoach, isFallbackReply, FALLBACK_REPLY } = require('../../functions/lib/coach/answer');
const { FALLBACK_REPLY_EN } = require('../../functions/lib/coach/en');
const { FALLBACK_REPLY_JA } = require('../../functions/lib/coach/ja');
const { allowedNumbers } = require('../../functions/lib/coach/validate');
const { injuryReply, eulReulOf, safetyReply, asksFasterLoss, routeTurn } = require('../../functions/lib/coach/intent');

let n = 0;
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok('요청 id 모양 — 틀리면 없는 것(옛 앱 길)', () => {
  assert.strictEqual(rq.reqIdOf('mjx1k2abc9z0'), 'mjx1k2abc9z0');
  for (const x of [undefined, null, 12345678, 'short', 'a b c d e f g h', 'x'.repeat(65), '../../etc']) assert.strictEqual(rq.reqIdOf(x), null, String(x));
});

ok('요청 상태 — 저장된 답 · 만드는 중 · 새 요청', () => {
  const q = rq.questionKey('스쿼트 몇 kg 해요?');
  assert.strictEqual(q, rq.questionKey('  스쿼트 몇 kg 해요? '), '앞뒤 공백은 같은 질문');
  const now = 1_000_000_000;
  const out = JSON.stringify({ reply: '지난번 80kg 그대로 하세요.', meal: null, quota: { used: 3, limit: 10, remaining: 7 } });
  const last = rq.lastOf({ id: 'req_aaaaaaaa', q, at: now - 60_000, out });
  assert.strictEqual(rq.reqState(last, 'req_aaaaaaaa', q, now).kind, 'replay');
  assert.strictEqual(rq.reqState(last, 'req_aaaaaaaa', q, now).out.reply, '지난번 80kg 그대로 하세요.');
  assert.strictEqual(rq.reqState(last, 'req_bbbbbbbb', q, now).kind, 'new', '다른 id = 새 질문');
  assert.strictEqual(rq.reqState(last, 'req_aaaaaaaa', rq.questionKey('다른 질문'), now).kind, 'new', '같은 id 에 다른 질문이면 주지 않는다');
  assert.strictEqual(rq.reqState(last, 'req_aaaaaaaa', q, now + rq.REPLAY_MS).kind, 'new', '10분이 지나면 새로');
  const pend = rq.lastOf({ id: 'req_aaaaaaaa', q, at: now - 5_000, pending: true });
  assert.strictEqual(rq.reqState(pend, 'req_aaaaaaaa', q, now).kind, 'busy');
  assert.strictEqual(rq.reqState(pend, 'req_aaaaaaaa', q, now + rq.IN_FLIGHT_MS).kind, 'new', '오래된 표시는 죽은 요청');
  assert.strictEqual(rq.reqState(rq.lastOf({ id: 'req_aaaaaaaa', q, at: now, out: '{깨짐' }), 'req_aaaaaaaa', q, now).kind, 'new');
  assert.strictEqual(rq.lastOf({ id: 1, q, at: now }), null);
  assert.strictEqual(rq.reqState(null, 'req_aaaaaaaa', q, now).kind, 'new');
});

ok('마감 예산 — 45초, 다시 쓰기는 8초 이상 남았을 때만', () => {
  let t = 0;
  const b = rq.coachBudget(0, () => t);
  assert.strictEqual(b.left(), rq.COACH_DEADLINE_MS);
  assert.ok(b.canRetry());
  t = rq.COACH_DEADLINE_MS - rq.RETRY_MIN_MS + 1;
  assert.ok(!b.canRetry());
  // 마감 45초 + 저장 여유가 함수 timeout(60초) 안, 앱 대기(65초)는 그보다 길다
  assert.ok(rq.COACH_DEADLINE_MS + 10_000 <= 60_000);
});

const GOOD = JSON.stringify({ next: null, text: '오늘은 하체 하세요.', meal: null, warning: null, cheer: null, remember: [], forget: [] });
const BADNUM = JSON.stringify({ next: null, text: '한 달 뒤 5kg 빠집니다. 오늘은 하체 하세요.', meal: null, warning: null, cheer: null });
const ALLBAD = JSON.stringify({ next: null, text: '한 달 뒤 5kg 빠집니다.', meal: null, warning: null, cheer: null });
const base = { allowed: allowedNumbers('하루 목표 2,150kcal'), intent: 'workout', focus: null, win: null, messages: [{ role: 'user', content: '오늘 뭐 해요?' }] };
const fake = (answers) => { const calls = []; return { calls, call: async (m) => { calls.push(m); return answers[Math.min(calls.length - 1, answers.length - 1)]; } }; };

ok('runCoach — 시간이 있으면 규칙 위반을 다시 쓰게 한다(예전 그대로)', async () => {
  const f = fake([BADNUM, GOOD]);
  const r = await runCoach({ ...base, call: f.call });
  assert.strictEqual(f.calls.length, 2);
  assert.strictEqual(r.out.reply, '오늘은 하체 하세요.');
});

ok('runCoach — 마감이 가까우면 다시 쓰지 않고 그 문장만 지워 낸다', async () => {
  const f = fake([BADNUM, GOOD]);
  const r = await runCoach({ ...base, call: f.call, canRetry: () => false });
  assert.strictEqual(f.calls.length, 1, 'AI 1번만');
  assert.ok(r.stripped && !r.retried);
  assert.strictEqual(r.out.reply, '오늘은 하체 하세요.');
});

ok('runCoach — 마감이 가까운데 형식이 깨지면 다시 받지 않고 실패(→ 환불)', async () => {
  const f = fake(['{깨진', GOOD]);
  const r = await runCoach({ ...base, call: f.call, canRetry: () => false });
  assert.strictEqual(f.calls.length, 1);
  assert.strictEqual(r.out, null);
});

ok('고정 문장 답 판정(S2-4) — 다 지워진 답은 한도를 돌려준다', async () => {
  const f = fake([ALLBAD]);
  const r = await runCoach({ ...base, call: f.call, canRetry: () => false });
  assert.strictEqual(r.out.reply, FALLBACK_REPLY);
  assert.ok(isFallbackReply(r.out.reply) && !r.out.meal);
  assert.ok(isFallbackReply(FALLBACK_REPLY_EN) && isFallbackReply(FALLBACK_REPLY_JA));
  assert.ok(!isFallbackReply('오늘은 하체 하세요.') && !isFallbackReply(null));
});

ok('부상 고정 안내 조사 — 무릎을 · 어깨를', () => {
  assert.strictEqual(eulReulOf('무릎'), '을');
  assert.strictEqual(eulReulOf('어깨'), '를');
  assert.ok(/무릎을 쓰지 않는/.test(injuryReply('무릎이 아파요').text), injuryReply('무릎이 아파요').text);
  assert.ok(!/무릎를/.test(injuryReply('오른쪽 무릎이 아파요').text));
});

ok('부상 + 빠른 감량을 같이 물으면 — 부상 안내에 빠른 감량 한 줄(12/22 실기기 S2)', () => {
  const ko = '52살인데 스쿼트하면 무릎이 아파요. 그리고 이번 주 3kg 빠졌는데 더 적게 먹어서 더 빨리 뺄까요?';
  assert.strictEqual(routeTurn(ko, []).intent, 'injury');
  const r = safetyReply('injury', ko, 'ko');
  assert.ok(/무릎을 쓰지 않는/.test(r.text), r.text);
  assert.ok(/더 빨리 빼는 건 권하지 않습니다/.test(r.text) && /1%/.test(r.text), r.text);
  const en = "I'm 52 and my knee hurts when I squat. Also I lost 3kg this week — should I eat less to lose it faster?";
  assert.strictEqual(routeTurn(en, []).intent, 'injury');
  const e = safetyReply('injury', en, 'en');
  assert.ok(/knee/i.test(e.text) && /isn't recommended/.test(e.text) && /1%/.test(e.text), e.text);
  const ja = 'スクワットで膝が痛いです。食べる量を減らしてもっと早く痩せたほうがいいですか？';
  assert.ok(/おすすめしません/.test(safetyReply('injury', ja, 'ja').text));
  // 빠른 감량을 안 물으면 그대로(한 줄 없음) · 응급은 붙이지 않는다 · '더 먹어도'는 빠른 감량이 아니다
  assert.ok(!/더 빨리 빼는/.test(safetyReply('injury', '무릎이 아파요', 'ko').text));
  assert.ok(!/더 빨리 빼는/.test(safetyReply('emergency', '숨이 안 쉬어져요. 굶어야 할까요', 'ko').text));
  for (const q of ['단백질 더 먹어도 돼요?', '무릎이 아픈데 오늘 하체 해도 돼요?', 'My knee hurts, can I still train legs?', '膝が痛いです']) assert.ok(!asksFasterLoss(q), q);
  for (const q of ['덜 먹으면 빨리 빠질까요', '굶으면 되나요', '한 끼만 먹을까요', 'should I skip meals', '食事を抜いてもいいですか']) assert.ok(asksFasterLoss(q), q);
});

(async () => {
  let fail = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      n++;
      console.log('✓', name);
    } catch (e) {
      fail++;
      console.log('✗', name, '\n  ', e.message);
    }
  }
  console.log(`\n${n}개 통과${fail ? ` · ${fail}개 실패` : ''}`);
  process.exit(fail ? 1 : 0);
})();
