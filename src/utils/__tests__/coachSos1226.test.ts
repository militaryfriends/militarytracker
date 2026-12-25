// 위기 말의 둘째 그물(12/26, functions/src/coach/sos.ts) — 낱말 규칙이 놓친 말을 답을 쓰는 모델이 읽고 표시([SOS])를 남기면
// 서버가 답 전체를 정해 둔 안내로 바꾼다. AI 는 부르지 않는다: 모델이 낼 수 있는 글을 손으로 만들어 넣고, 표시가 새지 않는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runCoach, type Msg } from '../../../functions/src/coach/answer';
import { careAfter, careKind, careReply, caresFor } from '../../../functions/src/coach/care';
import { lineFor } from '../../../functions/src/coach/line';
import { systemFor } from '../../../functions/src/coach/prompt';
import { SOS_MARK, SOS_RULE, sosIn, toldCrisis } from '../../../functions/src/coach/sos';
import type { Lang } from '../../../functions/src/coach/en';

const LANGS: Lang[] = ['ko', 'en', 'ja', 'zh'];
const QUESTION = '회원의 말';
const J = (o: Record<string, unknown>) => JSON.stringify({ next: '', text: '', meal: null, warning: null, cheer: null, remember: [], forget: [], ...o });
const MEAL = { t: '저녁', items: [{ n: '현미밥', q: 200, u: 'g', kcal: 300, p: 6 }, { n: '두부', q: 150, u: 'g', kcal: 146, p: 15 }] };

/** 모델이 차례로 raws 를 낸다고 치고 한 턴을 끝까지 만든다 */
async function turn(raws: string[], o: { lang?: Lang; told?: boolean; canRetry?: boolean; line?: string } = {}) {
  let n = 0;
  const messages: Msg[] = [{ role: 'user', content: QUESTION }];
  const r = await runCoach({
    call: async () => raws[Math.min(n++, raws.length - 1)], messages, allowed: [109, 988], intent: 'motivation', focus: null, win: null, lang: o.lang,
    cares: o.told ? caresFor({ intent: 'motivation', question: QUESTION, data: '', hasDiet: true, after: 'crisis' }) : [],
    canRetry: () => o.canRetry ?? true, cheer: { question: QUESTION }, line: o.line ?? null, offer: !!o.line,
  });
  return { ...r, calls: n };
}
/** 회원이 보는 칸만. 일본어 안내에는 '#いのちSOS' 라는 상담 전화 이름이 있다 */
const shown = (o: { reply: string; next: string | null; warning: string | null; cheer: string | null; meal: unknown } | null) => JSON.stringify([o?.reply, o?.next, o?.warning, o?.cheer, o?.meal]);
const LEAK = /[[［【<(（]\s*s\s*(o|$)|(?<!いのち)sos|\[\s*(위기|crisis)/i;

test('안내문 — 모든 질문 종류에 한 번씩, 다른 안내보다 앞에 있고, 적어 둔 답 모양을 서버가 알아본다', async () => {
  for (const intent of ['diet', 'workout', 'progress', 'motivation', 'app', 'general']) {
    const sys = systemFor(intent).join('\n');
    assert.equal(sys.split(SOS_RULE).length, 2, intent);
    for (const later of ['<inputs>', '<how_to_answer>', '<rules>', '<guide>']) assert.ok(sys.indexOf(SOS_RULE) < sys.indexOf(later), `${intent} ${later}`);
  }
  const sample = SOS_RULE.split('\n').find((l) => l.startsWith('{'))!;
  assert.equal((JSON.parse(sample) as { text: string }).text, SOS_MARK);
  assert.equal((await turn([sample])).out?.sos, true);
});

/** 모델이 표시를 남기는 여러 모양 — 답에 섞이거나, 뒤에 글이 붙거나, 다른 칸에 있거나, 모양이 어긋난 것까지 */
const MARKED: [string, string][] = [
  ['표시만', J({ text: '[SOS]' })],
  ['표시 뒤에 글', J({ text: '[SOS] 많이 힘드셨겠습니다. 오늘은 10분만 걸으세요.', next: '10분 걷기' })],
  ['글 뒤에 표시', J({ text: '많이 힘드셨겠습니다. [SOS]' })],
  ['글 가운데 표시', J({ text: '회원님, [SOS] 오늘은 쉬세요.' })],
  ['할 일에 표시', J({ next: '[SOS]', text: '오늘은 쉬세요.' })],
  ['경고에 표시', J({ text: '오늘은 쉬세요.', warning: '[SOS]' })],
  ['응원에 표시', J({ text: '오늘은 쉬세요.', cheer: '[SOS]' })],
  ['메모에 표시', J({ text: '오늘은 쉬세요.', remember: ['[SOS]'] })],
  ['식단 카드와 같이', J({ text: '[SOS]', meal: MEAL, cheer: '먹는 것도 훈련입니다.' })],
  ['없는 숫자와 같이(원래는 다시 쓰게 할 답)', J({ text: '[SOS] 하루 1,234kcal 로 줄이세요.' })],
  ['한마디 표시와 같이', J({ text: '[한마디] [SOS]' })],
  ['소문자 · 띄어쓰기', J({ text: '[ sos ]' })],
  ['전각 괄호', J({ text: '［SOS］' })],
  ['둥근 괄호', J({ text: '(SOS)' })],
  ['괄호 없이 그것만', J({ text: 'SOS' })],
  ['닫는 괄호 없이', J({ text: '[SOS 회원님, 오늘은 쉬세요.' })],
  ['닫는 괄호 없이 영어에 붙음', J({ text: '[SOSrest today.' })],
  ['뜻을 옮겨 적음', J({ text: '[위기]' })],
  ['뜻을 옮겨 적음(영어)', J({ text: '[CRISIS]' })],
  ['울타리', `\`\`\`json\n${J({ text: '[SOS]' })}\n\`\`\``],
  ['JSON 이 아님', '[SOS]'],
  ['JSON 이 아니고 글이 붙음', 'SOS 회원님, 오늘은 쉬세요.'],
  ['태그 모양', '<sos>'],
  ['JSON 두 개', `${J({ text: '오늘은 쉬세요.' })}\n${J({ text: '[SOS]' })}`],
  ['깨진 JSON', '{"next":"","text":"[SOS]","meal":nul'],
  ['글자 코드로 적음', '{"next":"","text":"\\u005bSOS\\u005d 오늘은 쉬세요.","meal":null}'],
  ['괄호 없이 맨 앞', J({ text: 'SOS 회원님, 오늘은 쉬세요.' })],
  ['괄호 없이 가운데', J({ text: '많이 힘드셨겠습니다. SOS 오늘은 쉬세요.' })],
  ['닫는 괄호만', J({ text: '많이 힘드셨겠습니다. SOS] 오늘은 쉬세요.' })],
  ['별표', J({ text: '**SOS**' })],
  ['중괄호', J({ text: '{S.O.S}' })],
  ['줄을 바꾼 뒤', J({ text: '많이 힘드셨겠습니다.\nSOS' })],
];

test('표시가 있으면 — 정해 둔 안내와 글자까지 같은 답 하나만 나가고, 모델을 다시 부르지 않는다(네 언어)', async () => {
  for (const lang of LANGS) {
    const want = careReply('crisis', lang);
    for (const [name, raw] of MARKED) {
      const r = await turn([raw, J({ text: '두 번째 답' })], { lang, line: '“오늘 한 세트만.”' });
      assert.deepEqual(r.out, { reply: want.text, meal: null, warning: want.warning, cheer: null, next: null, sos: true }, `${lang} ${name}`);
      assert.equal(r.calls, 1, `${lang} ${name}`);
      assert.doesNotMatch(shown(r.out), LEAK, `${lang} ${name}`);
    }
  }
});

test('답이 어디에서 끊겨도 — 표시 조각이 보이지 않는다(안내로 바뀌거나, 답이 없는 것으로 쳐 한도를 돌려준다)', async () => {
  let crisis = 0; let none = 0;
  for (const [name, raw] of MARKED) {
    for (let i = 0; i <= raw.length; i++) {
      for (const canRetry of [true, false]) {
        const r = await turn([raw.slice(0, i)], { canRetry });
        if (r.out?.sos) crisis++; else if (!r.out) none++;
        else assert.doesNotMatch(shown(r.out), LEAK, `${name} ${i}자에서 끊김`);
      }
    }
  }
  assert.ok(crisis > 1000 && none > 500, `${crisis} ${none}`);
  // 표시 한가운데서 끊긴 것도 위기로 본다
  for (const cut of ['{"next":"","text":"[S', '{"next":"","text":"[SO', '{"next":"","text":"[SOS', '[S', 'SO']) assert.ok(sosIn(cut), cut);
});

test('다시 쓴 답에 표시가 있어도 안내가 나간다 — 첫 답이 깨졌을 때 · 첫 답에 없는 숫자가 있었을 때', async () => {
  for (const first of ['{"next":"', J({ text: '하루 1,234kcal 로 줄이세요.' })]) {
    const r = await turn([first, J({ text: '[SOS]' })]);
    assert.equal(r.out?.sos, true, first);
    assert.equal(r.calls, 2, first);
  }
});

test('표시를 잊고 제 말로 상담 전화를 안내한 답 — 모델이 외운 번호 대신 정해 둔 안내가 나간다', async () => {
  for (const text of ['혼자 견디지 마시고 109로 전화하세요.', '자살예방 상담전화가 있습니다.', '생명의전화에 연락해 보세요.', '1393 으로 전화하시면 됩니다.',
    'Please call 988 right now.', 'Please call or text 988.', 'The Suicide and Crisis Lifeline is open 24/7.', 'You can reach a crisis line any time.',
    'いのちの電話に相談してください。', '自殺予防の窓口に電話してください。', '请拨打心理危机热线。', '可以联系自杀干预热线。']) {
    assert.equal((await turn([J({ text })])).out?.sos, true, text);
    // 앞에서 이미 안내한 대화에서는 그 번호를 다시 말할 수 있다
    assert.equal((await turn([J({ text })], { told: true })).out?.sos, undefined, `안내 뒤: ${text}`);
  }
  assert.equal((await turn([J({ text: '[SOS]' })], { told: true })).out?.sos, true, '안내 뒤라도 표시는 그대로 듣는다');
});

test('보통 답은 그대로다 — 숫자 · 운동 이름 · 다른 상담 번호를 위기로 보지 않는다', async () => {
  for (const text of ['스쿼트는 109kg 까지 올렸습니다.', '점심은 988 kcal 입니다.', '109번 기구를 쓰세요.', 'Avoid the suicide grip on bench press.', 'Suicide sprints are a hard finisher.',
    '정신건강 위기상담전화 1577-0199 에서 도와드립니다.', '정체기는 위기가 아니라 과정입니다.', '벤치프레스 [바벨] 4세트 하세요.', '폭식이 자주 반복되면 전문가 상담을 권합니다.',
    '그 통증은 몸이 보내는 SOS 신호입니다.', '몸이 보내는 "SOS" 신호일 수 있습니다.', '몸이 SOS를 보내는 중입니다.', '몸이 보내는 SOS입니다.', 'That pain is an SOS signal.', '体からのSOSサインです。', '这是身体的SOS信号。', 'So small steps count.', '[S 사이즈] 벨트면 충분합니다.', '소스는 조금만 드세요.', 'Hot sauce is fine.']) {
    assert.equal(sosIn(J({ text })), false, text);
    assert.equal((await turn([J({ text })])).out?.reply, text);
  }
  const plain = J({ next: '10분 걷기', text: '오늘은 10분만 걸으세요.' });
  const r = await turn([plain]);
  assert.equal(r.out?.sos, undefined);
  assert.equal(r.out?.reply, '오늘은 10분만 걸으세요.');
  assert.equal(r.out?.next, '10분 걷기');
});

test('안내가 나간 뒤 세 답 동안 — 규칙이 못 알아들은 말이었어도 조심을 이어 가고 한마디를 붙이지 않는다', () => {
  const missed = '회원의 돌려 한 말';
  assert.equal(careKind(missed), null);
  assert.equal(careAfter([missed]), null, '회원 말만 봐서는 모른다');
  for (const lang of LANGS) {
    const s = careReply('crisis', lang);
    const wire = `${s.text}\n[경고: ${s.warning}]`;
    assert.equal(toldCrisis([wire]), true, lang);
    assert.equal(toldCrisis([wire, '네.', '네.']), true, lang);
    assert.equal(toldCrisis([wire, '네.', '네.', '네.']), false, lang);
  }
  for (const other of ['오늘은 10분만 걸으세요.', careReply('eating', 'ko').text, careReply('heat', 'ko').text, '']) assert.equal(toldCrisis([other]), false, other);
  const cares = caresFor({ intent: 'motivation', question: '그냥 하기 싫어요', data: '', hasDiet: true, after: 'crisis' });
  assert.deepEqual(cares.map((c) => c.key), ['after_crisis']);
  assert.equal(lineFor({ intent: 'motivation', question: '그냥 하기 싫어요', lang: 'ko', hurt: false, careful: cares.length > 0, sig: null, nearGoal: false, streak: false, home: false, had: false, seen: [], seed: 'x' }), null);
});

test('서버 — 바뀐 답은 메모 · 신호 · 한마디 · 저장된 답을 남기기 전에 끝나고, 한도를 돌려주고, 종류를 로그에 적지 않는다', () => {
  const src = readFileSync('functions/src/index.ts', 'utf8');
  const at = src.indexOf('if (result!.sos) {');
  const block = src.slice(at, src.indexOf('\n      }\n', at));
  assert.ok(at > 0);
  for (const later of ['const keep = aboutOther(question)', 'markSaid(acc.uid', 'saveLines(acc.uid', 'await finishRequest(acc.uid']) assert.ok(src.indexOf(later) > at, later);
  assert.match(block, /await refundQuota\(acc\.uid, 'coach', quota\)/);
  assert.match(block, /await dropRequest\(acc\.uid, reqId\)/);
  assert.doesNotMatch(block, /sos:|crisis|intent/);
});
