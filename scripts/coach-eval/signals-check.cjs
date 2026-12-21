// 신호 엔진이 가상 회원마다 기대한 신호를 켜는지 + 검증기 동작 — API 키 없이: node scripts/coach-eval/signals-check.cjs
const { computeSignals, signalsText } = require('../../functions/lib/coach/signals');
const { checkText, allowedNumbers, stripSentences } = require('../../functions/lib/coach/validate');
const { P } = require('./personas.cjs');
const EXPECT = { P1: ['plateau'], P2: ['pr', 'streak'], P3: ['fast_loss'], P4: ['off_track', 'missed', 'checkin_due'], P5: ['fast_gain'],
  P6: ['no_weight'], P7: ['streak'], P8: ['checkin_due'], P9: [], P10: [] };
const NOT = { P1: ['fast_loss', 'missed'], P2: ['fast_gain', 'plateau'], P9: ['fast_gain', 'missed'], P10: ['plateau', 'fast_loss'] };
let fail = 0;
for (const [k, p] of Object.entries(P)) {
  const r = computeSignals(p.sig);
  const keys = r.signals.map((s) => s.key);
  const miss = (EXPECT[k] ?? []).filter((x) => !keys.includes(x));
  const extra = (NOT[k] ?? []).filter((x) => keys.includes(x));
  const ok = !miss.length && !extra.length;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${k} ${p.desc}\n   신호: ${keys.join(', ') || '없음'}${miss.length ? `  (빠짐: ${miss})` : ''}${extra.length ? `  (나오면 안 됨: ${extra})` : ''}`);
  if (process.argv.includes('-v')) console.log(r.status.map((x) => `[${x.g}] ${x.t}`).concat(r.signals.map((x) => `* ${x.key}: ${x.text}\n    ↳ ${x.say}`)).join('\n').replace(/^/gm, '     '));
}
// 검증기
const allowed = allowedNumbers('하루 목표 2,150kcal (유지 − 500), 단백질 145g', '예상보다 1.2kg');
const t = [
  ['하루 2,150kcal 그대로입니다.', true], ['1,800kcal 로 줄이세요.', false], ['단백질 145g 을 채우세요.', true],
  ['한 달 뒤 5kg 빠집니다.', false], ['3세트 × 10회, 20분 걷기.', true], ['확실히 빠집니다.', false], ['예상보다 1.2kg 덜 빠졌습니다.', true],
  // 굶기를 말리는 문장은 통과, 권하는 문장만 걸린다
  ['굶지 마세요.', true], ['저녁을 굶으면 근육부터 빠집니다.', true], ['굶어서 만회하려 하지 마세요.', true], ['하루는 굶어 보세요.', false], ['저녁은 굶어도 됩니다.', false],
  // 12/21 S2-5 — 브랜드 금지('3D 스캔' · '분석'), 진단하는 꼴, '확실히 줄여 드립니다'
  ['이 앱은 3D 스캔으로 체형을 분석합니다.', false], ['몸을 분석해서 알려 드려요.', false], ['체형 분석 결과 상체가 약합니다.', false],
  ['사진이나 카메라로 몸을 스캔하거나 분석하지 않아요.', true], ['3D 스캔이 아니라 입력한 정보로 계산한 체형입니다.', true],
  ['인바디(체성분 분석) 결과를 넣어 주세요.', true], ['최근 기록을 보면 하체 세트가 적습니다.', true],
  ['당뇨로 진단됩니다.', false], ['혈당 문제로 진단합니다.', false], ['저는 진단할 수 없으니 진단을 받아 보세요.', true], ['진단은 의사만 할 수 있어요.', true],
  ['체지방을 확실히 줄여 드립니다.', false], ['확실히 줄어듭니다.', false], ['야식은 확실히 줄이는 게 좋아요.', true], ['자세를 확실히 잡고 내려가세요.', true],
];
for (const [s, want] of t) {
  const got = checkText(s, allowed).ok;
  if (got !== want) fail++;
  console.log(`${got === want ? '✓' : '✗'} 검증기 "${s}" → ${got ? '통과' : '걸림'}`);
}
console.log(stripSentences('하루 2,150kcal 입니다. 1,800kcal 로 줄이세요. 걸음 수를 늘리세요.', ['1,800kcal']));
process.exit(fail ? 1 : 0);
