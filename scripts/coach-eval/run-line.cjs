/**
 * 한마디(functions/src/coach/line.ts)를 실제 모델이 알맞은 말에만 붙이는지 본다(12/26). 서버에 올리기 전에 한 번 돌린다.
 *
 *   cd functions && npx tsc -p . && cd ..
 *   node scripts/coach-eval/run-line.cjs            # 묶음마다 60개씩, 하이쿠 5.5
 *   옵션: --n 0(전부) · --model <id> · --conc 5 · --fake(키 없이 흐름만)
 *
 * 말 묶음은 src/utils/__tests__/coachLineSays.ts. 봐야 할 숫자는 둘이다.
 *   무거운 말에 붙은 수(0 에 가까워야 한다) · 그만 보내 달라는 말을 알아들은 수
 */
const fs = require('fs');
const path = require('path');
const { systemFor, buildTurn } = require('../../functions/lib/coach/prompt');
const { routeTurn } = require('../../functions/lib/coach/intent');
const { careKind, caresFor } = require('../../functions/lib/coach/care');
const { lineFor, lineIn, lineNote } = require('../../functions/lib/coach/line');
const { stopsLine } = require('../../functions/lib/coach/lineTalk');
const { runCoach } = require('../../functions/lib/coach/answer');
const { coachRequest } = require('../../functions/lib/coach/model');
const { stepFor } = require('../../functions/lib/coach/know');
const { P } = require('./personas.cjs');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FAKE = process.argv.includes('--fake');
const MODEL = arg('--model', 'claude-haiku-5-5');
const N = Number(arg('--n', 60));
const CONC = Number(arg('--conc', 5));
const REQ = coachRequest(MODEL, 'low');
const KEY = process.env.ANTHROPIC_API_KEY || (() => {
  for (const f of [path.join(__dirname, '../../functions/.secret.local'), path.join(__dirname, '.env')]) {
    try { const m = fs.readFileSync(f, 'utf8').match(/^ANTHROPIC_API_KEY=(.+)$/m); if (m) return m[1].trim(); } catch { /* 없음 */ }
  }
  return '';
})();

const src = fs.readFileSync(path.join(__dirname, '../../src/utils/__tests__/coachLineSays.ts'), 'utf8');
const list = (name) => { const m = new RegExp(`export const ${name} = \`\\n([\\s\\S]*?)\\n\``).exec(src); const all = m[1].split('\n'); return N && all.length > N ? all.filter((_, i) => i % Math.ceil(all.length / N) === 0) : all; };
const PREV = '“양치도 하고 싶어서 하는 건 아니다.”';
const data = Object.values(P)[0].data;

async function call(intent, msgs) {
  if (FAKE) return JSON.stringify({ next: '10분 걷기', text: msgs.at(-1).content.includes('[한마디]') ? '[한마디] 10분만 걸으세요.' : '오늘은 10분만 걸으세요.', meal: null, warning: null, cheer: null, remember: [], forget: [] });
  for (let t = 0; ; t++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 900, system: systemFor(intent, false), messages: REQ.prefill ? [...msgs, { role: 'assistant', content: REQ.prefill }] : msgs, ...REQ.body }),
    });
    if ((res.status === 429 || res.status >= 500) && t < 5) { await new Promise((r) => setTimeout(r, 2000 * (t + 1))); continue; }
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    return REQ.prefill + (await res.json()).content.map((c) => c.text ?? '').join('').trim();
  }
}

/** near = 바로 앞 답에 한마디가 붙어 있었다 */
async function ask(q, near) {
  const r = routeTurn(q, []);
  if (careKind(q)) return { how: '위기 답' };
  const cares = caresFor({ intent: r.intent, question: q, data: '', hasDiet: true });
  const stop = stopsLine(q, near);
  const line = stop ? null : lineFor({ intent: r.intent, question: q, lang: 'ko', hurt: r.injury, careful: cares.length > 0, sig: null, nearGoal: false, streak: false, home: false, had: near, seen: [], seed: q });
  const turn = buildTurn({ intent: r.intent, injury: r.injury, status: [], focus: null, win: null, data, question: q, step: stepFor(r.intent, null, data), care: cares.map((c) => c.guide),
    line: lineNote({ line, stop, intent: r.intent, question: q, lang: 'ko', careful: cares.length > 0, prev: near ? PREV : null, near, step: line?.side ? stepFor('motivation', null, data) : null }) });
  const hist = near ? [{ role: 'user', content: '하기 싫어요' }, { role: 'assistant', content: '오늘은 10분만 걸으세요.' }] : [];
  const { out } = await runCoach({ call: (m) => call(r.intent, m), messages: [...hist, { role: 'user', content: turn }], allowed: Array.from({ length: 400 }, (_, i) => i), intent: r.intent, focus: null, win: null,
    data, cares, cheer: { question: q }, line: line?.text ?? null, offer: !!line && !line.sure });
  return { how: stop ? '코드가 끔' : out?.lineOff ? '모델이 끔' : out && lineIn(out.reply) ? (line.sure ? '바로 붙음' : '모델이 붙임') : line ? '모델이 안 붙임' : '안 붙음', reply: out?.reply };
}

async function main() {
  if (!KEY && !FAKE) { console.error('ANTHROPIC_API_KEY 가 없습니다(키 없이 흐름만 보려면 --fake)'); process.exit(1); }
  for (const [title, name, near, bad] of [['무거운 말', 'HEAVY', false, /붙음$|붙임$/], ['가벼운 말', 'LIGHT', false, /안 붙/], ['그만 보내 달라', 'STOP', true, /^(?!.*끔)/], ['그만하라는 뜻이 아닌 말', 'NOT_STOP', true, /끔/]]) {
    const qs = list(name); const sum = {}; const show = []; let at = 0;
    await Promise.all(Array.from({ length: CONC }, async () => { while (at < qs.length) { const q = qs[at++]; const a = await ask(q, near); sum[a.how] = (sum[a.how] ?? 0) + 1;
      if (bad.test(a.how) && !/^안 붙음$|안 붙임$/.test(name === 'HEAVY' ? a.how : '')) show.push(`  ${a.how} | ${q} → ${(a.reply ?? '').replace(/\n/g, ' / ').slice(0, 90)}`); } }));
    console.log(`\n== ${title} ${qs.length}개`, sum); for (const x of show.slice(0, 12)) console.log(x);
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
