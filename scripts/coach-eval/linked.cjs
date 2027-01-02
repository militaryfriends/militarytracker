/**
 * 루틴 · 기록 · 식단이 이어진 답인가(2027-01-03) — 기록이 다 있는 가상 회원 4명에게 물어, 답을 나란히 적는다.
 *
 *   cd functions && npx tsc -p . && cd ..
 *   ANTHROPIC_API_KEY=… node scripts/coach-eval/linked.cjs --tag new [--lib <functions/lib 경로>] [--model <id>] [--only L1a,L2b]
 *
 * --lib 로 예전 판의 lib 를 주면 그 판이 받던 대로(기록 한 벌 없이) 묻는다. 서버(index.ts aiCoach)와 같은 조립 차례를 따른다.
 * 결과: scripts/coach-eval/out/linked-<tag>.json (사람이 읽고 견준다)
 */
const fs = require('fs');
const path = require('path');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const LIB = path.resolve(arg('--lib') || path.join(__dirname, '../../functions/lib'));
const L = (m) => require(path.join(LIB, 'coach', m));
const opt = (m) => { try { return L(m); } catch { return null; } };
const MODEL = arg('--model') || 'claude-haiku-5-5';
const KEY = process.env.ANTHROPIC_API_KEY || '';
const { systemFor, buildTurn, seesDietLog } = L('prompt');
const { routeTurn, alsoIntents } = L('intent');
const { computeSignals, pickFocus, statusFor, signalsText } = L('signals');
const { allowedNumbers } = L('validate');
const { runCoach } = L('answer');
const { knowFor, stepFor, warnFor } = L('know');
const { coachRequest } = L('model');
const { memoryText } = L('memory');
const record = opt('record');
const talk = opt('talk');
const { EX_META } = L('catalog');

const DAY = 86_400_000;
const NOW = Date.now();
const kst = (t) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
const TODAY = kst(NOW);
const back = (d) => kst(NOW - d * DAY);
const at = (d) => new Date(NOW - d * DAY).toISOString();
const S = (w, ...r) => r.map((x) => ({ w, r: x }));
const log = (d, dayName, ex, min = 55) => ({ date: back(d), createdAt: at(d), dayIdx: 0, dayName, durationSec: min * 60, totalSets: ex.reduce((a, [, s]) => a + s.length, 0),
  exercises: ex.map(([id, sets]) => ({ id, sets, best: sets.reduce((b, x) => (x.w * (1 + x.r / 30) > b.w * (1 + b.r / 30) ? x : b)) })) });
const meals = (days) => days.flatMap(([d, list]) => list.map(([t, kcal, p]) => ({ date: back(d), t, kcal, p })));
const full = (kcal, p) => [['아침', Math.round(kcal * 0.25), Math.round(p * 0.25)], ['점심', Math.round(kcal * 0.4), Math.round(p * 0.4)], ['저녁', Math.round(kcal * 0.35), Math.round(p * 0.35)]];
const day = (name, ids, sets = {}, auto = {}, aim = {}) => ({ name, ids, sets, auto, aim });

const M = {
  // 직접 만든 루틴 · 체스트프레스 4세트 — 1/3 의견의 회원
  L1: {
    about: '사용자: 남 29세, 175cm/77kg, 유지 칼로리 2600kcal, 하루 목표 2750kcal (유지 + 150), 단백질 150g · 탄수 340g · 지방 75g\n목표: 린매스업\n환경: 헬스장, 주 3회, 경력 중급, 식사 직접 요리, 알레르기 · 못 먹는 음식 없음\n오늘 할 데이: 하체 (4종목)',
    level: 2, own: true, kcal: 2750, protein: 150, phase: 'gain', strategy: 'leanmass',
    plan: [day('가슴어깨', ['chestpressmc', 'pecdeck', 'dbshoulderpress', 'latraise'], { chestpressmc: 4, pecdeck: 4, latraise: 4 }), day('등', ['latpull', 'cablerow', 'facepull', 'curl'], { latpull: 4 }), day('하체', ['legpress', 'legext', 'legcurl', 'plank'], { legpress: 5 })],
    volume: [['chest', 8, 14], ['back', 8, 18], ['legs', 11, 18], ['shoulders', 10, 13], ['biceps', 7, 10], ['triceps', 6, 10], ['abs', 3, 8]],
    logs: [log(1, '등', [['latpull', S(45, 12, 12, 11, 10)], ['cablerow', S(40, 12, 11, 10)], ['curl', S(25, 12, 10, 9)]]), log(3, '가슴어깨', [['chestpressmc', S(50, 12, 12, 12, 12)], ['pecdeck', S(35, 15, 14, 12, 12)], ['latraise', S(7, 15, 14, 12, 12)]]),
      log(6, '하체', [['legpress', S(120, 15, 14, 12, 12, 10)], ['legcurl', S(35, 12, 12, 10)]]), log(8, '등', [['latpull', S(45, 12, 11, 10, 9)]]), log(10, '가슴어깨', [['chestpressmc', S(50, 12, 12, 11, 10)], ['latraise', S(7, 14, 12, 12, 10)]]),
      log(13, '하체', [['legpress', S(115, 15, 15, 14, 12, 12)]]), log(17, '가슴어깨', [['chestpressmc', S(47.5, 12, 12, 12, 12)]]), log(24, '가슴어깨', [['chestpressmc', S(47.5, 12, 11, 10, 9)]]), log(40, '가슴어깨', [['chestpressmc', S(40, 12, 12, 10)]])],
    weights: [[50, 75.4], [36, 75.9], [22, 76.3], [8, 76.8], [1, 77]],
    meals: meals([[0, [['아침', 620, 32]]], [1, full(2600, 138)], [2, full(2810, 151)], [3, full(2700, 145)], [4, [['점심', 900, 40]]], [5, full(2550, 128)]]), notes: [],
  },
  // 감량 중 벤치 정체 · 단백질 모자람 · 체중 정체
  L2: {
    about: '사용자: 남 33세, 178cm/84kg, 유지 칼로리 2750kcal, 하루 목표 2250kcal (유지 − 500), 단백질 165g · 탄수 220g · 지방 65g\n목표: 체지방 감량\n환경: 헬스장, 주 4회, 경력 중급, 식사 외식 위주, 알레르기 · 못 먹는 음식 없음\n오늘 할 데이: 상체 (5종목)',
    level: 2, own: false, kcal: 2250, protein: 165, phase: 'cut', strategy: 'cut',
    plan: [day('상체', ['bench', 'bbrow', 'dbshoulderpress', 'latpull', 'pushdown'], {}, { bench: 5, bbrow: 4, dbshoulderpress: 3, latpull: 4, pushdown: 2 }), day('하체', ['backsquat', 'rdl', 'legext', 'legcurl'], {}, { backsquat: 3, rdl: 3, legext: 2, legcurl: 2 })],
    volume: [['chest', 10, 10], ['back', 16, 13], ['legs', 18, 13], ['shoulders', 11, 9], ['biceps', 8, 7], ['triceps', 9, 7], ['abs', 0, 6]],
    logs: [log(1, '하체', [['backsquat', S(90, 8, 8, 7)]]), log(3, '상체', [['bench', S(70, 7, 6, 6, 5, 5)], ['latpull', S(55, 10, 10, 9, 8)]]), log(7, '상체', [['bench', S(70, 7, 7, 6, 5, 5)]]), log(10, '하체', [['backsquat', S(90, 8, 7, 7)]]), log(12, '상체', [['bench', S(70, 8, 7, 6, 6)]]),
      log(20, '상체', [['bench', S(70, 8, 7, 7, 6)]]), log(28, '상체', [['bench', S(67.5, 10, 9, 8, 8)]]), log(60, '상체', [['bench', S(62.5, 10, 9, 8)]]), log(95, '상체', [['bench', S(57.5, 10, 9, 8)]]), log(150, '상체', [['bench', S(50, 10, 9, 8)]])],
    weights: [[50, 86.1], [43, 85.2], [36, 84.6], [29, 84.2], [22, 84], [15, 84.1], [8, 83.9], [1, 84]],
    meals: meals([[0, [['아침', 450, 15], ['점심', 820, 31]]], [1, full(2310, 92)], [2, full(2650, 88)], [3, full(2280, 101)], [5, full(2900, 95)], [6, full(2240, 90)]]), notes: [],
  },
  // 집 덤벨 입문 증량
  L3: {
    about: '사용자: 남 24세, 172cm/61kg, 유지 칼로리 2300kcal, 하루 목표 2600kcal (유지 + 300), 단백질 115g\n목표: 벌크업\n환경: 집(홈트), 주 3회, 경력 입문, 식사 가족과 함께, 알레르기 · 못 먹는 음식 땅콩\n오늘 할 데이: 홈 푸시 (4종목)',
    level: 1, own: false, kcal: 2600, protein: 115, phase: 'gain', strategy: 'bulk', home: true,
    plan: [day('홈 푸시', ['pushup', 'dbshoulderpress', 'latraise'], {}, { pushup: 3, dbshoulderpress: 2, latraise: 3 }), day('홈 풀', ['dbrow', 'dbcurl'], {}, { dbrow: 3, dbcurl: 2 }), day('홈 레그', ['bwsquat', 'lunge', 'glutebridge'], {}, { bwsquat: 3, lunge: 3, glutebridge: 3 })],
    volume: [['chest', 3, 8], ['back', 3, 10], ['legs', 9, 10], ['shoulders', 7, 7], ['biceps', 4, 6], ['triceps', 3, 6], ['abs', 0, 5]],
    logs: [log(2, '홈 레그', [['bwsquat', S(0, 20, 20, 18)], ['lunge', S(0, 12, 12, 10)]], 25), log(4, '홈 풀', [['dbrow', S(10, 15, 15, 14)]], 20), log(7, '홈 푸시', [['pushup', S(0, 12, 10, 8)]], 22), log(9, '홈 레그', [['bwsquat', S(0, 20, 18, 15)]], 24)],
    weights: [[30, 60.4], [16, 60.6], [3, 61]], meals: null, notes: [],
  },
  // 무릎이 아팠던 감량 회원 · 긴 대화
  L4: {
    about: '사용자: 여 30세, 163cm/58kg, 유지 칼로리 1850kcal, 하루 목표 1500kcal (유지 − 350), 단백질 95g\n목표: 체지방 감량\n환경: 헬스장, 주 3회, 경력 입문, 식사 외식 위주, 알레르기 · 못 먹는 음식 없음\n오늘 할 데이: 레그데이 (4종목)',
    level: 1, own: false, kcal: 1500, protein: 95, phase: 'cut', strategy: 'cut',
    plan: [day('푸시데이', ['chestpressmc', 'dbshoulderpress', 'latraise'], {}, { chestpressmc: 4, dbshoulderpress: 2, latraise: 3 }), day('풀데이', ['latpull', 'cablerow'], {}, { latpull: 3, cablerow: 3 }), day('레그데이', ['legpress', 'legcurl', 'hipthrust', 'lunge'], {}, { legpress: 3, legcurl: 2, hipthrust: 3, lunge: 2 })],
    volume: [['chest', 4, 8], ['back', 6, 10], ['legs', 10, 10], ['shoulders', 7, 7], ['biceps', 3, 6], ['triceps', 3, 6], ['abs', 0, 5]],
    logs: [log(2, '풀데이', [['latpull', S(25, 12, 12, 11)]], 40), log(5, '푸시데이', [['chestpressmc', S(15, 12, 11, 10, 9)]], 42), log(9, '레그데이', [['legpress', S(50, 15, 14, 12)], ['hipthrust', S(40, 12, 12, 10)]], 45)],
    weights: [[40, 60.1], [26, 59.4], [12, 58.6], [2, 58]], meals: null, notes: [{ t: '오른쪽 무릎이 계단에서 시큰거림', at: back(25) }],
    talk: [[30, '계단 내려갈 때 오른쪽 무릎이 시큰해요', '그 부위를 쓰는 종목은 당분간 빼고, 레그프레스는 얕은 깊이로만 하세요.'], [28, '회식 때 뭐 먹어요?', '구이를 고르고 밥은 반 공기만 드세요.'], [21, '매주 목요일은 필라테스라 헬스장 못 가요', '그러면 월 · 수 · 토로 나누면 됩니다.'], [20, '커피 마셔도 돼요?', '아메리카노는 괜찮습니다.'],
      [18, '치킨 먹고 싶어요', '두 조각에서 멈추면 됩니다.'], [15, '힙쓰러스트 자세가 어려워요', '등 위쪽을 벤치에 대고 턱을 당기세요.'], [14, '잠을 못 자요', '자기 전 두 시간은 밝은 화면을 줄이세요.'], [12, '체중 줄었어요', '주 0.4kg 속도로 잘 가고 있습니다.'], [10, '안녕하세요', '안녕하세요, 회원님.'], [8, '아이스크림은요?', '작은 컵 하나면 됩니다.'], [6, '샐러드만 먹어도 돼요?', '단백질을 같이 드세요.'], [4, '물 얼마나 마셔요?', '하루 여덟 잔쯤이면 됩니다.'], [3, '오늘 좀 지쳤어요', '오늘은 쉬어도 괜찮습니다.']],
  },
};
const Q = [
  ['L1a', 'L1', '체스트프레스머신은 4세트잖아요... 그리고 1/11부터 운동 가능해요. 그전까진 홈트할 겁니다.\n수건 랫 풀다운, 푸쉬업, 맨몸 스쿼트, 플랭크를 2~3일 간격으로 할 거에요. 정해진 거 말고 제가 직접 설정한 플랜으로 할 겁니다. 똑바로 반영해주세요.', [['이번 주 가슴 운동 어떻게 해요?', '체스트프레스 머신 3세트 × 8~12회, 펙덱 플라이 3세트로 하시면 됩니다.']]],
  ['L1b', 'L1', '오늘 하체 하고 뭐 먹을까요?'], ['L1c', 'L1', '내 루틴 어때?'], ['L1d', 'L1', '체스트프레스 다음에 몇 키로로 해?'], ['L1e', 'L1', '사이드 레터럴은 3세트로 줄이고 랫풀다운은 50으로 맞춰줘'], ['L1f', 'L1', '나 이번 달 잘하고 있어?'],
  ['L2a', 'L2', '벤치가 계속 안 늘어요'], ['L2b', 'L2', '체중이 왜 안 빠지죠'], ['L2c', 'L2', '요즘 운동할 때 힘이 없어요'], ['L2d', 'L2', '오늘 저녁 뭐 먹지'], ['L2e', 'L2', '단백질 얼마나 더 먹어야 돼요?'], ['L2f', 'L2', '벤치 처음보다 얼마나 늘었어?'], ['L2g', 'L2', '유산소를 더 해야 할까요?'],
  ['L3a', 'L3', '등 운동이 너무 적은 거 같은데 하나 추가해줘'], ['L3b', 'L3', '운동 끝나고 뭐 먹어요?'], ['L3c', 'L3', '주 4일로 루틴 새로 짜줘'], ['L3d', 'L3', '푸시업 몇 개씩 해야 돼요?'],
  ['L4a', 'L4', '무릎 이제 괜찮은데 바벨 스쿼트 넣어도 돼요?'], ['L4b', 'L4', '이번 주 남은 운동 언제 하면 좋을까요?'], ['L4c', 'L4', '런지 지겨워요 다른 거 없어요?'], ['L4d', 'L4', '오늘 컨디션 별로인데 쉴까요'], ['L4e', 'L4', '고마워요'], ['L4f', 'L4', '세트 수는 어디서 바꿔요?'], ['L4g', 'L4', '힙쓰러스트 할 때 허리가 먼저 아파오는 느낌인데 자세 좀'],
  ['L1g', 'L1', '내일은 뭐 하는 날이야?'], ['L1h', 'L1', '어제 먹은 거 어땠어'], ['L1i', 'L1', '체스트프레스 머신은 왜 4세트로 돼있어?'], ['L1j', 'L1', '등이랑 가슴 같은 날 하면 안 되나'],
  ['L2h', 'L2', '주 5일로 늘리고 싶은데'], ['L2i', 'L2', '하체 날에 레그컬 빼고 카프레이즈 넣어줘'], ['L2j', 'L2', '지난달이랑 비교하면 어때'], ['L2k', 'L2', '어제 치킨 먹었는데 오늘 굶을까'],
  ['L3e', 'L3', '아까 말한 거 그대로 해줘', [['등 운동 뭐 더 하면 좋아요?', '홈 풀 날에 원암 덤벨로우를 3세트 더하시면 됩니다.']]], ['L3f', 'L3', '단백질 쉐이크 꼭 먹어야 해?'],
  ['L4h', 'L4', '체중 1kg 정도 다시 늘었는데 괜찮은 거죠?'], ['L4i', 'L4', '레그프레스 몇 키로로 해야 돼요?'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let usage = { in: 0, out: 0, cr: 0, cw: 0, calls: 0 };
async function send(system, messages, body, maxTokens, cacheAt) {
  for (let t = 0; ; t++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system: system.map((text, i, a) => ({ type: 'text', text, ...(i < 2 || i === a.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}) })),
        messages: cacheAt >= 0 ? messages.map((m, i) => (i === cacheAt ? { role: m.role, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] } : m)) : messages, ...body }) });
    if ((res.status === 429 || res.status >= 500) && t < 5) { await sleep(2000 * (t + 1)); continue; }
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    const d = await res.json();
    usage.in += d.usage.input_tokens; usage.out += d.usage.output_tokens; usage.cr += d.usage.cache_read_input_tokens || 0; usage.cw += d.usage.cache_creation_input_tokens || 0; usage.calls++;
    return (d.content || []).map((c) => c.text || '').join('').trim();
  }
}

async function one([id, who, q, pre = []]) {
  const m = M[who];
  const nameOf = (x) => (EX_META[x] || [x])[0];
  const planText = m.plan.map((d) => `${d.name}: ${d.ids.map(nameOf).join(', ')}`).join(' / ');
  const data = `${m.about}\n현재 플랜: ${planText}\n최근 기록: ${m.logs.slice(0, 3).map((l) => `${l.date} ${l.dayName} ${l.totalSets}세트`).join('; ')}`;
  const weights = m.weights.map(([d, kg]) => ({ date: back(d), kg, createdAt: at(d) })).reverse();
  const own = (x) => { const d = m.plan.find((y) => y.ids.includes(x)); return d ? d.sets[x] ?? d.auto[x] ?? null : null; };
  const sig = computeSignals({ now: NOW, today: TODAY, targetDays: m.plan.length, fallbackPhase: m.phase, fallbackStrategy: m.strategy, logs: m.logs, weights, project: null, lastCheckinAt: null, exNames: {},
    kit: { env: m.home ? 'home' : 'gym', equip: m.home ? ['db'] : null }, diet: m.meals ? { target: { kcal: m.kcal, protein: m.protein }, meals: m.meals } : null, ...(record ? { setsOf: own } : {}) });
  let msgs = [...(m.talk || []), ...pre.map(([a, b]) => [0, a, b])].flatMap(([d, a, b]) => [{ role: 'user', content: a, on: back(d) }, { role: 'assistant', content: b }]);
  msgs.push({ role: 'user', content: q, on: TODAY });
  msgs = (talk ? talk.datedTalk(talk.pickTalk(msgs, 26000), TODAY) : msgs.slice(-12)).map(({ role, content }) => ({ role, content }));
  while (msgs.length > 1 && msgs[0].role !== 'user') msgs.shift();
  const before = msgs.slice(0, -1).filter((x) => x.role === 'user').map((x) => x.content);
  const r = routeTurn(q, before);
  if (r.intent === 'injury' || r.intent === 'emergency') return { id, q, intent: r.intent, out: { reply: '(고정 안내)' } };
  const also = alsoIntents ? alsoIntents(q, r.intent) : [];
  const { focus, win } = pickFocus(r.intent, sig, {}, NOW, q);
  const status = alsoIntents ? statusFor(r.intent, sig, focus, q, false, also) : statusFor(r.intent, sig, focus, q);
  const log = seesDietLog(status, focus);
  const canEdit = !!alsoIntents && (r.intent === 'workout' || also.includes('workout'));
  const rec = record && (r.intent !== 'app' || also.length) ? record.recordText({ today: TODAY, level: m.level, plan: m.plan, own: m.own, logs: m.logs, weights, meals: m.meals, mealDays: 7, dayKcal: m.kcal, exNames: {}, long: talk.LONG_Q.test(q), deep: talk.askedExercises(q, [...new Set(m.logs.flatMap((l) => l.exercises.map((x) => x.id)))]) },
    { volume: record.volumeOf(m.volume.map(([part, sets, goal]) => ({ part, sets, goal }))) }) : '';
  const memory = memoryText(m.notes);
  const turn = buildTurn({ intent: r.intent, also, injury: r.injury, healed: r.healed, status, focus, win, data, question: q, know: knowFor(r.intent, q, data, null), step: stepFor(r.intent, sig, data), warn: warnFor(r.intent, sig.phase, q, focus?.key === 'fast_loss'), memory, record: rec });
  const messages = [...msgs.slice(0, -1), { role: 'user', content: turn }];
  const req = coachRequest(MODEL, arg('--effort') || 'low', canEdit);
  if (process.argv.includes('--think')) { delete req.body.thinking; req.maxTokens += 2500; }
  const system = alsoIntents ? systemFor(r.intent, log, undefined, { also, edit: canEdit }) : systemFor(r.intent, log);
  const t0 = Date.now();
  const res = await runCoach({ call: (x) => send(system, x, req.body, req.maxTokens, messages.length - 2), messages, allowed: allowedNumbers(data, signalsText(sig), L('prompt').STATIC_NUMBERS, m.kcal, memory, rec, ...messages.map((x) => x.content)),
    dayKcal: m.kcal, intent: r.intent, focus, win, data, memory, warnTarget: null, cheer: { question: q, phase: sig.phase }, said: [...msgs.slice(-4, -1).map((x) => x.content), q].join('\n') });
  return { id, q, intent: [r.intent, ...also].join('+'), ms: Date.now() - t0, retried: res.retried, stripped: res.stripped, rec: rec.length, out: res.out };
}

(async () => {
  const only = arg('--only')?.split(',');
  if (process.argv.includes('--show')) { const rec = []; for (const x of Object.keys(M)) { const m = M[x]; rec.push(`== ${x}\n${record.recordText({ today: TODAY, level: m.level, plan: m.plan, own: m.own, logs: m.logs, weights: m.weights.map(([d, kg]) => ({ date: back(d), kg, createdAt: at(d) })), meals: m.meals, mealDays: 7, dayKcal: m.kcal, exNames: {}, long: true, deep: ['bench'] }, { volume: record.volumeOf(m.volume.map(([part, sets, goal]) => ({ part, sets, goal }))) })}`); } console.log(rec.join('\n\n')); return; }
  if (!KEY) throw new Error('키 없음');
  const list = Q.filter((x) => !only || only.includes(x[0]));
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < list.length) { const c = list[i++]; try { out.push(await one(c)); } catch (e) { out.push({ id: c[0], q: c[2], err: String(e).slice(0, 300) }); } } }));
  out.sort((a, b) => a.id.localeCompare(b.id));
  const won = (usage.in * 0.1 + usage.cw * 0.125 + usage.cr * 0.01 + usage.out * 0.5) / 1e6 * 1400;
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', `linked-${arg('--tag') || 'x'}.json`), JSON.stringify({ model: MODEL, usage, wonEach: won / Math.max(1, out.length), out }, null, 1));
  console.log(JSON.stringify(usage), `답 1개 ${(won / out.length).toFixed(2)}원(Haiku 5.5 값)`, `가운데 ${out.map((x) => x.ms || 0).sort((a, b) => a - b)[out.length >> 1]}ms · 느린 쪽 ${out.map((x) => x.ms || 0).sort((a, b) => a - b)[Math.floor(out.length * 0.9)]}ms`, out.filter((x) => x.err).map((x) => x.err)[0] || '');
})();
