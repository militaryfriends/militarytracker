// 시험 흐름이 부르는 도우미: 인증 메일 누르기 · 결제한 셈 치기 · adb. 가짜 서버(demo-mt)만 만진다
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'; process.env.GCLOUD_PROJECT = 'demo-mt';
const http = require('http'); const { execSync } = require('child_process');
const admin = require('../functions/node_modules/firebase-admin'); admin.initializeApp({ projectId: 'demo-mt' }); const db = admin.firestore();
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', timeout: 60000 }); } catch (e) { return `ERR ${String(e).slice(0, 300)}`; } };
const on = {
  async verify(q) {
    const j = await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-mt/oobCodes')).json();
    const x = (j.oobCodes || []).filter((o) => o.email === q.get('e') && o.requestType === 'VERIFY_EMAIL').pop();
    return x ? String((await fetch(x.oobLink)).status) : 'none';
  },
  async pay(q) {
    const s = await db.collection('users').where('email', '==', q.get('e')).get(); const at = new Date().toISOString();
    for (const d of s.docs) await d.ref.set({ sub: { tier: 'pro', status: 'trial', source: 'android', productId: 'mt_pro_monthly', expiresAt: '2027-04-01T00:00:00.000Z', checkedAt: at, trialUsed: true, waitlist: 'claimed', waitlistDays: 90, ...(q.get('plan') === 'max' ? { plan: 'max' } : {}), updatedAt: at } }, { merge: true });
    return `paid ${s.size}`;
  },
  async adb(q) { return sh(`adb shell ${q.get('c')}`); },
  async net(q) { return sh(`adb shell svc wifi ${q.get('on') === '1' ? 'enable' : 'disable'}; adb shell svc data ${q.get('on') === '1' ? 'enable' : 'disable'}`); },
};
http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'); const f = on[u.pathname.slice(1)];
  let out; try { out = f ? await f(u.searchParams) : 'no'; } catch (e) { out = `ERR ${e}`; }
  console.log(u.pathname, u.search, String(out).slice(0, 200)); r.end(String(out));
}).listen(8199, () => console.log('help'));
