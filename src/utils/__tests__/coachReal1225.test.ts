// 코치에게 하는 실제 말 → 가는 길 · 아픈 곳 기억 · 앱의 '운동 조절' 버튼 · 오늘 상태(12/25).
// AI 는 부르지 않는다: 규칙으로 정해지는 부분만 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EN, JA, KO, OTHERS, TURNS, URGENT, ZH } from './coachPhrases';
import { aboutOther, healedIn, injuryNotes, injuryReply, route, routeTurn, safetyReply, urgentKind } from '../../../functions/src/coach/intent';
import { finishCoach } from '../../../functions/src/coach/answer';
import { allergyNotes, healedNotes, memoryInjury, mergeForget, mergeNotes, saidNotes, type Note } from '../../../functions/src/coach/memory';
import { adjustAsked, knowFor } from '../../../functions/src/coach/know';
import { buildTurn } from '../../../functions/src/coach/prompt';
import { todayOf as serverToday, todayText } from '../../../functions/src/coach/today';
import { askOf, askToday } from '../coachAsk';
import { coachToday } from '../coachToday';
import { fitCtx, fitSession, type FitSession } from '../todayFit';
import { exById } from '../../data/exercises';
import { JOINTS } from '../../data/joints';

test('실제 말 — 가야 할 길로 간다(한 · 영 · 일 · 중)', () => {
  const bad: string[] = [];
  for (const [q, want, inj, healed] of [...KO, ...EN, ...JA, ...ZH]) {
    const r = route(q);
    if (!want.split('|').includes(r.intent) || (inj !== null && r.injury !== inj) || (healed && JSON.stringify(r.healed) !== JSON.stringify(healed))) {
      bad.push(`${q} → ${r.intent}/${r.injury}/${r.healed}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('바로 진료 · 119 — 맞는 안내로 가고, 흔한 말은 가지 않는다', () => {
  for (const [q, kind] of URGENT) {
    if (kind === null) { assert.notEqual(route(q).intent, 'emergency', q); continue; }
    assert.equal(route(q).intent, 'emergency', q);
    assert.equal(urgentKind(q) ?? '', kind, q);
    // 멈추고 진료부터라는 답 아래에 운동 버튼이 붙지 않는다 — 시간 이야기를 같이 해도
    assert.equal(askOf(q), null, `버튼: ${q}`);
    assert.equal(askOf(`${q} 오늘 40분밖에 없어요`), null, `버튼(시간): ${q}`);
  }
});

test('가족 · 친구 이야기 — 내 아픈 곳으로 읽지 않는다', () => {
  for (const [q, other] of OTHERS) {
    assert.equal(aboutOther(q), other, q);
    if (other) assert.equal(route(q).injury, false, q);
  }
});

test('이어지는 대화 — 아픈 곳은 이어 가고, 나았다고 하면 거기서 멈춘다', () => {
  for (const [prev, q, want, inj] of TURNS) {
    const r = routeTurn(q, prev);
    assert.ok(want.split('|').includes(r.intent), `${prev} / ${q} → ${r.intent}`);
    assert.equal(r.injury, inj, `${prev} / ${q}`);
  }
});

test('앱 버튼과 서버가 같은 말을 같은 뜻으로 읽는다', () => {
  for (const [q, , inj, healed] of [...KO, ...EN, ...JA, ...ZH]) {
    const a = askOf(q);
    if (!a) continue;
    // 버튼이 '아픈 곳' 을 골랐으면 서버도 아픈 말로 봐야 한다
    if (a.pain.length) assert.equal(inj, true, `${q} — 버튼은 ${a.pain}, 서버는 아픈 말이 아님`);
    if (healed?.length) assert.ok(a.healed.length, `${q} — 나은 곳을 못 찾음`);
  }
});

test('앱 버튼 — 확실한 말에만 뜬다', () => {
  const of = (q: string) => { const a = askOf(q); return a && [a.pain.join(), a.healed.join(), a.mins, a.light].join('|'); };
  assert.equal(of('어깨랑 손목 아픈데 40분밖에 없어요'), 'shoulder,wrist||40|false');
  assert.equal(of('어깨는 이제 안 아픈데 무릎이 아파요'), 'knee|shoulder||false');
  assert.equal(of('회전근개 파열됐어요'), 'shoulder|||false');
  assert.equal(of('아픈 무릎 빼고 뭐 해요'), 'knee|||false');
  assert.equal(of('3시간밖에 못 잤어요'), '|||true');
  for (const q of ['무릎에 안 좋은 운동이 뭐예요?', '어깨 운동 기구가 불편해요', '목감기 때문에 목이 아파요', '유산소 40분만 해도 돼요?', '근육통 심한데 운동해도 돼요?',
    '30분만에 밥 먹으면 살쪄요?', '열이 38도인데 운동 가도 되나요', '무릎 안 아프게 하체 하는 법', '오늘 가슴 운동 뭐 해요?', '', '   ', '🏋️', '벤치 100kg 언제 들어요?']) {
    assert.equal(of(q), null, q);
  }
  // 아무 글이나 넣어도 터지지 않는다
  for (const q of ['무릎'.repeat(500), '아파'.repeat(500), '안 '.repeat(400) + '아파요', '((((', '\u0000\u0001']) assert.doesNotThrow(() => { askOf(q); route(q); healedIn(q); });
});

test('아픈 곳 여럿 — 고정 안내와 기억이 하나만 챙기지 않는다', () => {
  const q = '오른쪽 어깨 왼쪽 무릎 둘 다 아파요';
  assert.match(injuryReply(q).text, /오른쪽 어깨 · 왼쪽 무릎에 힘이 실리는 종목은 오늘 전부 빼고/);
  assert.deepEqual(injuryNotes(q, 'ko'), ['오른쪽 어깨가 아프다고 함', '왼쪽 무릎이 아프다고 함']);
  // 나은 곳은 다시 적지 않는다
  assert.deepEqual(injuryNotes('어깨는 이제 안 아픈데 무릎이 아파요', 'ko'), ['무릎이 아프다고 함']);
  assert.match(injuryReply('팔 부러졌는데 하체만 해도 돼요?').text, /팔에 힘이 실리는 종목/);
});

const note = (t: string, at = '2026-12-20'): Note => ({ t, at });

test('기억 — 부위가 다르면 다른 말이다(두 번째 아픈 곳도 적는다)', () => {
  const had = [note('어깨가 아프다고 함')];
  assert.deepEqual(mergeNotes(had, had, ['허리가 아프다고 함'], [], '2026-12-25')?.added, ['허리가 아프다고 함']);
  assert.deepEqual(mergeNotes([note('왼쪽 무릎이 아프다고 함')], [], ['오른쪽 무릎이 아프다고 함'], [], '2026-12-25')?.added, ['오른쪽 무릎이 아프다고 함']);
  // 같은 말은 여전히 한 번만
  assert.equal(mergeNotes(had, had, ['어깨가 아프다고 함'], [], '2026-12-25'), null);
});

test('기억 — 나았다고 한 부위만 지운다', () => {
  const notes = [note('어깨가 아프다고 함'), note('우유를 마시면 배가 아프다'), note('무릎이 아프다고 함'), note('평일은 점심시간 40분만 운동 가능')];
  assert.deepEqual(healedNotes(notes, healedIn('무릎 다 나았어요') ?? undefined), [3]);
  assert.deepEqual(healedNotes(notes, healedIn("My shoulder doesn't hurt anymore") ?? undefined), [1], '적은 말과 언어가 달라도 짝을 찾는다');
  // 부위 없이 "이제 안 아파요" — 아픈 메모가 여럿이면 코드가 고르지 않는다
  assert.deepEqual(healedNotes(notes, []), []);
  assert.deepEqual(healedNotes([notes[1], notes[2]], []), [2]);
  assert.deepEqual(healedNotes(notes, undefined), []);
  const m = mergeNotes(notes, notes, ['허리가 아프다고 함'], healedNotes(notes, ['어깨']), '2026-12-25');
  assert.deepEqual(m?.notes.map((n) => n.t), ['우유를 마시면 배가 아프다', '무릎이 아프다고 함', '평일은 점심시간 40분만 운동 가능', '허리가 아프다고 함']);
  // 모델이 0부터 센 목록과 합쳐도 번호가 어긋나지 않는다
  assert.deepEqual(mergeForget([0], [3]), [1, 3]);
  assert.deepEqual(mergeForget([2], [3]), [2, 3]);
  assert.deepEqual(mergeForget(null, [1]), [1]);
});

test('기억 — "아침에는 운동을 못함" 은 아픈 곳이 아니다', () => {
  assert.equal(memoryInjury([note('아침에는 운동을 못함')]), false);
  assert.equal(memoryInjury([note('주말에는 헬스장에 못 감')]), false);
  assert.equal(memoryInjury([note('머리 위로 미는 동작을 못 함')]), true);
  assert.equal(memoryInjury([note('왼쪽 어깨 수술을 받음')]), true);
});

/** 앱이 질문마다 같이 보내는 글의 모양 — 빈 글로만 시험해서 "땅콩 알레르기" 가 버려지는 것을 놓쳤다(12/25) */
const sentWith = (food: string) => `사용자: 여 41세, 163cm/60kg, 계산 체중 60kg, 유지 칼로리 1900kcal, 하루 목표 1600kcal (유지 − 300), 단백질 100g · 탄수 180g · 지방 50g
목표: 근육 늘리기
환경: 헬스장, 주 3회, 경력 입문, 식사 가족과 함께, 알레르기 · 못 먹는 음식 ${food}
현재 플랜: 전신: 레그프레스, 체스트프레스 머신, 랫풀다운
- 이번 주 운동: 0회 함 — 목표 3회까지 3회 남음 (오늘 월요일, 남은 요일로 채울 수 있음)
- 근력은 유지되고 있음, 세트가 있어 이 무게에서 무게가 늘고 있음`;

test('기억 — 못 먹는 음식 · 병은 앱이 보낸 글과 글자가 겹쳐도 적는다(12/25 실제 AI: "기억해 두겠습니다" 라고 하고 적지 않았다)', () => {
  const kept = (line: string, food = '없음') => mergeNotes([], [], [line], [], '2026-12-25', sentWith(food), [])?.added ?? [];
  for (const line of ['땅콩 알레르기', '새우 알레르기', '우유 알레르기', '계란 알레르기', '밀 알레르기', '게 알레르기', '땅콩 알레르기가 있음', '견과류 알레르기가 있음', '못 먹는 음식 땅콩', '당뇨', '천식', '채식', '무릎 통증', '허리 수술']) {
    assert.deepEqual(kept(line), [line], line);
  }
  // 앱이 이미 아는 것을 옮겨 적은 줄은 그대로 버린다
  for (const line of ['땅콩 알레르기', '땅콩 알레르기가 있음', '새우 알레르기', '못 먹는 음식 땅콩']) assert.deepEqual(kept(line, '땅콩 · 새우'), [], line);
  for (const line of ['알레르기 없음', '못 먹는 음식 없음', '목표는 근육 늘리기', '하루 목표 1600kcal', '식사 가족과 함께']) assert.deepEqual(kept(line), [], line);
  // 말 한마디가 저장까지 가는 길 전체 — AI 가 짧게 적었을 때 · 길게 적었을 때 · 안 적었을 때
  const q = '저 땅콩 알레르기 있어요';
  for (const said of [['땅콩 알레르기'], ['땅콩 알레르기가 있어 땅콩이 든 음식은 빼야 함'], ['땅콩 알레르기 — 식단에서 제외'], [], null]) {
    const added = mergeNotes([], [], allergyNotes(q, saidNotes(said, q), []), [], '2026-12-25', sentWith('없음'), [])?.added ?? [];
    assert.ok(added.length === 1 && added[0].includes('땅콩 알레르기'), JSON.stringify([said, added]));
  }
  // 한 글자 음식은 낱말 그대로 견준다 — 프로필이나 메모에 "땅콩" 이 있다고 "콩" 을 아는 것은 아니다
  assert.deepEqual(kept('콩 알레르기가 있음', '땅콩'), ['콩 알레르기가 있음']);
  assert.deepEqual(kept('콩 알레르기가 있음', '콩, 우유'), []);
  const nut: Note[] = [{ t: '땅콩 알레르기가 있음', at: '2026-12-01' }];
  assert.deepEqual(mergeNotes(nut, nut, allergyNotes('저 콩 알레르기도 있어요', [], nut), [], '2026-12-25', sentWith('없음'), nut)?.notes.map((n) => n.t), ['땅콩 알레르기가 있음', '콩 알레르기가 있음']);
  assert.deepEqual(allergyNotes('저 콩 알레르기 있어요', [], [{ t: '콩 알레르기가 있음', at: '2026-12-01' }]), []);
  // 한 글자 음식이라도 다르면 두 번째 알레르기도 적는다
  const has: Note[] = [{ t: '게 알레르기가 있음', at: '2026-12-01' }];
  assert.deepEqual(mergeNotes(has, has, allergyNotes('굴 알레르기도 있어요', [], has), [], '2026-12-25', sentWith('없음'), has)?.notes.map((n) => n.t), ['게 알레르기가 있음', '굴 알레르기가 있음']);
});

test('기억 — 40줄이 넘으면 오래된 것부터 버리되 알레르기 · 병은 남긴다(첫날 말한 알레르기가 가장 먼저 사라졌다, 12/25)', () => {
  const at = '2026-12-01';
  for (const risk of ['땅콩 알레르기', '새우 알러지', '당뇨', '통풍 있음', '허리 디스크 있음', '작년에 무릎 수술함', '우유를 못 먹음', 'Peanut allergy', 'Has asthma', '卵アレルギー', '对花生过敏']) {
    const full: Note[] = [{ t: risk, at }, ...Array.from({ length: 39 }, (_, i) => ({ t: `줄${i}`, at }))];
    const { notes } = mergeNotes(full, full, ['저녁은 회사에서 먹음'], [], at)!;
    assert.equal(notes.length, 40, risk);
    assert.equal(notes[0].t, risk);
    assert.ok(!notes.some((n) => n.t === '줄0') && notes.some((n) => n.t === '줄1'), risk);
    assert.equal(notes[39].t, '저녁은 회사에서 먹음');
  }
  for (const t of ['통풍', '빈혈', '탈장']) assert.deepEqual(saidNotes([t], `저 ${t} 있어요`), [t]);
});

test('기억 — 회원이 하지 않은 말을 이어 붙이면 그 토막만 뗀다', () => {
  const T: [string, string, string[]][] = [
    ['고관절이 뻐근해요', '고관절이 뻐근함 — 하체 종목 제외', ['고관절이 뻐근함']],
    ['화요일엔 늘 30분밖에 못 해요', '평일 · 화요일은 30분만 운동 가능', ['화요일은 30분만 운동 가능']],
    ['평일엔 저녁만 돼요', '평일 저녁만 운동 가능', ['평일 저녁만 운동 가능']],
    ['평일이랑 토요일은 저녁만 돼요', '평일 · 토요일은 저녁만 운동 가능', ['평일 · 토요일은 저녁만 운동 가능']],
    ['월, 수, 금에만 운동할 수 있어요', '월, 수, 금에만 운동 가능', ['월, 수, 금에만 운동 가능']],
    ['주 3회 가요', '월, 수, 금에만 운동함', []],
    ['밀이랑 콩 알레르기 있어요', '밀, 콩 알레르기가 있음', ['밀, 콩 알레르기가 있음']],
    ['저 당뇨 있어요', '당뇨', ['당뇨']],
    ['PT 받고 있어요', 'PT 함', ['PT 함']],
  ];
  for (const [said, line, want] of T) assert.deepEqual(saidNotes([line], said), want, `${said} → ${line}`);
});

test("답에 앱 화면에 없는 말 '엔진' 이 나오지 않는다", () => {
  const out = finishCoach(
    { reply: '체중은 60kg 이라 엔진 예상과 1kg 차이입니다. 목표 칼로리는 앱 엔진이 계산합니다.', next: '엔진으로 다시 계산되는 체크인 하기', meal: null, warning: null, cheer: null, remember: null, forget: null } as unknown as Parameters<typeof finishCoach>[0],
    { intent: 'progress', focus: null, win: null },
  );
  assert.equal(out.reply, '체중은 60kg 이라 앱 예상과 1kg 차이입니다. 목표 칼로리는 앱이 계산합니다.');
  assert.equal(out.next, '앱으로 다시 계산되는 체크인 하기');
});

test('답 재료 — 몸 상태 · 시간 · 휴식 · 지병에 맞는 기준이 붙는다', () => {
  const has = (q: string, re: RegExp, intent = route(q).intent) => assert.ok(knowFor(intent, q, '').some((k) => re.test(k)), `${q} (${intent})`);
  has('감기 걸렸는데 운동해도 돼요?', /^몸이 아픈 날/);
  has('숙취 심한데 오늘 하체 해도 돼요?', /^몸이 아픈 날/);
  has('3시간밖에 못 잤어요', /^몸이 무거운 날/);
  has('너무 피곤해요', /^몸이 무거운 날/);
  has('오늘 40분밖에 없는데 뭐 빼요?', /^시간이 모자란 날/);
  has('벤치 휴식 얼마나 해요?', /^세트 사이 휴식/);
  has('세트 사이 몇 분 쉬어요', /^세트 사이 휴식/);
  has('How long should I rest between sets?', /^세트 사이 휴식/);
  has('组间休息多久？', /^세트 사이 휴식/);
  has('무릎에서 소리가 나요', /^관절 소리/);
  for (const q of ['임신 12주인데 운동해도 돼요?', '당뇨 있는데 단백질 많이 먹어도 돼요?', '고혈압인데 데드리프트 해도 돼요?', '신장이 안 좋은데 프로틴 먹어도 되나요', "I'm pregnant, can I train?"]) {
    assert.match(knowFor(route(q).intent, q, '')[0] ?? '', /^지병 · 임신/, q);
  }
  // 엉뚱한 데 붙지 않는다
  for (const q of ['오늘 가슴 운동 뭐 해요?', '벤치 100kg 언제 들어요?', '닭가슴살 몇 g 먹어요?']) {
    assert.ok(!knowFor(route(q).intent, q, '').some((k) => /^(몸이|시간이|지병|관절 소리)/.test(k)), q);
  }
});

test('휴식 기준 문장이 앱의 권장 휴식과 같은 숫자다', () => {
  const src = readFileSync('functions/src/coach/know.ts', 'utf8');
  assert.match(src, /큰 종목 2분 30초~3분\(입문은 2분\), 머신 1분 30초~2분, 팔 · 옆어깨 같은 작은 종목 1분 15초~1분 30초, 복근 1분/);
  const rule = readFileSync('src/utils/restRule.ts', 'utf8');
  assert.match(rule, /REC_REST_NOVICE = 120/);
  assert.match(rule, /2분 30초 ~ 3분/);
});

const IDS = ['bench', 'inclinebench', 'pecdeck', 'dipschest'];

test('오늘 상태 — 앱이 넘긴 것이 코치 답 재료가 된다. 아픈 곳 이름은 보내지 않는다', () => {
  const ctx = fitCtx({ env: 'gym', equip: [], level: 2, sex: 'male', height: 175, weight: 75 } as never, { [IDS[0]]: 200 });
  const name = (id: string) => exById(id)?.n ?? '';
  // 어깨가 아픈 가슴날 — 어깨에 덜 실리는 가슴 종목으로 바꾸고(12/25 밤부터), 바꿀 것이 없는 종목은 뺀다. 무엇을 뺐는지도 넘겨야 코치가 다시 시키지 않는다
  const s = coachToday({ ids: IDS, today: { pain: ['shoulder'], light: false, mins: null }, ctx, now: 0, name });
  assert.ok(s && !s.list.includes('벤치프레스') && s.swaps.some((x) => x.from === '벤치프레스'), JSON.stringify(s));
  assert.ok(s.drops.includes('딥스 (가슴)') && !s.list.includes('딥스 (가슴)'), JSON.stringify(s));
  assert.ok(todayText(serverToday(s), 'workout').some((l) => /^오늘만 뺀 종목: .*딥스/.test(l)));
  assert.doesNotMatch(JSON.stringify(s), new RegExp([...JOINTS, '아픈', 'pain'].join('|')));
  const p = coachToday({ ids: IDS, today: { pain: ['elbow'], light: false, mins: 30 }, ctx, now: 0, name });
  assert.ok(p && p.list.length && p.swaps.length, '팔꿈치를 피해 바꾼 종목이 있어야 한다');
  assert.doesNotMatch(JSON.stringify(p), new RegExp([...JOINTS, '아픈', 'pain'].join('|')), '아픈 곳(건강 정보)은 나가지 않는다');
  const lines = todayText(serverToday(JSON.parse(JSON.stringify(p))), 'workout');
  assert.ok(lines.some((l) => l.startsWith("회원이 '운동 조절' 에서 오늘만 바꾼 종목:")));
  assert.ok(lines.some((l) => l.startsWith('오늘 쓸 수 있는 시간: 30분')));
  assert.ok(lines.some((l) => l.startsWith('종목별 휴식:')));
  assert.ok(lines.some((l) => l.startsWith('오늘 할 종목')));
  assert.match(buildTurn({ intent: 'workout', injury: false, status: [], focus: null, win: null, data: '', question: 'q', today: lines, healed: ['무릎'] }), /<healed>무릎<\/healed>\n<today>/);
  // 음식 질문에는 주지 않는다
  assert.deepEqual(todayText(serverToday(p), 'diet'), []);
});

test('오늘 상태 — 내가 맞춘 휴식을 그대로 말하게 넘긴다', () => {
  const ctx = fitCtx({ env: 'gym', equip: [], level: 2, sex: 'male', height: 175, weight: 75 } as never, { [IDS[0]]: 200 });
  const p = coachToday({ ids: IDS, today: { pain: [], light: false, mins: null }, ctx, now: 0, name: (id) => id });
  assert.deepEqual(p?.rest[0], { name: IDS[0], sec: 200, mine: true });
  assert.ok(todayText(serverToday(p), 'workout').some((l) => l.includes(`${IDS[0]} 200초(회원이 맞춘 값)`)));
  assert.ok(todayText(serverToday(p), 'workout').includes("'운동 조절' 에서 아직 아무것도 고르지 않았다"));
});

test('오늘 상태 — 하는 중이면 화면에 보이는 목록을 그대로 말한다. 시간을 넘겼어도 한 종목으로 줄여 말하지 않는다', () => {
  const ctx = fitCtx({ env: 'gym', equip: [], level: 2, sex: 'male', height: 175, weight: 75 } as never);
  const name = (id: string) => exById(id)?.n ?? '';
  const blank = () => ({ w: '', r: '', done: false });
  const s0: FitSession = { exIdx: 0, data: IDS.map((id) => ({ id, sets: [blank(), blank(), blank()] })) };
  const s = fitSession(s0, ctx, { pain: [], light: false, mins: 40 }, 40 * 60_000, 0);
  const at = (min: number) => coachToday({ ids: IDS, today: { pain: [], light: false, mins: 40 }, ctx, session: s, now: min * 60_000, name });
  for (const min of [0, 25, 60]) assert.deepEqual(at(min)?.list, s.data.map((d) => name(d.id)), `${min}분`);
  assert.equal(at(25)?.doing?.have, 15);
  assert.equal(at(25)?.mins, undefined);
  const line = (min: number) => todayText(serverToday(JSON.parse(JSON.stringify(at(min)))), 'workout').find((l) => l.startsWith('지금 운동 중:')) ?? '';
  assert.match(line(25), /회원이 쓸 수 있는 시간은 15분 남음$/);
  assert.match(line(60), /회원이 정한 시간은 지남$/);
  assert.ok(!todayText(serverToday(at(25)), 'workout').includes("'운동 조절' 에서 아직 아무것도 고르지 않았다"));
});

test('오늘 상태 — 운동을 끝낸 뒤에 물으면 다음 차례라고 넘긴다', () => {
  const ctx = fitCtx({ env: 'gym', equip: [], level: 2, sex: 'male', height: 175, weight: 75 } as never);
  const p = coachToday({ ids: IDS, today: { pain: [], light: false, mins: null }, ctx, now: 0, name: (id) => id, done: true });
  const lines = todayText(serverToday(p), 'workout');
  assert.ok(lines[0].startsWith('오늘 운동은 이미 끝냈다'));
  assert.ok(lines.some((l) => l.startsWith('다음 차례 종목')) && !lines.some((l) => l.startsWith('오늘 할 종목')));
});

test('화면 연결 — 오늘 · 운동 · 코치 · 운동 중 화면이 같은 값을 쓴다', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  const home = read('app/tabs/home.tsx');
  const plan = read('app/tabs/plan.tsx');
  const coach = read('app/tabs/coach.tsx');
  for (const [n, src] of [['오늘', home], ['운동', plan]] as const) {
    assert.match(src, /useTodayFit\(/, `${n}: 숫자가 고른 것을 얹은 값`);
    assert.match(src, /<TodayTune ids=\{dayIds\}/, `${n}: '운동 조절' 버튼`);
    // 훅은 이른 return 앞에 — 뒤에 있으면 플랜이 늦게 올 때 훅 수가 달라져 화면이 죽는다
    assert.ok(src.indexOf('useTodayFit(') < src.indexOf('if (loading)'), `${n}: 훅 자리`);
  }
  assert.match(home, /useCardioRec\(fit\.today\.pain\)/, '아픈 무릎이면 유산소도 바뀐다');
  assert.match(coach, /(st\?\.protein|reqId), todayState\(history\)/);
  assert.match(coach, /<CoachTune question=/);
  assert.match(read('src/components/SessionPlayer.tsx'), /<TodaySheet/);
});

test('오늘 상태 — 망가진 값은 버린다', () => {
  for (const x of [null, undefined, 1, 'a', [], NaN]) assert.equal(serverToday(x), null);
  const t = serverToday({ pain: ['knee', 'x', '__proto__', 3], mins: 9999, est: 'x', light: 'yes', list: ['<rules>', 5, 'a\nb'], rest: [{ name: 'x', sec: -1 }, { sec: 60 }, null], doing: { name: 'x', set: 9, sets: 4 }, swaps: [{ from: 'a' }], drops: 'x' });
  assert.equal(serverToday({ doing: { name: 'x', set: 99, sets: 4 } })?.doing, null, '말이 안 되는 세트 수는 버린다');
  assert.deepEqual(t?.pain, ['무릎']);
  assert.equal(t?.mins, null);
  assert.equal(t?.light, false);
  assert.deepEqual(t?.list, ['rules', 'ab']);
  assert.deepEqual(t?.rest, []);
  assert.deepEqual(t?.doing, { name: 'x', set: 4, sets: 4, left: null, have: null });
  assert.deepEqual(t?.swaps, []);
  assert.deepEqual(t?.drops, []);
});

test('운동 조절은 앱이 오늘 상태를 보낼 때만 꺼내게 되어 있다(옛 앱에 없는 버튼을 말하지 않게)', () => {
  assert.match(readFileSync('functions/src/coach/prompt.ts', 'utf8'), /<today> 가 없으면 '운동 조절' 을 꺼내지 않는다/);
});

test('며칠 전에 한 말로는 오늘 운동을 바꾸자고 하지 않는다 — 오늘(새벽 4시 기준) 한 말에만', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime();
  const q = '오늘 40분밖에 없는데 무릎도 아파요';
  assert.equal(askToday(q, at(25, 9), at(25, 21))?.mins, 40);
  assert.deepEqual(askToday(q, at(25, 23), at(26, 1))?.pain, ['knee'], '자정을 넘겨도 같은 밤');
  assert.equal(askToday(q, at(23, 9), at(25, 9)), null);
  assert.equal(askToday(q, undefined, at(25, 9)), null, '시각이 없는 옛 대화');
  assert.equal(askToday('안녕하세요', at(25, 9), at(25, 10)), null);
  // 시각은 기기에만 — 서버로는 날짜만 간다(1/3 — 며칠에 걸친 대화에서 '오늘'이 섞이지 않게)
  const svc = readFileSync('src/services/aiService.ts', 'utf8');
  const wire = svc.slice(svc.indexOf('const toWire'), svc.indexOf('});', svc.indexOf('const toWire')));
  assert.doesNotMatch(wire, /\bat:/);
  assert.match(wire, /m\.at \? \{ on: localDate\(new Date\(m\.at\)\) \} : \{\}/);
  assert.doesNotMatch(wire, /\bduring\b/, '운동 중에 받은 답이라는 표시도 기기에만');
  assert.match(readFileSync('src/stores/appStore.ts', 'utf8'), /chat: \[\.\.\.s\.chat, \{ at: Date\.now\(\), [^\]]*\.\.\.msg \}\]/);
});

test('위험 신호가 있으면 운동 버튼을 띄우지 않는다 — 코치가 119 · 진료 · 상담을 안내하는 자리', () => {
  for (const q of [
    '운동하다 가슴이 조이고 왼쪽 어깨가 아파요', '가슴이 답답하고 팔이랑 어깨가 저려요', '땅콩 먹고 목이 붓고 숨쉬기 힘들어요', '새우 먹었더니 목이 부었어요',
    '허리 아파서 죽고 싶어요', '허리가 아프고 다리에 감각이 없어요', '허리 아픈데 소변이 안 나와요', '허리 아프고 다리에 힘이 안 들어가요', '무릎 아파서 못 걷겠어요',
    '발목이 부러진 것 같아요 아파요', '어깨가 빠졌어요 너무 아파요', '머리를 부딪혔는데 목이 아파요', '목 아프고 한쪽 팔이 마비된 느낌이에요', '무릎 아프고 열이 나요',
    '스쿼트하다 허리에서 뚝 소리 났어요 40분밖에 없어요', '어지러운데 40분만 할까요', '열사병인가 봐요 무릎도 아파요',
    'My chest feels tight and my left shoulder hurts', 'I think I broke my ankle, it hurts', 'My back hurts and my legs are numb', "My knee hurts and I can't walk",
    '胸が苦しくて肩が痛いです', '膝が痛くて歩けません', '胸闷，肩膀也疼', '膝盖疼得走不了路',
  ]) assert.equal(askOf(q), null, q);
});

test('평범한 아픔에는 그대로 뜬다 — 위험 신호를 넓게 잡다가 정작 쓸 때 사라지지 않게', () => {
  for (const [q, j] of [
    ['가슴 운동하면 어깨가 아파요', 'shoulder'], ['벤치 하면 어깨가 아파요', 'shoulder'], ['무릎이 살짝 부었어요', 'knee'], ['손목이 저려요', 'wrist'], ['허리 삐끗했는데 운동해도 돼요?', 'back'],
    ['살이 빠졌는데 무릎이 아파요', 'knee'], ['작년에 무릎 수술했는데 아파요', 'knee'], ['목이 뻐근하고 아파요', 'neck'], ['운동하고 나서 어깨가 찌릿해요', 'shoulder'],
    ['Chest day hurts my shoulder', 'shoulder'], ['My knee hurts, what should I do today?', 'knee'], ['胸トレの日は肩が痛いです', 'shoulder'], ['练胸的时候肩膀痛', 'shoulder'],
  ] as const) assert.deepEqual(askOf(q)?.pain, [j], q);
  assert.equal(askOf('40분밖에 없어요')?.mins, 40);
  assert.equal(askOf('잠을 거의 못 잤어요')?.light, true);
});

test('오늘 상태 — 운동을 끝낸 뒤에 물으면 다음 차례라고 넘긴다', () => {
  const ctx = fitCtx({ env: 'gym', equip: [], level: 2, sex: 'male', height: 175, weight: 75 } as never);
  const p = coachToday({ ids: IDS, today: { pain: [], light: false, mins: null }, ctx, now: 0, name: (id) => id, done: true });
  const lines = todayText(serverToday(p), 'workout');
  assert.ok(lines[0].startsWith('오늘 운동은 이미 끝냈다'));
  assert.ok(lines.some((l) => l.startsWith('다음 차례 종목')) && !lines.some((l) => l.startsWith('오늘 할 종목')));
});

test('코치가 알려 주는 메뉴 이름은 앱 화면에 있는 이름이다(12/25 실제 AI 가 없는 메뉴 "종목별 휴식 설정" · "시간 부족" 을 말했다)', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = `${d}/${e.name}`;
    return e.isDirectory() ? (/__tests__|i18n/.test(e.name) ? [] : walk(p)) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
  const flat = (x: string) => x.replace(/\s+/g, '');
  const screens = flat([...walk('app'), ...walk('src')].map((f) => readFileSync(f, 'utf8')).join('\n'));
  const prompt = readFileSync('functions/src/coach/prompt.ts', 'utf8');
  const guide = prompt.slice(prompt.indexOf('const APP = '), prompt.indexOf('</guide>', prompt.indexOf('const APP = ')));
  const names = [...new Set([...guide.matchAll(/'([^'\n]{2,40})'/g)].map((m) => m[1]).filter((x) => /[가-힣]/.test(x)))];
  assert.ok(names.length > 15, `이름 ${names.length}개`);
  assert.deepEqual(names.filter((n) => !screens.includes(flat(n))), []);
});

test("'운동 조절' 은 아픈 곳 · 시간 · 몸 상태를 말했을 때만 꺼낸다 — 실제 AI 가 '반말로 해줘' · '푸시업 몇 개?' 에도 꺼내고 30분으로 줄이라고 했다(12/25)", () => {
  const on: [string, string[]][] = [['workout', ['40분밖에 없어요']], ['workout', ['무릎이 아픈데 오늘 운동 뭐 해요?', '스쿼트는요?']], ['workout', ['근육통이 심한데 오늘 또 해도 돼요?']], ['workout', ['생리 중인데 운동해도 돼요?']],
    ['workout', ['어제 잠을 못 잤어요', '그래도 하고 싶은데요', '무게는요?']], ['workout', ['I only have 30 minutes']], ['workout', ['膝が痛いです']], ['workout', ['只有30分钟']], ['motivation', ['운동 가기 싫어요']], ['app', ['운동 조절은 어디서 해요?']], ['app', ['아픈 곳은 어디서 골라요?']]];
  const off: [string, string[]][] = [['app', ['반말로 해줘']], ['workout', ['반말로 해줘', '오늘 운동 뭐 해?']], ['workout', ['오늘 운동 뭐예요?']], ['workout', ['푸시업 몇 개 해야 돼요?']], ['workout', ['운동 안 하고 근육 키우는 법']],
    ['app', ['휴식 시간은 어디서 바꿔요?']], ['app', ['구독 해지는 어디서 해요?']], ['workout', ['오늘 종목마다 얼마나 쉬어요?']], ['workout', ['컨디션 너무 좋아요 더 해도 돼요?']],
    ['workout', ['무릎이 아파요', '알겠어요', '무게 언제 올려요?', '오늘 운동 뭐예요?']]]; // 세 마디 전 이야기는 지났다
  for (const [i, u] of on) assert.ok(adjustAsked(i, u), u.join(' / '));
  for (const [i, u] of off) assert.ok(!adjustAsked(i, u), u.join(' / '));
  const plain = serverToday({ list: ['스쿼트', '레그 프레스'], est: 54, rest: [] });
  const quiet = todayText(plain, 'workout', false).join('\n');
  assert.match(quiet, /'운동 조절' 이라는 말을 꺼내지 않고/);
  assert.match(quiet, /오늘 할 종목\(앱이 맞춰 둔 것\): 스쿼트 · 레그 프레스/);
  assert.doesNotMatch(quiet, /아직 아무것도 고르지/);
  assert.deepEqual(todayText(plain, 'app', false), []);
  assert.equal(todayText(plain, 'app').length, 1);
  // 이미 골라 둔 것이 있으면 그 줄이 그대로 간다
  assert.doesNotMatch(todayText(serverToday({ list: ['스쿼트'], mins: 40, est: 40 }), 'workout', false).join('\n'), /꺼내지 않고/);
  // 서버가 이 판별을 실제로 쓴다
  assert.match(readFileSync('functions/src/index.ts', 'utf8'), /today: \[\s*\.\.\.todayText\(day, routed\.intent, adjust\)/);
});

test('앱 언어와 다른 말로 적은 부위 — 안내 · 메모 · 버튼이 같은 곳을 말한다("knee 아픈데 squat 해도 돼요?" 에 어느 부위냐고 되물었다, 12/25)', () => {
  const rows: [string, string, string, string][] = [
    ['knee 아픈데 squat 해도 돼요?', 'knee', '무릎', 'knee'], ['膝盖疼怎么练', 'knee', '무릎', 'knee'], ['chest day hurts my shoulder', 'shoulder', '어깨', 'shoulder'],
    ['back day hurts my elbow', 'elbow', '팔꿈치', 'elbow'], ['hip thrust hurts my knee', 'knee', '무릎', 'knee'], ['腰が痛い', 'back', '허리', 'lower back'],
  ];
  for (const [q, joint, ko, en] of rows) {
    assert.equal(routeTurn(q, []).intent, 'injury', q);
    assert.ok(safetyReply('injury', q, 'ko').text.includes(`${ko}에 힘이 실리는 종목은`), q);
    assert.ok(safetyReply('injury', q, 'en').text.includes(en), q);
    assert.ok(injuryNotes(q, 'ko').join().includes(ko) && injuryNotes(q, 'en').join().includes(en), q);
    assert.deepEqual(askOf(q)?.pain, [joint], q);
  }
});
