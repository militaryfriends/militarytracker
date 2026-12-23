// 다음 4주 체크인 날 — 빌드된 서버 코드(functions/lib)가 앱과 같은 표의 답을 내는지, 코치 현황 줄 · 신호가 그 값을 쓰는지.
// 키 없이: cd functions && npm run build && cd .. && node scripts/coach-eval/checkin-check.cjs
// 표는 앱 시험(src/components/body/__tests__/checkinParity.test.ts — npm test)과 같은 파일이다.
const { checkinDue } = require('../../functions/lib/coach/checkin');
const { computeSignals } = require('../../functions/lib/coach/signals');
const table = require('./checkin-cases.json');

const KST = 9 * 3_600_000;
const s = table.start;
// 표의 벽시계 시각을 한국 시각으로(서버는 한국 달력으로 센다)
const at = (day, hour) => Date.UTC(s.y, s.mo - 1, s.d + day, hour, 0) - KST;
const iso = (ms) => new Date(ms).toISOString();
const startedAt = iso(at(0, s.h));

let fail = 0;
const check = (ok, label, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${label}${ok || !detail ? '' : `\n   ${detail}`}`);
};

// ① 순수 계산 — 표의 기대값
for (const c of table.cases) {
  const got = checkinDue(startedAt, c.last ? iso(at(c.last[0], c.last[1])) : null, c.last ? c.last[2] : 0, c.months, at(c.now[0], c.now[1]));
  const ok = !!got && got.days === c.want.days && got.dueIn === c.want.dueIn && got.ended === c.want.ended;
  check(ok, c.name, `기대 ${JSON.stringify(c.want)} · 실제 ${JSON.stringify(got)}`);
}

// ② 코치 현황 줄 · 신호 — 같은 값이 문장에 들어가는지
const sig = (c) => computeSignals({
  now: at(c.now[0], c.now[1]), targetDays: 3, fallbackPhase: 'cut', logs: [], weights: [], exNames: {},
  project: {
    startedAt, months: c.months, phases: [{ phase: 'cut', from: 1, to: c.months }], trackOffset: 0, startWeightKg: 80,
    track: Array.from({ length: c.months + 1 }, (_, m) => ({ weightKg: 80 - m })),
  },
  lastCheckinAt: c.last ? iso(at(c.last[0], c.last[1])) : null,
  lastCheckinMonth: c.last ? c.last[2] : 0,
});
const line = (r) => r.status.find((x) => x.t.startsWith('4주 체크인'))?.t ?? '(줄 없음)';
const due = (r) => r.signals.some((x) => x.key === 'checkin_due');
const days = (r) => r.status.find((x) => x.t.startsWith('프로젝트: '))?.t ?? '(줄 없음)';

let r = sig({ months: 12, last: [30, 9, 1], now: [56, 9] });
check(line(r) === '4주 체크인: 지금 할 때가 됨(마지막 체크인 26일 전)' && due(r), '이틀 늦게 체크인한 회원 · 56일째 — 코치도 "할 때"(예전엔 "2일 남음")', line(r));
check(days(r).startsWith('프로젝트: 56일째'), '프로젝트 날 수도 달력 기준(56일째)', days(r));
r = sig({ months: 12, last: [30, 9, 1], now: [54, 9] });
check(line(r) === '4주 체크인: 다음 체크인까지 2일 남음' && !due(r), '같은 회원 · 54일째 — "2일 남음", 체크인 신호 없음', line(r));
r = sig({ months: 6, last: null, now: [28, 8] });
check(line(r) === '4주 체크인: 지금 할 때가 됨(아직 한 번도 안 함)' && due(r), '체크인 없음 · 28일째 아침 — "할 때"(예전엔 시작 시각 23시가 지나야)', line(r));
r = sig({ months: 6, last: null, now: [27, 23] });
check(line(r) === '4주 체크인: 다음 체크인까지 1일 남음' && !due(r), '체크인 없음 · 27일째 밤 — "1일 남음"', line(r));
r = sig({ months: 6, last: [168, 9, 6], now: [169, 9] });
check(line(r) === '4주 체크인: 프로젝트 기간이 끝나 이 프로젝트의 체크인은 더 없음' && !due(r), '마지막 달 체크인 뒤 — 체크인을 더 권하지 않는다', line(r));
r = sig({ months: 6, last: null, now: [220, 9] });
check(line(r).includes('더 없음') && !due(r), '기간 + 4주가 지남 — 체크인을 더 권하지 않는다(예전엔 끝없이 "할 때")', line(r));
r = computeSignals({ now: at(40, 9), targetDays: 3, fallbackPhase: 'keep', logs: [], weights: [], exNames: {}, project: null, lastCheckinAt: null });
check(line(r) === '(줄 없음)' && !due(r), '프로젝트 없음 — 체크인 줄 · 신호 없음', line(r));

// ③ 너무 빠른 감량(12/21 대표 결정) — 빌드된 엔진 복사본 · 리포트 템플릿이 같은 표의 답을 내는지
const { lossPace } = require('../../functions/lib/engine/projection');
const { templateReport } = require('../../functions/lib/bodyProject');
const d0 = Date.UTC(2026, 11, 1, 0);
const isoD = (d) => new Date(d0 + d * 86_400_000).toISOString();
for (const c of table.pace) {
  const got = lossPace(c.prevKg, isoD(0), c.kg, isoD(c.days), c.strategy);
  check(!!got && got.tooFast === c.tooFast, `빠른 감량: ${c.name}`, `기대 ${c.tooFast} · 실제 ${JSON.stringify(got)}`);
}
const praise = /잘하고|잘 맞고|계획대로|예상보다 빠르게|앞서/;
for (const st of ['ahead', 'on', 'behind']) {
  const r = templateReport(st, false, true);
  const all = [r.headline, ...r.wins, ...r.adjust, r.nextFocus].join(' ');
  check(!praise.test(all) && r.adjust.length >= 2, `너무 빠름 · 상태 ${st} — 리포트가 칭찬하지 않고 속도 조절 안내`, all);
}

// ④ 코치 신호도 같은 기준(7회차 B2) — 최대 감량 계획 사용자에게 코치만 '너무 빠름'이라고 하지 않는지
const { fastLossLimit } = require('../../functions/lib/engine/projection');
check(fastLossLimit('cut_fast') === lossPace(100, isoD(0), 99, isoD(28), 'cut_fast').limitPct
  && fastLossLimit('cut') === lossPace(100, isoD(0), 99, isoD(28), 'cut').limitPct, '코치 · 리포트가 같은 기준 함수(fastLossLimit)');
for (const c of table.coachPace) {
  const now = at(21, 9);
  const weights = Array.from({ length: 22 }, (_, k) => {
    const t = at(k, 9);
    return { date: iso(t).slice(0, 10), createdAt: iso(t), kg: 100 * (1 - (c.weeklyPct / 100) * (k / 7)) };
  });
  const r = computeSignals({
    now, targetDays: 3, fallbackPhase: 'cut', logs: [], weights, exNames: {},
    project: {
      startedAt, months: 6, phases: [{ phase: 'cut', from: 1, to: 6 }], trackOffset: 0, startWeightKg: 100,
      track: Array.from({ length: 7 }, (_, m) => ({ weightKg: 100 - 3 * m })), strategy: c.strategy,
    },
    lastCheckinAt: null,
  });
  const got = r.signals.some((x) => x.key === 'fast_loss');
  check(got === c.fastLoss, c.name, `기대 ${c.fastLoss} · 실제 ${got}`);
}

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과');
process.exit(fail ? 1 : 0);
