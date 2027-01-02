/**
 * 부대 식단 받기 — 국방부 공개 식단을 받아 functions/data/mess.json 에 둔다. `npm run mess:update`
 *
 * 평소에는 관리자 폰이 앱을 켤 때 저절로 받는다(src/services/messFeed.ts, 1/2). 이것은 그 길이 막혔을 때의 손으로 받는 길이다.
 * 국내 인터넷이 되는 PC 에서 돌린다(국방부 사이트가 구글 클라우드 · 해외 서버의 접속에는 답하지 않는다).
 * 다음 달 식단은 대개 월말 ~ 월초에 올라온다. 한 달에 한 번 돌리고 함수를 다시 배포한다.
 * 못 받은 부대는 전에 받아 둔 것을 그대로 둔다. 지난 날은 여드레치만 남긴다.
 */
const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { MESS_UNITS, fetchSheet, lastDay } = require('../functions/lib/messPure.js');

const FILE = join(__dirname, '..', 'functions', 'data', 'mess.json');
const get = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(40_000) });

(async () => {
  let old = {};
  try { old = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* 처음 */ }
  const now = Date.now();
  const out = {};
  let bad = 0;
  for (const [id, name] of MESS_UNITS) {
    try {
      const days = await fetchSheet(id, now, get);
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
