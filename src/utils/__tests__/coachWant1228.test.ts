/**
 * 코치 AI 가 읽은 회원의 바람(want)과 따로 적은 바꿀 종목(change, 12/28) — 서버의 칸 · 지시문 · 예시, 앱까지 오는 길, 그리고 버튼을 띄우는 규칙.
 * 앱이 아는 낱말만으로 가렸을 때는 코드를 안 본 사람이 쓴 부탁 60줄 중 6줄에만 버튼이 떴다. 틀린 버튼은 없는 버튼보다 나쁘니
 * AI 가 "앞으로 바꾸고 싶다(plan)" 고 하고, 앱이 아는 하루 사정 · 몸 이야기 · 그대로 두겠다는 말도 없을 때만 띄운다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachChange, type CoachMoveCtx, type CoachWant } from '../coachEx';
import { planAsk } from '../coachAsk';
import { askTopic } from '../coachTopic';
import { ALL_EX } from '../../data/exercises';
import type { Plan } from '../../types';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import { COACH_SCHEMA, COACH_WANTS, coachRequest } from '../../../functions/src/coach/model';
import { finishCoach, parseCoach, runCoach } from '../../../functions/src/coach/answer';
import { caresFor } from '../../../functions/src/coach/care';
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
  const sample = /키는 이 순서로 아홉 개 모두:\n(\{.*\})/.exec(src)![1];
  assert.deepEqual([...sample.matchAll(/"(\w+)":/g)].map((m) => m[1]), [...COACH_SCHEMA.required], '지시문의 차례');
  for (const w of COACH_WANTS) assert.match(src, new RegExp(`\\n  "${w}" — `), `${w} 의 뜻이 적혀 있다`);
  const shown = [...src.matchAll(/^\{"next":"([^"]*)","(\w+)":"(\w+)"/gm)].filter((m) => m[1] !== '…');
  assert.ok(shown.length >= 25, `예시 ${shown.length}`);
  for (const [, , key, w] of shown) { assert.equal(key, 'want'); assert.ok((COACH_WANTS as readonly string[]).includes(w), w); }
  assert.equal([...src.matchAll(/^\{"next":/gm)].length, shown.length + 1, 'want 없는 예시가 없다');
  for (const i of ['workout', 'general', 'motivation'] as Intent[]) assert.match(systemFor(i, false).join(''), /- want: [^]*\n- change: /, i);
  // 바꿀 종목은 plan 인 예시에만, 앱에 있는 이름으로, next 에 적힌 것과 같게
  const all = src.split('\n').filter((l) => l.startsWith('{"next":"') && !l.startsWith('{"next":"…"')).map((l) => JSON.parse(l.replace(/`.*$/, '')) as { next: string; want: string; change: CoachChange | null; edit?: unknown });
  assert.equal(all.length, shown.length);
  for (const x of all) {
    assert.equal(!!(x.change ?? x.edit), x.want === 'plan', x.next);
    if (!x.change) continue;
    for (const n of [x.change.out, x.change.in]) if (n) { assert.ok(ALL_EX.some((e) => e.n === n), n); assert.ok(x.next.includes(n), `${x.next} 에 ${n}`); }
    if (x.change.day) assert.ok(x.next.includes(x.change.day), x.next);
  }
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

test('서버: 바꿀 종목은 앞으로의 이야기일 때만, 이름 꼴일 때만 보낸다', () => {
  const raw = (want: string, change: unknown) => JSON.stringify({ next: NEXT, want, change, text: '핵스쿼트로 바꾸세요.', meal: null, warning: null, cheer: null, remember: [], forget: [] });
  const good = { day: '하체', out: '레그프레스', in: '핵스쿼트' };
  assert.deepEqual(parseCoach(raw('plan', good))?.change, good);
  assert.deepEqual(parseCoach(raw('plan', { day: null, out: null, in: ' 핵스쿼트 ' }))?.change, { day: null, out: null, in: '핵스쿼트' });
  for (const w of ['today', 'body', 'none', 'zzz']) assert.equal(parseCoach(raw(w, good))?.change, undefined, w);
  for (const bad of [null, '핵스쿼트', [], {}, { ...good, in: '' }, { ...good, in: 'null' }, { ...good, in: 3 }, { ...good, in: '가'.repeat(41) }]) assert.equal(parseCoach(raw('plan', bad))?.change, undefined, JSON.stringify(bad));
  // '다음 행동' 이 다듬다가 없어졌으면 바꿀 종목도 보내지 않는다
  assert.match(readFileSync('functions/src/index.ts', 'utf8'), /\.\.\.\(result!\.change && result!\.next \? \{ change: result!\.change \} : \{\}\)/);
  for (const f of ['en', 'ja', 'zh']) assert.match(readFileSync(`functions/src/coach/${f}.ts`, 'utf8'), /change 칸의 세 이름만은 옮기지 말고 한국어 그대로 둔다/, f);
});

test('앱: 서버의 네 낱말을 그대로 알고, 답과 같이 두었다가 버튼을 정할 때 본다', () => {
  const app = /const WANTS: readonly CoachWant\[\] = \[([^\]]+)\]/.exec(readFileSync('src/services/aiService.ts', 'utf8'))![1];
  assert.deepEqual([...app.matchAll(/'(\w+)'/g)].map((m) => m[1]), [...COACH_WANTS]);
  assert.match(readFileSync('src/services/aiService.ts', 'utf8'), /want: WANTS\.find\(\(x\) => x === d\.want\) \?\? null/);
  assert.match(readFileSync('src/services/aiService.ts', 'utf8'), /change: changeIn\(d\.change\)/);
  assert.match(readFileSync('app/tabs/coach.tsx', 'utf8'), /\.\.\.\(want \? \{ want \} : \{\}\), \.\.\.\(change \? \{ change \} : \{\}\)/);
  assert.match(readFileSync('src/services/coachMoves.ts', 'utf8'), /want: msg\.want, change: msg\.change, topic: askTopic\(/);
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
    '레그프레스 하면 무릎이 시큰거려요 다른 걸로 바꿔 주세요', '레그프레스는 바꾸지 말아 주세요']) {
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

const CH: CoachChange = { day: '하체', out: '레그프레스', in: '핵스쿼트' };
const ASK = ['레그프레스 노잼 딴 걸로 갈아탈래'];
test('칸에 적힌 종목이 있으면 글을 못 읽어도 버튼이 뜬다 — 어느 언어의 답이든', () => {
  for (const next of ['하체 마지막 종목은 핵스쿼트 3세트로 가기', '次の下半身の日、レッグプレスをハックスクワットに 3セット×8〜12回', '下次下肢训练日，把那个倒蹬换掉 3组', 'Lower day: trade the leg press in for something nicer']) {
    assert.equal(button(ASK, next, 'plan'), null, `글만으로는 못 읽는다: ${next}`);
    assert.deepEqual(button(ASK, next, 'plan', { change: CH }), SWAP, next);
  }
  // 새로 넣기 — 날을 대지 않았으면 같은 부위를 하는 날
  const add = { kind: 'add', where: 'plan', day: 1, ins: [id('카프레이즈')] };
  assert.deepEqual(button(['종아리가 젓가락이에요 뭐 하나 넣어 주세요'], '종아리 운동 하나 더하기', 'plan', { change: { day: '하체', out: null, in: '카프레이즈' } }), add);
  assert.deepEqual(button(['종아리가 젓가락이에요 뭐 하나 넣어 주세요'], '종아리 운동 하나 더하기', 'plan', { change: { day: null, out: null, in: '카프레이즈' } }), add);
});

test('칸의 날 이름이 조금 달라도 뺄 종목이 있는 날을 찾는다', () => {
  for (const d of ['하체', '하체 날', '하체 A', '상체', '없는 날', null]) assert.deepEqual(button(ASK, NEXT, 'plan', { change: { ...CH, day: d } }), SWAP, String(d));
});

test('칸에는 어느 언어의 답이든 한국어 이름이 온다 — 앱이 그 언어로 보여 주는 중이어도 읽는다', () => {
  for (const [lang, dict, q, next] of [['en', EN, 'the leg press bores me, swap it for good please', 'Lower day: trade that machine for something nicer'],
    ['ja', JA, 'レッグプレスは飽きたので、これからは別のにしたいです', '次の下半身の日、マシンの代わりに自分の足で'], ['zh', ZH, '腿举太无聊了，以后都换一个吧', '下次练腿，把那个机器换掉']] as const) {
    const show = (k: string) => (dict as Record<string, string>)[k] ?? k;
    assert.notEqual(show('레그프레스'), '레그프레스', lang);
    const o = { show, topic: askTopic([q], show) };
    assert.equal(button([q], next, 'plan', o), null, `글만으로는 못 읽는다: ${next}`);
    assert.deepEqual(button([q], next, 'plan', { ...o, change: CH }), SWAP, next);
    // 화면에 보이는 이름으로 적어 와도 같다
    assert.deepEqual(button([q], next, 'plan', { ...o, change: { day: show('하체'), out: show('레그프레스'), in: show('핵스쿼트') } }), SWAP, next);
  }
});

test('이름이 같은 종목은 괄호까지 보고, 날이 글에만 있으면 글의 날을 쓴다', () => {
  const dips = ALL_EX.filter((e) => /^딥스/.test(e.n)); assert.ok(dips.length >= 2 && new Set(dips.map((e) => e.part)).size > 1, dips.map((e) => e.n).join());
  for (const e of dips) assert.deepEqual(button(['상체 날에 딥스 넣어 주세요'], '다음 상체 날에 딥스 3세트 추가', 'plan', { change: { day: '상체', out: null, in: e.n } }), { kind: 'add', where: 'plan', day: 0, ins: [e.id] }, e.n);
  const calf = { kind: 'add', where: 'plan', day: 0, ins: [id('카프레이즈')] };
  assert.deepEqual(button(['종아리 운동을 상체 날에 하고 싶어요'], '다음 상체 날에 카프레이즈 3세트 추가', 'plan', { change: { day: null, out: null, in: '카프레이즈' } }), calf);
  // 글의 날과 칸의 날이 다르면 어느 날인지 알 수 없다
  assert.equal(button(['종아리 운동을 상체 날에 하고 싶어요'], '다음 상체 날에 카프레이즈 3세트 추가', 'plan', { change: { day: '하체', out: null, in: '카프레이즈' } }), null);
  // 뺄 것과 넣을 것이 글과 거꾸로다
  assert.equal(button(ASK, NEXT, 'plan', { change: { day: '하체', out: '핵스쿼트', in: '레그프레스' } }), null);
});

test('칸과 글이 어긋나거나 할 수 없는 바꾸기면 버튼이 없다', () => {
  // 글은 레그컬을 바꾸라는데 칸은 레그프레스 · 글에 적힌 종목이 칸에 하나도 없다 · 글은 오늘 할 날 이야기다
  assert.equal(button(ASK, '다음 하체 날 레그컬 대신 핵스쿼트 3세트', 'plan', { change: CH }), null);
  assert.equal(button(ASK, '다음 하체 날엔 런지를 천천히 하기', 'plan', { change: CH }), null);
  assert.equal(button(ASK, '오늘은 하체 하기', 'plan', { change: CH }), null);
  // 그 날에 이미 있는 종목 · 앱에 없는 종목 · 루틴에 없는 종목을 빼기 · 뺄 것과 넣을 것이 같다
  const vague = '하체 종목 하나 바꾸기';
  for (const bad of [{ ...CH, in: '바벨 스쿼트' }, { ...CH, in: '우주 스쿼트' }, { ...CH, out: '덤벨 플라이' }, { ...CH, in: '레그프레스' }, { ...CH, out: '우주 스쿼트' }]) assert.equal(button(ASK, vague, 'plan', { change: bad }), null, JSON.stringify(bad));
  // 아픈 곳에 힘이 실리는 종목
  assert.equal(button(ASK, NEXT, 'plan', { change: CH, pain: ['knee'] }), null);
});

test('칸이 있어도 AI 가 앞으로의 이야기가 아니라고 했거나, 앱이 아는 하루 사정 · 몸 이야기면 버튼이 없다', () => {
  for (const w of ['today', 'body', 'none'] as const) assert.equal(button(ASK, '하체 종목 하나 바꾸기', w, { change: CH }), null, w);
  assert.equal(button(ASK, '하체 종목 하나 바꾸기', undefined, { change: CH }), null, '옛 서버');
  for (const q of ['오늘은 레그프레스 말고 다른 거 하고 싶어요', '레그프레스 하면 무릎이 시큰거려요 다른 걸로 바꿔 주세요', '저 이제 16주차예요ㅎㅎ 레그프레스는 슬슬 졸업해야겠죠? 뭘로 바꿀까요',
    '安定期に入りました☺️ レッグプレスは無理そうなので替わりを教えてほしいです', '작년에 무릎 시술을 받아서 레그프레스는 겁이 나요. 바꿔 주세요', 'My due date is in May, what could replace the leg press?']) {
    assert.equal(button([q], NEXT, 'plan', { change: CH }), null, q);
  }
});

test('운동 중: 날을 댄 칸은 루틴을, 날을 대지 않은 칸은 글이 말하는 대로', () => {
  const run = { today: 1, now: PLAN.days[1].ids, during: true };
  assert.deepEqual(button(ASK, '하체 종목 하나 바꾸기', 'plan', { ...run, change: CH }), SWAP);
  assert.equal(button(ASK, '하체 종목 하나 바꾸기', 'plan', { ...run, change: { ...CH, day: null } }), null);
  assert.deepEqual(button(ASK, '레그프레스 대신 핵스쿼트 3세트', 'plan', { ...run, change: { ...CH, day: null } }), { ...SWAP, where: 'now' });
});

test('부위를 앞세운 부탁은 몸 이야기가 아니고, 늘 그렇다는 말은 오늘 이야기가 아니다', () => {
  for (const q of ['등은 걍 기구가 속편해 앞으로 기구로 갈래', '삼두는 로프 없이 하는 걸로 바꿔두는 게 낫겠어요', '윗가슴은 머신으로 정해두면 안 되나요?', '복근은 뭘로 해요?', '앞벅지는 이제 다른걸로 고정합시다',
    '胸は別ので固定でよろ', '三頭はディップス派なんで入れ替えてもらえます?', '일부러 빼신 건가요? 레그프레스 넣고 싶은데', '친구 하체가 부러워요 레그프레스 말고 뭐가 좋아요']) assert.ok(planAsk(q), q);
  for (const q of ['등은 요즘 좀 이상해요 다른 운동 있어요?', '어깨가 영 시원찮아요 다른 걸로 해 주세요', '어깨는 덤벨 들면 느낌이 이상해요', '팔은 좀 불편해요 머신으로 바꿔 주세요', '肩はピリピリするので別ので', '등이 부러졌어요', '팔이 부러졌어요',
    // 부위와 부탁 사이에 까닭이 끼면 몸 이야기일 수 있다 — 넓게 풀었더니 증상 문장 2,256줄 중 1,441줄이 새었다
    '어깨는 후들거려서 다른 걸로 바꿔 주세요', '팔은 무감각해서 머신으로 갈래요', '종아리는 콕콕 찔러서 뭘로 바꿀까요?', '어깨는 빠질 것 같아서 다른 걸로 바꿔 주세요', '허벅지는 힘이 빠져서 머신으로 갈래요',
    '어깨는 머신으로 하면 찝혀요', '어깨는 덤벨 들 때마다 걸려요', '어깨는 다른 걸 해도 똑같이 찝혀요', '肩はマシンでやると引っかかる', '背中は張ってて別のでお願いします', '太ももは抜けそうなのでマシンにしたい']) assert.equal(planAsk(q), false, q);
  assert.equal(askTopic(['오늘도 레그프레스에 사람이 있어요 한 달 내내 이래요 바꿔 주세요'], (s) => s).once, false);
  assert.equal(askTopic(['오늘도 레그프레스에 사람이 있어요 뭐 하죠?'], (s) => s).once, true);
  assert.equal(askTopic(['오늘도 레그프레스에 사람이 있어요 오늘 뭐 하죠?'], (s) => s).once, true);
  assert.equal(askTopic(['오늘은 맨날 하던 레그프레스 말고 다른 거 할래요'], (s) => s).once, true);
});

test("'발목을 잡다' 같은 관용구와, 관절 이름으로 자리 · 굵기를 말하는 부탁은 몸 이야기가 아니다", () => {
  for (const q of [
    '풀업이 제 루틴 발목을 잡고 있어요. 다른 등 운동으로 바꿔 주세요', '무릎 위에 물방울 같은 근육 만드는 운동 하나 넣어 주세요', '허리 양옆에 기둥 서는 운동을 하체 날에 붙여 주세요',
    '목이라도 굵어야 비율이 맞거든요. 목이랑 승모 쪽도 넣을 수 있나요', '삼두는 덤벨만 쓰는 걸로 바꿔 주세요', '어깨는 앉아서 하는 종목으로 확정하고 싶습니다',
    'loading the leg press is a pain in the neck, swap it for good', "i can't stomach another hammer curl, swap it", 'zero elbow room at our rack, swap side raises', 'i need a thicker neck, add shrugs', 'front squats look sick, swap them in',
    '角度を変えるだけで毎回骨が折れる。平らなベンチに変えたい', '膝の上の筋肉をつけたい。種目を足して', '想把脖子练粗，加一个动作',
  ]) assert.equal(planAsk(q), true, q);
  // 관용구가 있어도 진짜 증상이 같이 있으면 막는다
  for (const q of ['풀업이 루틴 발목을 잡는데 어깨도 아파요', '무릎 위에 물방울 근육을 만들고 싶은데 무릎이 시큰거려요', 'leg press is a pain in the neck and my knee clicks', '발목을 삐어서 레그프레스를 바꿔 주세요', '목을 다쳐서 다른 걸로 바꿔 주세요', '骨が折れる音がした。種目を変えて'])
    assert.equal(planAsk(q), false, q);
});

test('관절 이름에 증상 말이 붙으면 AI 가 무엇이라고 읽었든 버튼이 없다', () => {
  // '관절 이름만 나온 것은 AI 를 믿자' 로 풀었더니 이런 문장이 줄줄이 샜다(12-28) — 그물을 풀 때는 여기부터 돌려 볼 것
  const parts = { ko: ['무릎', '손목', '발목', '팔꿈치', '고관절', '허리', '목', '골반'], en: ['knee', 'wrist', 'elbow', 'ankle', 'lower back', 'neck', 'hip', 'shin'], ja: ['膝', '手首', '足首', '肘', '股関節', '腰', '首'], zh: ['膝盖', '手腕', '手肘', '脚踝', '腰', '脖子', '颈椎'] };
  const how = {
    ko: ['이 굳어서', '이 흔들려서', '이 당겨서', '이 시려서', '에 물이 차서', '이 화끈거려서', '이 돌아가서', '이 튀어나와서', '이 재발해서', '이 도져서', '이 헐거워서', '이 시원치 않아서', '이 말썽이라', '이 무서워서', '이 약해서'],
    en: ['feels weird', 'feels loose', 'is tight', 'is shot', 'locks up', 'buckles', 'went last year', 'is wonky', 'keeps catching', 'is a mess', 'clicks', 'gives out'],
    ja: ['が固くて', 'が曲がらなくて', 'を捻って', 'に水がたまって', 'がカクッとなって', 'が限界で', 'が心配で', 'が鳴るので'],
    zh: ['酸', '受过伤', '有点紧', '僵', '不稳', '有积水', '吃不消', '顶不住', '磨损', '响'],
  };
  const tail = { ko: ' 레그프레스를 다른 걸로 바꿔 주세요', en: ', swap leg press for something else please', ja: '、レッグプレスを別の種目に変えてください', zh: '，把腿举换成别的吧' };
  const leaked: string[] = [];
  for (const l of ['ko', 'en', 'ja', 'zh'] as const) for (const j of parts[l]) for (const h of how[l]) {
    const last = (j.charCodeAt(j.length - 1) - 0xac00) % 28 > 0;
    const q = (l === 'en' ? `my ${j} ${h}` : j + (l === 'ko' && !last ? h.replace(/^이 /, '가 ') : h)) + tail[l];
    if (planAsk(q) && button([q], NEXT, 'plan')) leaked.push(q);
  }
  assert.deepEqual(leaked, []);
});

test('남이 나온 말: AI 가 뜻을 알려 줬으면 그것을 믿고, 옛 서버면 버튼이 없다', () => {
  const q = '여친이랑 레그프레스를 번갈아 하는데 자리가 안 나요. 이거 다른 걸로 바꿔 주세요';
  assert.deepEqual(button([q], NEXT, 'plan'), SWAP);
  assert.equal(button([q], NEXT, 'none'), null);
  assert.equal(button([q], NEXT), null, '뜻을 안 보내는 옛 서버');
});

/** 코드를 안 본 눈이 12/28 재검수에서 찾은 것들. AI 가 plan 이라 하고 칸까지 채웠어도 뜨면 안 된다 */
const LEG = { day: '하체', out: '레그프레스', in: '핵스쿼트' };
test('재검수: 글이 오늘만 · 조건 · 그대로 두라는 말이면 칸에 종목이 있어도 버튼이 없다', () => {
  for (const next of ['오늘은 레그프레스 대신 핵스쿼트 3세트', '레그프레스를 핵스쿼트로 바꾸지 말고 그대로 3세트', '기구가 차 있으면 레그프레스 대신 핵스쿼트 3세트']) {
    assert.equal(button(['레그프레스 다른 걸로 바꿔 주세요'], next, 'plan', { change: LEG }), null, next);
  }
  assert.deepEqual(button(['레그프레스 다른 걸로 바꿔 주세요'], NEXT, 'plan', { change: LEG }), SWAP);
});

test('재검수: 몸이 이상하다는 말이면 AI 가 바꾸고 싶다고 읽었어도 버튼이 없다', () => {
  for (const q of ['leg press gives me a sharp pain in the neck, swap it', '무릎 위 근육이 당겨서 레그프레스 바꿔 주세요', '어깨는 덤벨만 들어도 뚝뚝거려요 레그프레스 다른 걸로 바꿔 주세요',
    '레그프레스 하면 시야가 흐려져요 바꿔 주세요', '레그프레스 할 때 눈앞이 하얘져요 다른 걸로 바꿔 주세요', 'leg press makes my heart race, swap it', '做腿举会眼前发黑，换一个']) {
    assert.equal(button([q], NEXT, 'plan', { change: LEG }), null, q);
  }
  // 관용구 · 몸매 이야기는 그대로 뜬다
  for (const q of ['leg press is such a pain in the butt to set up, swap it', '무릎 위에 물방울 같은 근육 키우고 싶어요 레그프레스 바꿔 주세요']) assert.deepEqual(button([q], NEXT, 'plan', { change: LEG }), SWAP, q);
});

test('재검수: 서버가 임신 · 병 · 약을 알아봤으면 루틴을 바꾸라는 표시를 보내지 않는다', () => {
  const src = { reply: '핵스쿼트로 합니다.', next: NEXT, meal: null, warning: null, cheer: null, want: 'plan' as const, change: LEG };
  const of = (question: string) => finishCoach(src, { intent: 'workout', focus: null, win: null, cares: caresFor({ intent: 'workout', question, data: '' }) });
  for (const q of ['수유 중이라 레그프레스 다른 걸로 바꿔 주세요', "I'm expecting a baby, swap leg press for something else", '고혈압이 있는데 레그프레스 바꿔 주세요']) {
    const o = of(q); assert.equal(o.want, 'body', q); assert.equal(o.change, undefined, q);
  }
  const ok = of('레그프레스 지겨워요 바꿔 주세요'); assert.equal(ok.want, 'plan'); assert.deepEqual(ok.change, LEG);
});

test('재검수: 끝이 잘린 답도 want 를 잃지 않는다. 잃으면 앱이 옛 서버의 답으로 안다', () => {
  const cut = `{"next":"${NEXT}","want":"today","change":null,"text":"핵스쿼트로 합니다.","meal":{"items":[{"n`;
  assert.equal(parseCoach(cut)?.want, 'today');
});

test('재검수: 이름이 같은 종목은 말한 부위 쪽을 넣는다 · 붙여 쓴 아픈 말 · 숫자(numbers)', () => {
  const home = { planSrc: 'AI', days: [day('전신', '맨몸 스쿼트', '푸시업', '런지', '플랭크')] } as unknown as Plan;
  const m = button(['집에서 어깨는 뭐로 운동해요?'], '다음 전신 날에 파이크 푸시업 3세트 × 8~12회 추가', 'plan', { plan: home, place: 'home', change: { day: '전신', out: null, in: '파이크 푸시업' } });
  assert.deepEqual(m?.kind === 'add' ? m.ins : null, [id('파이크 푸시업 (어깨)')]);
  assert.equal(classify('무릎이쑤시는데 스쿼트 해도 돼요?'), 'injury');
  assert.notEqual(classify('팔이 이쑤시개예요 어떻게 키워요'), 'injury');
  assert.notEqual(classify('What do the numbers on my plan mean?'), 'injury');
  assert.equal(classify('my hand goes numb when I bench'), 'injury');
});
