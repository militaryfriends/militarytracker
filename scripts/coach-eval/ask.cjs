/**
 * 실제 모델에 서버(functions/src/index.ts callAnthropic)와 같은 모양으로 묻는다(12/26) — run-line.cjs · run-care.cjs 가 같이 쓴다.
 * 키: 환경변수 ANTHROPIC_API_KEY → functions/.secret.local → scripts/coach-eval/.env (모두 git 에 안 올라감)
 */
const fs = require('fs');
const path = require('path');
const { STOP } = require('../../functions/lib/coach/prompt');
const { coachRequest } = require('../../functions/lib/coach/model');

const readKey = () => {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  for (const f of [path.join(__dirname, '../../functions/.secret.local'), path.join(__dirname, '.env')]) {
    try { const m = fs.readFileSync(f, 'utf8').match(/^ANTHROPIC_API_KEY=(.+)$/m); if (m) return m[1].trim(); } catch { /* 없음 */ }
  }
  return '';
};

/** 보낼 본문. 고정부는 덩어리마다 text 블록이어야 한다 — 글자 배열을 그대로 보내면 API 가 받지 않는다 */
function bodyOf(model, system, msgs) {
  const req = coachRequest(model, 'low');
  const body = {
    model, max_tokens: 900, system: system.map((text) => ({ type: 'text', text, cache_control: { type: 'ephemeral' } })),
    messages: req.prefill ? [...msgs, { role: 'assistant', content: req.prefill }] : msgs, stop_sequences: STOP, ...req.body,
  };
  // --fake 로도 모양은 본다
  if (!body.system.length || body.system.some((x) => typeof x.text !== 'string' || !x.text)) throw new Error('system 모양이 틀렸습니다');
  if (body.messages[0]?.role !== 'user' || body.messages.some((m, i, a) => !m.content || m.role === a[i - 1]?.role)) throw new Error('messages 모양이 틀렸습니다');
  return { body, prefill: req.prefill };
}

/** fake = 키 없이 흐름만 볼 때 답을 지어내는 함수(보낼 말들) → 글. 돌려주는 ask(system, msgs) 는 모델이 낸 글 그대로 */
function asker(model, fake = null) {
  const key = fake ? '' : readKey();
  if (!fake && !key) { console.error('ANTHROPIC_API_KEY 가 없습니다(키 없이 흐름만 보려면 --fake)'); process.exit(1); }
  const used = { calls: 0, input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 };
  const ask = async (system, msgs) => {
    const { body, prefill } = bodyOf(model, system, msgs);
    used.calls++;
    if (fake) return fake(msgs);
    for (let t = 0; ; t++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body),
      });
      if ((res.status === 429 || res.status >= 500) && t < 5) { await new Promise((r) => setTimeout(r, 2000 * (t + 1))); continue; }
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
      const d = await res.json();
      for (const k of Object.keys(used)) used[k] += d.usage?.[k] ?? 0;
      const text = (d.content ?? []).map((c) => c.text ?? '').join('').trim();
      return text ? prefill + text : '';
    }
  };
  return { ask, used };
}

module.exports = { asker };
