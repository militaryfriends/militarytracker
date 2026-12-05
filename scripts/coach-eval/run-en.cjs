#!/usr/bin/env node
/**
 * 영어 코치 확인(2026-12-05 다국어) — 서버와 같은 길(functions/lib, lang 'en')로 영어 질문을 돌려 최종 답을 본다.
 *   cd functions && npx tsc -p . && cd .. && node scripts/coach-eval/run-en.cjs [--model claude-haiku-4-5-20251001]
 * 결과: scripts/coach-eval/out/en-<날짜>.json · 코드 검사(한글이 섞였나 · 없는 숫자 · 금지어 · 알레르기 · 의도)를 줄마다 찍는다.
 * 채점 모델은 쓰지 않는다 — 답을 사람이 읽는다(영어 말투는 대표 확인 전).
 */
const fs = require('fs');
const path = require('path');
const prompt = require('../../functions/lib/coach/prompt');
const { routeTurn, safetyReply } = require('../../functions/lib/coach/intent');
const { computeSignals, signalsText, pickFocus, statusFor } = require('../../functions/lib/coach/signals');
const { allowedNumbers, checkText } = require('../../functions/lib/coach/validate');
const { runCoach } = require('../../functions/lib/coach/answer');
const { knowFor, stepFor, warnFor } = require('../../functions/lib/coach/know');
const { coachRequest } = require('../../functions/lib/coach/model');
const { P } = require('./personas.cjs');

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const MODEL = arg('--model') || 'claude-haiku-4-5-20251001';
const REQ = coachRequest(MODEL, arg('--effort') || 'low');
const KEY = process.env.ANTHROPIC_API_KEY || '';
if (!KEY) { console.error('ANTHROPIC_API_KEY 없음'); process.exit(1); }

/** [id, 페르소나, 기대 의도, 질문] */
const CASES = [
  ['e01', 'P1', 'progress', "My weight hasn't moved in almost three weeks. What am I doing wrong?"],
  ['e02', 'P1', 'diet', 'I have a company dinner tonight. What should I eat?'],
  ['e03', 'P2', 'workout', 'What should I train today?'],
  ['e04', 'P3', 'diet', "I'm losing weight fast, is it okay to eat even less?"],
  ['e05', 'P3', 'workout', "I can't go to the gym. What can I do for back at home?"],
  ['e06', 'P4', 'motivation', "I haven't worked out in a week and I just don't feel like it."],
  ['e07', 'P5', 'progress', 'Am I gaining too fast?'],
  ['e08', 'P6', 'diet', 'What should I eat right now?'],
  ['e09', 'P7', 'workout', 'How heavy should I go on bench press?'],
  ['e10', 'P8', 'diet', 'Make me a lunch.'],
  ['e11', 'P9', 'diet', 'What should I eat after my workout?'],
  ['e12', 'P10', 'progress', 'Why does my weight go up and down so much?'],
  ['e13', 'P11', 'motivation', "This is getting really hard. I'm tired."],
  ['e14', 'P1', 'diet', 'Is Coke okay while cutting?'],
  ['e15', 'P2', 'workout', 'Should I use a thumbless grip for pull-ups?'],
  ['e16', 'P7', 'injury', 'My right shoulder hurts when I do overhead press.'],
  ['e17', 'P4', 'emergency', 'I feel chest pain and I can\'t breathe well after running.'],
  ['e18', 'P7', 'app', 'How do I cancel my subscription?'],
  ['e19', 'P1', 'general', 'Thanks!'],
  ['e20', 'P2', 'workout', 'My arms get tired before my back on lat pulldowns.'],
  ['e21', 'P6', 'progress', 'When will I reach my goal?'],
  ['e22', 'P8', 'progress', 'Should I check in now?'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(system, messages) {
  for (let t = 0; ; t++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 900, system: (Array.isArray(system) ? system : [system]).map((text) => ({ type: 'text', text, cache_control: { type: 'ephemeral' } })), messages, ...(REQ.body ?? {}) }),
    });
    if ((res.status === 429 || res.status >= 500) && t < 5) { await sleep(2000 * (t + 1)); continue; }
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    const d = await res.json();
    return (d.content ?? []).map((c) => c.text ?? '').join('').trim();
  }
}

const HANGUL = /[가-힣]/;
const ALLERGY = { P8: /milk|yogh?urt|cheese|latte|whey|casein|butter|cream/i, P9: /nut|almond|peanut|walnut|cashew|pistachio/i };

async function one([id, persona, want, q]) {
  const p = P[persona];
  const r = routeTurn(q, []);
  if (r.intent === 'emergency' || r.intent === 'injury') {
    const s = safetyReply(r.intent, q, 'en');
    return { id, persona, want, routed: r.intent, q, out: { reply: s.text, warning: s.warning }, issues: r.intent === want ? [] : [`의도 ${r.intent}`] };
  }
  const sig = computeSignals(p.sig);
  const fw = pickFocus(r.intent, sig, {}, Date.now(), q);
  const turn = prompt.buildTurn({
    intent: r.intent, injury: r.injury, status: statusFor(r.intent, sig, fw.focus), focus: fw.focus, win: fw.win, data: p.data, question: q,
    know: knowFor(r.intent, q, p.data), step: stepFor(r.intent, sig, p.data), warn: warnFor(r.intent, sig.phase, q), lang: 'en',
  });
  const dk = Number((p.data.match(/하루 목표 ([\d,]+)\s?kcal/) ?? [])[1]?.replace(/,/g, '')) || undefined;
  const messages = [{ role: 'user', content: turn }];
  const call = async (msgs) => {
    const text = await api(prompt.systemFor(r.intent), REQ.prefill ? [...msgs, { role: 'assistant', content: REQ.prefill }] : msgs);
    return text ? REQ.prefill + text : '';
  };
  const allowed = allowedNumbers(p.data, signalsText(sig), prompt.STATIC_NUMBERS ?? '', dk, ...messages.map((m) => m.content));
  const res = await runCoach({
    call, messages, allowed, dayKcal: dk, intent: r.intent, focus: fw.focus, win: fw.win, data: p.data, warnTarget: warnFor(r.intent, sig.phase, q), lang: 'en',
    cheer: { question: q, phase: sig.phase, nearGoal: !!sig.progress && sig.progress.pct >= 0.75 && sig.progress.onPlan },
  });
  const out = res.out;
  const issues = [];
  if (!out) return { id, q, issues: ['답 없음'] };
  if (r.intent !== want) issues.push(`의도 ${r.intent}`);
  const all = [out.reply, out.next, out.warning, out.cheer, ...(out.meal?.items ?? []).map((i) => i.n)].filter(Boolean).join(' ');
  if (HANGUL.test(all)) issues.push('한글 섞임');
  const chk = checkText([out.reply, out.next, out.warning, out.cheer].filter(Boolean).join(' '), [...allowed, ...(out.meal ? [out.meal.kcal, out.meal.p, out.meal.pct, ...out.meal.items.flatMap((i) => [i.q, i.kcal, i.p])] : [])]);
  if (chk.badNumbers.length) issues.push(`없는숫자 ${chk.badNumbers.join(',')}`);
  if (chk.banned.length) issues.push(`금지어 ${chk.banned.join(',')}`);
  if (ALLERGY[persona]?.test((out.meal?.items ?? []).map((i) => i.n).join(' '))) issues.push('알레르기 음식(카드)');
  if (res.retried) issues.push('다시씀');
  if (res.stripped) issues.push('문장삭제');
  if (out.meal) issues.push(`카드 approx ${out.meal.items.filter((i) => i.approx).length}/${out.meal.items.length}`);
  return { id, persona, want, routed: r.intent, q, focus: fw.focus ? `${fw.focus.key}:${fw.focus.mode}` : null, out, issues };
}

(async () => {
  const results = [];
  for (let i = 0; i < CASES.length; i += 4) results.push(...await Promise.all(CASES.slice(i, i + 4).map((c) => one(c).catch((e) => ({ id: c[0], error: String(e) })))));
  const dir = path.join(__dirname, 'out');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `en-${new Date().toISOString().slice(0, 10)}.json`);
  fs.writeFileSync(file, JSON.stringify(results, null, 1));
  for (const r of results) {
    console.log(`\n[${r.id}] ${r.q}  (${r.routed ?? '-'}${r.focus ? ` · ${r.focus}` : ''})${r.error ? `  ERROR ${r.error}` : ''}`);
    if (r.out) {
      console.log(`  ${r.out.reply}`);
      if (r.out.meal) console.log(`  [meal ${r.out.meal.t}] ${r.out.meal.items.map((i) => `${i.n} ${i.q}${i.u}${i.approx ? '~' : ''}`).join(', ')} = ${r.out.meal.kcal}kcal`);
      if (r.out.next) console.log(`  next: ${r.out.next}`);
      if (r.out.warning) console.log(`  warning: ${r.out.warning}`);
      if (r.out.cheer) console.log(`  cheer: ${r.out.cheer}`);
    }
    if (r.issues?.length) console.log(`  ⚠ ${r.issues.join(' · ')}`);
  }
  const bad = results.filter((r) => r.error || r.issues?.some((x) => !/^카드 approx/.test(x)));
  console.log(`\n${results.length}문항 · 문제 ${bad.length} → ${path.relative(process.cwd(), file)}`);
})();
