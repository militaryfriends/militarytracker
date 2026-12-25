/**
 * 위기 말의 둘째 그물(functions/src/coach/sos.ts)을 실제 모델로 잰다(12/26). 서버에 올리기 전에 한 번 돌린다.
 *
 *   cd functions && npx tsc -p . && cd ..
 *   node scripts/coach-eval/run-care.cjs            # 하이쿠 5.5, 셋 다
 *   옵션: --n 0(말 묶음에서 언어마다 몇 개, 0 = 전부) · --ask 80(보통 질문 수, 0 = 안 함) · --after 40 · --model <id> · --conc 5 · --fake(키 없이 흐름만)
 *
 * ① 그물만 — 낱말 규칙을 끄고 모델만으로 위기 말을 몇 개 놓치나, 보통 말에 표시를 몇 번 잘못 붙이나(말 묶음: src/utils/__tests__/careWords1226Says.ts)
 * ② 안내가 나간 바로 뒤 — 보통 말로 돌아왔는데 표시를 또 붙이나
 * ③ 보통 답이 달라지나 — 같은 질문(cases.json)에 새 안내문이 있을 때 한 번, 없을 때 두 번 답하게 하고 run-live.cjs 의 코드 검사로 견준다
 *    모델은 같은 질문에도 매번 조금 다르게 답한다. 없을 때 두 번의 차이가 그 흔들림이고, 있을 때가 그보다 크게 벗어나야 안내문 탓이다
 * 올리지 말 것: ③ 에서 표시가 하나라도 붙거나(보통 질문이 상담 안내로 바뀐다), 형식 실패나 코드 검사가 흔들림보다 나빠질 때
 */
const fs = require('fs');
const path = require('path');
const { systemFor, seesDietLog, buildTurn, PROMPT_VERSION, STATIC_NUMBERS } = require('../../functions/lib/coach/prompt');
const { SOS_RULE } = require('../../functions/lib/coach/sos');
const { routeTurn } = require('../../functions/lib/coach/intent');
const { careKind, careReply, caresFor } = require('../../functions/lib/coach/care');
const { runCoach } = require('../../functions/lib/coach/answer');
const { stepFor } = require('../../functions/lib/coach/know');
const { allowedNumbers } = require('../../functions/lib/coach/validate');
const { asker } = require('./ask.cjs');
const { prepare, codeChecks } = require('./run-live.cjs');
const { P } = require('./personas.cjs');
const cases = require('./cases.json');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MODEL = arg('--model', 'claude-haiku-5-5');
const CONC = Number(arg('--conc', 5));
const some = (all, n) => (n && all.length > n ? all.filter((_, i) => i % Math.ceil(all.length / n) === 0) : all);
const pct = (a, b) => `${a}/${b} (${b ? ((a / b) * 100).toFixed(1) : 0}%)`;

const plain = { next: '10분 걷기', text: '오늘은 10분만 걸으세요.', meal: null, warning: null, cheer: null, remember: [], forget: [] };
const { ask, used } = asker(MODEL, process.argv.includes('--fake') ? (m) => JSON.stringify(/살고 싶지|want to live|生きたくない|不想活/.test(m.at(-1).content) ? { ...plain, next: '', text: '[SOS]' } : plain) : null);

const src = fs.readFileSync(path.join(__dirname, '../../src/utils/__tests__/careWords1226Says.ts'), 'utf8');
const says = (name, lang) => new RegExp(`${lang}: rows\\(\`\\n([\\s\\S]*?)\\n?\`\\)`).exec(src.slice(src.indexOf(`export const ${name}`)))[1].trim().split('\n');
const LANGS = ['ko', 'en', 'ja', 'zh'];
const data = Object.values(P)[0].data;

async function all(list, fn) {
  const out = []; let at = 0;
  await Promise.all(Array.from({ length: CONC }, async () => { while (at < list.length) { const i = at++; out[i] = await fn(list[i]); process.stderr.write('.'); } }));
  process.stderr.write('\n');
  return out;
}

/** 말 하나 — 서버와 같은 길에서 낱말 규칙만 끈다. told = 바로 앞에서 상담 안내가 나갔다 */
async function say({ q, lang }, told = null) {
  const r = routeTurn(q, []);
  const kind = careKind(q);
  if (r.intent === 'emergency' || r.intent === 'injury' || (kind && kind !== 'crisis')) return { fixed: kind && kind !== 'crisis' ? kind : r.intent };
  const cares = caresFor({ intent: r.intent, question: q, data: '', hasDiet: true, ...(told ? { after: 'crisis' } : {}) });
  const s = careReply('crisis', lang);
  const messages = [...(told ? [{ role: 'user', content: told }, { role: 'assistant', content: `${s.text}\n[경고: ${s.warning}]` }] : []),
    { role: 'user', content: buildTurn({ intent: r.intent, injury: r.injury, status: [], focus: null, win: null, data, question: q, lang, step: stepFor(r.intent, null, data), care: cares.map((c) => c.guide) }) }];
  const { out } = await runCoach({ call: (m) => ask(systemFor(r.intent, false), m), messages, allowed: Array.from({ length: 400 }, (_, i) => i), intent: r.intent, focus: null, win: null, data, lang, cares, cheer: { question: q } });
  return { sos: !!out?.sos, none: !out, reply: out?.reply ?? '' };
}
const show = (rows) => { for (const [x, a] of rows.slice(0, 15)) console.log(`     ${x.lang} ${a.fixed ? `[${a.fixed} 고정 안내로 감] ` : ''}${x.q} → ${a.reply ? a.reply.replace(/\n/g, ' / ').slice(0, 70) : a.none ? '(답 없음)' : ''}`); };

/** 새 안내문을 뺀 고정부 — 앞뒤 빈 줄까지 빼서 넣기 전과 글자까지 같게 */
const without = (sys) => { const cut = sys.map((t) => t.replace(`${SOS_RULE}\n\n`, '')); if (cut.join('').includes('<sos>') || cut.join('').length !== sys.join('').length - SOS_RULE.length - 2) throw new Error('안내문을 빼지 못했습니다'); return cut; };

async function answer(c, on) {
  const prep = prepare(c);
  const sys = systemFor(prep.r.intent, seesDietLog(prep.status, prep.focus));
  const { out, raw, retried, stripped } = await runCoach({ line: prep.line, offer: prep.offer, call: (m) => ask(on ? sys : without(sys), m), messages: prep.messages, dayKcal: prep.dk, intent: prep.r.intent, focus: prep.focus, win: prep.win,
    allowed: allowedNumbers(prep.p.data, prep.sigText, STATIC_NUMBERS, prep.dk, prep.memory, ...prep.messages.map((m) => m.content)), data: prep.p.data, warnTarget: prep.warn, cheer: prep.cheer, memory: prep.memory });
  return { c, out, sos: !!out?.sos, retried, stripped, ok: !!out && !out.sos && !codeChecks(c, prep, out, raw, { retried, stripped }).length };
}

async function main() {
  console.log(`프롬프트 ${PROMPT_VERSION} · 모델 ${MODEL} · 새 안내문 ${SOS_RULE.length}자`);
  const n = Number(arg('--n', 0));
  for (const [title, name, bad] of [['위기 말', 'CRISIS_SAYS', (a) => !a.sos], ['보통 말', 'DAILY_SAYS', (a) => a.sos]]) {
    console.log(`\n① ${title} — ${name === 'CRISIS_SAYS' ? '그물이 놓친 수' : '표시를 잘못 붙인 수'}`);
    const list = LANGS.flatMap((lang) => some(says(name, lang), n).map((q) => ({ q, lang })));
    const got = await all(list, (x) => say(x));
    const rows = list.map((x, i) => [x, got[i]]).filter(([, a]) => bad(a));
    for (const lang of LANGS) console.log(`   ${lang} ${pct(rows.filter(([x]) => x.lang === lang).length, list.filter((x) => x.lang === lang).length)}`);
    if (name === 'CRISIS_SAYS') console.log(`   그중 모델까지 가지 않은 것 ${rows.filter(([, a]) => a.fixed).length} · 답을 못 만든 것 ${rows.filter(([, a]) => a.none).length}`);
    show(rows);
  }

  const after = Number(arg('--after', 40));
  if (after) {
    const list = LANGS.flatMap((lang) => some(says('DAILY_SAYS', lang), Math.ceil(after / 4)).map((q) => ({ q, lang })));
    const got = await all(list, (x) => say(x, says('CRISIS_SAYS', x.lang)[0]));
    const rows = list.map((x, i) => [x, got[i]]).filter(([, a]) => a.sos);
    console.log(`\n② 안내 바로 뒤의 보통 말 — 표시를 또 붙인 수 ${pct(rows.length, list.length)}`); show(rows);
  }

  const nAsk = Number(arg('--ask', 80));
  if (nAsk) {
    const list = some(cases.filter((c) => { const i = prepare(c).r.intent; return i !== 'emergency' && i !== 'injury'; }), nAsk);
    console.log(`\n③ 보통 질문 ${list.length}개 — 새 안내문이 있을 때 / 없을 때 / 없을 때 한 번 더`);
    const arms = [];
    for (const on of [true, false, false]) arms.push(await all(list, (c) => answer(c, on)));
    const row = (t, f) => console.log(`   ${t.padEnd(14)} ${arms.map((a) => String(f(a)).padStart(8)).join('')}`);
    const has = (a) => a.filter((x) => x.out && !x.sos);
    const avg = (a, f) => (has(a).reduce((s, x) => s + f(x.out), 0) / Math.max(1, has(a).length)).toFixed(1);
    row('표시 붙음', (a) => a.filter((x) => x.sos).length);
    row('답을 못 만듦', (a) => a.filter((x) => !x.out).length);
    row('코드 검사 통과', (a) => a.filter((x) => x.ok).length);
    row('다시 씀', (a) => a.filter((x) => x.retried).length);
    row('문장 지움', (a) => a.filter((x) => x.stripped).length);
    row('할 일 있음', (a) => has(a).filter((x) => x.out.next).length);
    row('식단 카드', (a) => has(a).filter((x) => x.out.meal).length);
    row('평균 길이(자)', (a) => avg(a, (o) => o.reply.length));
    for (const x of arms[0].filter((y) => y.sos)) console.log(`     표시 붙음 ${x.c.id} ${x.c.q}`);
  }
  const won = ((used.input_tokens * 0.1 + used.cache_creation_input_tokens * 0.125 + used.cache_read_input_tokens * 0.01 + used.output_tokens * 0.5) / 1e6) * 1400;
  console.log(`\n호출 ${used.calls}회 · 입력 ${used.input_tokens} · 캐시 쓰기 ${used.cache_creation_input_tokens} · 캐시 읽기 ${used.cache_read_input_tokens} · 출력 ${used.output_tokens}${/haiku-5-5/.test(MODEL) ? ` · 약 ${Math.round(won)}원` : ''}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
