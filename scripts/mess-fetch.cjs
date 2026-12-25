/**
 * 부대 식단 받기 — 국방부 공개 식단을 받아 functions/data/mess.json 에 둔다. `npm run mess:update`
 *
 * 국내 인터넷이 되는 PC 에서 돌린다(국방부 사이트가 구글 클라우드 · 해외 서버의 접속에는 답하지 않는다).
 * 다음 달 식단은 대개 월말 ~ 월초에 올라온다. 한 달에 한 번 돌리고 함수를 다시 배포한다.
 * 못 받은 부대는 전에 받아 둔 것을 그대로 둔다. 지난 날은 여드레치만 남긴다.
 */
const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { MESS_UNITS, parseMess, lastDay } = require('../functions/lib/messPure.js');

const FILE = join(__dirname, '..', 'functions', 'data', 'mess.json');
const BASE = 'https://opendata.mnd.go.kr/openinf';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; MilitaryTracker)' };
const ymd = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 공개 시트의 화면을 열어 숨은 칸을 읽고, 화면의 JSON 버튼과 같은 주소로 받는다 */
async function fetchUnit(id) {
  const page = `${BASE}/sheetview2.jsp?infId=${id}`;
  const html = await (await fetch(page, { headers: UA, signal: AbortSignal.timeout(20_000) })).text();
  const form = new URLSearchParams();
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) {
    if (!form.has(m[1])) form.set(m[1], m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  }
  if (form.get('infId') !== id) throw new Error('공개 시트 화면을 읽지 못함');
  const res = await fetch(`${BASE}/opencom/down2json.jsp`, { method: 'POST', body: form, headers: { ...UA, Referer: page }, signal: AbortSignal.timeout(40_000) });
  if (!res.ok) throw new Error(`http ${res.status}`);
  return JSON.parse(await res.text());
}

(async () => {
  let old = {};
  try { old = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* 처음 */ }
  const now = Date.now();
  const from = ymd(now - 8 * 86400_000);
  const out = {};
  let bad = 0;
  for (const [id, name] of MESS_UNITS) {
    try {
      const days = parseMess(await fetchUnit(id), from, ymd(now + 70 * 86400_000));
      if (!Object.keys(days).length) throw new Error('식단이 비어 있음');
      out[id] = { at: now, days };
      console.log(`${name}  ${Object.keys(days).length}일 · ${lastDay(out[id])}까지`);
    } catch (e) {
      bad += 1;
      if (old[id]) out[id] = old[id];
      console.log(`${name}  받지 못함(${String(e.message).slice(0, 60)}) — ${old[id] ? `전에 받은 것 유지, ${lastDay(old[id])}까지` : '없음'}`);
    }
  }
  writeFileSync(FILE, `${JSON.stringify(out)}\n`);
  console.log(`functions/data/mess.json 저장. 이제 firebase deploy --only functions:messMenu`);
  if (bad) process.exitCode = 1;
})();
