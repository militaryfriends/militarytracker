/**
 * 코치 AI 가 읽은 회원의 바람(want, 12/28) — 서버의 칸 · 지시문 · 예시, 앱까지 오는 길, 그리고 버튼을 띄우는 규칙.
 * 앱이 아는 낱말만으로 가렸을 때는 코드를 안 본 사람이 쓴 부탁 60줄 중 6줄에만 버튼이 떴다. 틀린 버튼은 없는 버튼보다 나쁘니
 * AI 가 "앞으로 바꾸고 싶다(plan)" 고 하고, 앱이 아는 하루 사정 · 몸 이야기 · 그대로 두겠다는 말도 없을 때만 띄운다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx, type CoachWant } from '../coachEx';
import { planAsk } from '../coachAsk';
import { askTopic } from '../coachTopic';
import { ALL_EX } from '../../data/exercises';
import type { Plan } from '../../types';
import { COACH_SCHEMA, COACH_WANTS, coachRequest } from '../../../functions/src/coach/model';
import { parseCoach, runCoach } from '../../../functions/src/coach/answer';
import { systemFor } from '../../../functions/src/coach/prompt';
import { classify } from '../../../functions/src/coach/intent';
import type { Intent } from '../../../functions/src/coach/intent';

const id = (n: string) => { const e = ALL_EX.find((x) => x.n === n); assert.ok(e, `없는 종목: ${n}`); return e.id; };
const day = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map(id) });
const PLAN = { planSrc: 'AI', days: [
  day('상체', '벤치프레스', '바벨로우', '풀업'),
  day('하체', '바벨 스쿼트', '레그프레스', '레그컬'),
] } as unknown as Plan;
const NEXT = '다음 하체 날 레그프레스 대신 핵스쿼트 3세트 × 8~12회';
const SWAP = { kind: 'swap', where: 'plan', day: 1, out: id('레그프레스'), in: id('핵스쿼트') };
/** 화면(CoachNext)과 같은 차례로: 몸 · 위기 이야기면 끝 → 무엇을 물었나 → 버튼 */
const button = (said: string[], next: string, want?: CoachWant | null, o: Partial<CoachMoveCtx> = {}) =>
  (planAsk(said[said.length - 1], said.slice(0, -1))
    ? coachMove(next, { plan: PLAN, today: 0, now: null, place: 'gym', pain: [], show: (s) => s, topic: askTopic(said, (s) => s), want, ...o })
    : null);

test('서버: 칸 · 지시문 · 예시가 같은 네 낱말을 쓴다', () => {
  assert.deepEqual(COACH_SCHEMA.properties.want, { type: 'string', enum: COACH_WANTS });
  assert.deepEqual(Object.keys(COACH_SCHEMA.properties), [...COACH_SCHEMA.required], '칸의 차례와 꼭 있어야 하는 칸이 같다');
  const body = coachRequest('claude-haiku-5-5').body as { output_config: { format: { schema: unknown } } };
  assert.equal(body.output_config.format.schema, COACH_SCHEMA);
  const src = readFileSync('functions/src/coach/prompt.ts', 'utf8');
  const sample = /키는 이 순서로 여덟 개 모두:\n(\{.*\})/.exec(src)![1];
  assert.deepEqual([...sample.matchAll(/"(\w+)":/g)].map((m) => m[1]), [...COACH_SCHEMA.required], '지시문의 차례');
  for (const w of COACH_WANTS) assert.match(src, new RegExp(`\\n  "${w}" — `), `${w} 의 뜻이 적혀 있다`);
  const shown = [...src.matchAll(/^\{"next":"([^"]*)","(\w+)":"(\w+)"/gm)].filter((m) => m[1] !== '…');
  assert.ok(shown.length >= 25, `예시 ${shown.length}`);
  for (const [, , key, w] of shown) { assert.equal(key, 'want'); assert.ok((COACH_WANTS as readonly string[]).includes(w), w); }
  assert.equal([...src.matchAll(/^\{"next":/gm)].length, shown.length + 1, 'want 없는 예시가 없다');
  for (const i of ['workout', 'general', 'motivation'] as Intent[]) assert.match(systemFor(i, false).join(''), /- want: /, i);
});

test('서버: 아는 낱말만 앱으로 보내고, 답을 다시 쓰거나 문장을 지워도 남는다', async () => {
  const raw = (want: unknown, text = '핵스쿼트로 바꾸세요.') => JSON.stringify({ next: NEXT, want, text, meal: null, warning: null, cheer: null, remember: [], forget: [] });
  assert.equal(parseCoach(raw('plan'))?.want, 'plan');
  for (const bad of ['PLAN', '', null, 3, 'plan today']) assert.equal(parseCoach(raw(bad))?.want, undefined, String(bad));
  // 프리필로 시작시킨 옛 모델이 null 을 쓴 꼴
  assert.equal(parseCoach('{"next":"null,"want":"none","text":"네, 그대로 하세요.","meal":null}')?.want, 'none');
  const says = [raw('today', '오늘 9,999kcal 를 드세요. 핵스쿼트로 바꾸세요.'), raw('plan')];
  const r = await runCoach({ call: async () => says.shift() ?? '', messages: [{ role: 'user', content: '레그프레스 노잼' }], allowed: [3, 8, 12], intent: 'workout', focus: null, win: null });
  assert.equal(r.retried, true);
  assert.equal(r.out?.want, 'plan', '다시 쓴 답의 것');
  const s = await runCoach({ call: async () => raw('plan', '오늘 9,999kcal 를 드세요. 핵스쿼트로 바꾸세요.'), messages: [{ role: 'user', content: '레그프레스 노잼' }], allowed: [3, 8, 12], intent: 'workout', focus: null, win: null, canRetry: () => false });
  assert.equal(s.stripped, true);
  assert.equal(s.out?.want, 'plan');
  assert.match(readFileSync('functions/src/index.ts', 'utf8'), /next: result!\.next, \.\.\.\(result!\.want \? \{ want: result!\.want \} : \{\}\)/);
});

test('앱: 서버의 네 낱말을 그대로 알고, 답과 같이 두었다가 버튼을 정할 때 본다', () => {
  const app = /const WANTS: readonly CoachWant\[\] = \[([^\]]+)\]/.exec(readFileSync('src/services/aiService.ts', 'utf8'))![1];
  assert.deepEqual([...app.matchAll(/'(\w+)'/g)].map((m) => m[1]), [...COACH_WANTS]);
  assert.match(readFileSync('src/services/aiService.ts', 'utf8'), /want: WANTS\.find\(\(x\) => x === d\.want\) \?\? null/);
  assert.match(readFileSync('app/tabs/coach.tsx', 'utf8'), /\.\.\.\(want \? \{ want \} : \{\}\)/);
  assert.match(readFileSync('src/components/CoachNext.tsx', 'utf8'), /want: msg\.want, topic,/);
});

test('AI 가 앞으로의 이야기라고 하면 앱이 모르는 말이 섞여도 버튼이 뜬다', () => {
  for (const q of ['레그프레스 노잼 딴 걸로 갈아탈래', '레그프레스는 줄이 너무 길어서 정이 안 가요 다른 거 부탁드립니다', '하체 앞으로는 프리웨이트 위주로 짜 주실 수 있을까요?']) {
    assert.deepEqual(button([q], NEXT, 'plan'), SWAP, q);
    // 옛 서버의 답에는 낱말이 없다 → 다 알아들은 말이 아니면 예전처럼 글만
    assert.equal(button([q], NEXT), null, q);
  }
});

test('AI 가 다른 뜻이라고 하면 앱이 다 알아들은 말이어도 버튼이 없다', () => {
  const q = '레그프레스가 재미없어요. 다른 거 있어요?';
  assert.deepEqual(button([q], NEXT), SWAP);
  assert.deepEqual(button([q], NEXT, 'plan'), SWAP);
  for (const w of ['today', 'body', 'none'] as const) assert.equal(button([q], NEXT, w), null, w);
});

test('AI 가 앞으로의 이야기라고 해도, 앱이 아는 하루 사정 · 몸 이야기 · 그대로 두겠다는 말이 있으면 버튼이 없다', () => {
  for (const q of ['오늘은 레그프레스 말고 다른 거 하고 싶어요', '이번 주 출장이라 레그프레스가 없어요', '내일 레그프레스가 공사 중이래요',
    '레그프레스 하면 무릎이 시큰거려요 다른 걸로 바꿔 주세요', '레그프레스는 바꾸지 말아 주세요', '친구가 레그프레스 말고 다른 거 하래요']) {
    assert.equal(button([q], NEXT, 'plan'), null, q);
  }
  // 오늘 운동을 끝내고 돌아보는 말은 다음 이야기다
  assert.deepEqual(button(['오늘 레그프레스가 제일 별로였어요 바꿔 주세요'], NEXT, 'plan', { done: true }), SWAP);
});

test('운동 중: 오늘 이야기면 지금 운동만 바꾸고, 몸 이야기 · 그 밖이면 버튼이 없다', () => {
  const run = { today: 1, now: PLAN.days[1].ids, during: true };
  const now = { ...SWAP, where: 'now' };
  const say = '레그프레스 대신 핵스쿼트 3세트 × 8~12회';
  assert.deepEqual(button(['레그프레스에 사람 셋 줄 서 있음'], say, 'today', run), now);
  assert.deepEqual(button(['레그프레스에 사람 셋 줄 서 있음'], say, 'plan', run), now);
  for (const w of ['body', 'none'] as const) assert.equal(button(['레그프레스에 사람 셋 줄 서 있음'], say, w, run), null, w);
  // 루틴의 날을 댄 답은 앞으로의 이야기일 때만
  assert.equal(button(['레그프레스에 사람 셋 줄 서 있음'], NEXT, 'today', run), null);
});

test("'오늘은 ○○ 하기' 는 오늘 이야기일 때 뜬다", () => {
  const q = ['오늘 하체 하고 싶은데 괜찮아요?'];
  assert.deepEqual(button(q, '오늘은 하체 하기', 'today'), { kind: 'day', day: 1 });
  assert.equal(button(q, '오늘은 하체 하기', 'body'), null);
});

test('몸매 이야기와 몸이 이상하다는 말을 가른다', () => {
  // 몸매 · 루틴에 없는 부위 — 아픈 말이 아니다
  for (const q of ['허리에 비해 등이 좁아서 통짜예요 등 운동 늘려 주세요', '허리보다 등이 좁아 보여요', '제 루틴엔 후면 어깨가 없네요? 넣어 주세요', '윗가슴이 비어 보이는데 인클라인 넣을 수 있나요', '팔이 이쑤시개예요 이두 하나 더 주세요', 'throw in one more shoulder move on upper day']) {
    assert.ok(planAsk(q), q);
  }
  // 몸이 이상한 것 — 한쪽만 힘이 들어가는 것도 종목 탓이 아닐 수 있다
  for (const q of ['바벨로우 당길 때 왼쪽만 힘이 들어가요 다른 걸로 갈까요', '벤치하면 오른쪽만 자극이 와요', '레그프레스 할 때 한쪽만 먼저 지쳐요', '허리에 부담이 가요', '허리에 비해 무릎이 시큰거려요', '어깨가 힘이 없네요', '팔이 감각이 없는데요', 'my left side does all the work']) {
    assert.equal(planAsk(q), false, q);
  }
});

test('종목 · 부위를 말한 물음은 어느 언어로든 운동 답으로 간다 — 플랜과 종목표를 보고 답해야 버튼이 될 말을 쓴다', () => {
  for (const q of ['종아리 종목이 하나도 없어요', '팔이 이쑤시개예요 이두 하나 더 주세요', '이두가 너무 안 커요', 'can I get some calf work in there', 'cable crunches bore me to tears', 'ふくらはぎの種目が一個もないので足してほしいです', 'ブルガリアンはもう見たくない', '后束完全没练到啊，加个面拉', '保加利亚蹲太折磨人了，再也不想看到它']) {
    assert.equal(classify(q), 'workout', q);
  }
  for (const [q, want] of [['허벅지 살 빼고 싶어요', 'progress'], ['의욕이 없어요', 'motivation'], ['やる気が出ない', 'motivation'], ['不想练了', 'motivation'], ['이두박근에 좋은 음식 뭐 먹어요', 'diet'], ['エビフライ食べてもいい？', 'diet']]) {
    assert.equal(classify(q), want, q);
  }
});
