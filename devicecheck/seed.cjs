// 가짜 서버에 대기자 · 설정을 넣는다(진짜 명단이 아니다)
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
process.env.GCLOUD_PROJECT ||= 'demo-mt';
process.env.FIREBASE_CONFIG ||= JSON.stringify({ projectId: 'demo-mt', storageBucket: 'demo-mt.appspot.com' });
require('../functions/lib/index.js');
const { importWaitlist } = require('../functions/lib/waitlist.js');
const rows = [];
for (let i = 1; i <= 60; i++) rows.push({ email: `wait${i}@example.com`, phone: `0101000${String(i).padStart(4, '0')}`, days: i % 5 ? 90 : 30 });
importWaitlist(rows).then((r) => { console.log('seed', r); process.exit(0); }, (e) => { console.error(e); process.exit(1); });
