/**
 * '코치가 식단 기록 보기'를 켜지 않은 회원의 코치는 그대로인가(12/25) — 키 없이.
 *   node scripts/coach-eval/diet-gate-check.cjs [옛 functions/lib 경로]
 * 1) 기록을 안 받은 회원에게는 식단 기록 지침이 붙지 않는다  2) 켠 회원에게는 필요한 턴에만 붙는다
 * 옛 lib 를 주면 모든 문항의 고정부 · 가변부가 글자 하나까지 같은지도 견준다(배포 전에 한 번).
 */
const path = require('path');
const NEW = path.join(__dirname, '../../functions/lib/coach');
const load = (d) => ({ p: require(path.join(d, 'prompt')), i: require(path.join(d, 'intent')), s: require(path.join(d, 'signals')), k: require(path.join(d, 'know')), m: require(path.join(d, 'memory')) });
const { P } = require('./personas.cjs');
const cases = require('./cases.json');
const on = (id) => !!P[id].sig.diet;

function turn(L, c, sigIn) {
  const p = P[c.persona];
  const hist = c.history ?? [];
  const r = L.i.routeTurn(c.q, hist.filter((m) => m.role === 'user').map((m) => m.content));
  const sig = L.s.computeSignals(sigIn);
  const { focus, win } = L.s.pickFocus(r.intent, sig, {}, sigIn.now, c.q);
  const status = L.s.statusFor(r.intent, sig, focus, c.q);
  const notes = L.m.shownNotes(c.memory ?? p.memory ?? []);
  const text = L.p.buildTurn({ intent: r.intent, injury: r.injury, status, focus, win, data: p.data, question: c.q, know: L.k.knowFor(r.intent, c.q, p.data), step: L.k.stepFor(r.intent, sig, p.data), warn: L.k.warnFor(r.intent, sig.phase, c.q), memory: r.intent === 'app' ? '' : L.m.memoryText(notes) });
  const log = L.p.seesDietLog ? L.p.seesDietLog(status, focus) : false;
  return { intent: r.intent, text, sys: L.p.systemFor(r.intent, log), log };
}

const L = load(NEW);
let bad = 0;
const fail = (m) => { bad++; console.log('✗', m); };
let attached = 0;
for (const c of cases) {
  const off = turn(L, c, { ...P[c.persona].sig, diet: undefined });
  if (off.log || /diet_log|먹은 것 기록' 줄/.test(off.sys.join('\n'))) fail(`${c.id} 켜지 않은 회원에게 식단 기록 지침`);
  if (/먹은 것 기록[(:]/.test(off.text)) fail(`${c.id} 켜지 않은 회원의 턴에 기록 줄`);
  if (on(c.persona)) {
    const t = turn(L, c, P[c.persona].sig);
    if (t.log) attached++;
    if (t.log !== /먹은 것 기록/.test(t.text.split('<question>')[0])) fail(`${c.id} 기록 줄과 지침이 따로 논다`);
    // 1/3 부터 운동 질문에도 일주일 평균은 준다(무게가 안 느는 까닭이 된다). 오늘 먹은 것은 들이밀지 않는다
    if (t.intent === 'workout' && /오늘 먹은 것 기록/.test(t.text.split('<question>')[0])) fail(`${c.id} 운동 질문에 오늘 먹은 것`);
  }
}
if (!attached) fail('켠 회원에게 한 번도 안 붙음');
console.log(`문항 ${cases.length}개 · 켠 회원 턴 가운데 지침이 붙은 것 ${attached}개 · 문제 ${bad}개`);

const oldDir = process.argv[2];
if (oldDir) {
  const O = load(path.resolve(oldDir, 'coach'));
  let same = 0; const diff = [];
  for (const c of cases) {
    const s = { ...P[c.persona].sig, diet: undefined };
    const a = turn(O, c, s), b = turn(L, c, s);
    if (a.text === b.text && a.sys.join('\u0000') === b.sys.join('\u0000')) same++; else diff.push(`${c.id} [${a.intent} → ${b.intent}] ${c.q}`);
  }
  console.log(`옛 판과 견줌: 똑같음 ${same}/${cases.length}`); for (const d of diff) console.log('  다름', d);
}
process.exit(bad ? 1 : 0);
