/**
 * 12/26 대표: "영상은 없더라도 구현은 다 해놓아야지" — 사람들이 흔히 하는 종목이 검색했을 때 없다고 나오지 않게.
 * 새 종목을 넣을 때 한 칸이라도 빠지면 여기서 걸린다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_EX, EQUIP_LABEL, EX, PART_ALL, PART_LABEL, PART_ORDER, STILLS, exById, inPart, isNoLoad, isOneSide, ofPart } from '../../data/exercises';
import { rirFor, romNote } from '../../data/coaching';
import { EX_AKA, EX_LIKE } from '../../data/exerciseAlias';
import { FORM, formByExId } from '../../data/formCheck';
import { JOINTS, loadOn, patternOf } from '../../data/joints';
import { cardioById } from '../../data/cardio';
import type { UserProfile, WorkoutLog } from '../../types';
import { buildLocalPlan, normalizePlan, planFromAI } from '../planner';
import { cardioFor, cardioOnly, exFind, exSame, exSearch } from '../exSearch';
import { fitCtx, fitToday, substitute } from '../todayFit';
import { stepFor, suggestStep } from '../progression';
import { computeSignals, statusFor } from '../../../functions/src/coach/signals';
import { bestSet, coachKey, fmtBest, fmtSetDetail, fmtSets, isTimed, personalBest, prIdsIn, setScore, shownParts } from '../stats';
import { wheelSpec } from '../setPad';

const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
const MORE = ALL_EX.filter((e) => !EX.includes(e) && !STILLS.includes(e));
const person = (p: Partial<UserProfile> = {}): UserProfile => ({
  sex: 'male', age: '28', height: '175', weight: '72', goal: 'muscle', days: 4, level: 2, food: 'self', allergy: '', env: 'gym', ...p,
} as UserProfile);
const same = (s: string) => s;
const names = (q: string) => exFind(q, ALL_EX, same).map((e) => e.n);

test('종목 526개 — 이름과 id 가 겹치지 않는다', () => {
  assert.equal(EX.length, 181);
  assert.equal(STILLS.length, 18);
  assert.equal(MORE.length, 327);
  assert.equal(new Set(ALL_EX.map((e) => e.id)).size, ALL_EX.length);
  assert.equal(new Set(ALL_EX.map((e) => e.n)).size, ALL_EX.length);
  for (const e of ALL_EX) assert.equal(exById(e.id), e);
});

test('새 종목은 칸이 하나도 비지 않는다 — 처방 · 자세 글 · 관절 · 별명 · 네 언어', () => {
  const dict = (['en', 'ja', 'zh'] as const).map((l) => [l, {
    ...JSON.parse(read('src', 'i18n', l, 'ui.json')), ...JSON.parse(read('src', 'i18n', l, 'data.json')), ...JSON.parse(read('src', 'i18n', l, 'form.json')),
  } as Record<string, string>] as const);
  for (const e of MORE) {
    assert.ok(PART_ALL.includes(e.part) && e.g && e.eq.length && e.pl.includes('gym'), e.id);
    assert.ok(e.s >= 2 && e.s <= 5 && e.rest >= 30 && e.rest <= 240 && [1, 2, 3].includes(e.lv), e.id);
    assert.match(e.r, /^\d+-\d+(초)?$/, e.id);
    for (const q of e.eq) assert.ok(EQUIP_LABEL[q], `${e.id} ${q}`);
    const f = formByExId(e.id);
    assert.ok(f && f.w.length === 2 && f.c.length === 3, `${e.id} 자세 글`);
    assert.ok(patternOf(e.id), `${e.id} 움직임 묶음`);
    assert.ok(EX_AKA[e.id]?.trim(), `${e.id} 별명`);
    for (const [l, d] of dict) for (const k of [e.n, e.g, ...f.w, ...f.c]) assert.ok(d[k], `${l} ${e.id} ${k}`);
  }
  // 별명은 199개 옛 종목에도 전부 있다
  for (const e of ALL_EX) assert.ok(EX_AKA[e.id]?.trim(), e.id);
});

test('앱이 스스로 고르는 자리에는 새 종목이 안 나온다 — 회원이 넣은 것은 어디서도 안 빠진다', () => {
  const more = new Set([...MORE, ...STILLS].map((e) => e.id));
  for (const env of ['gym', 'home'] as const) for (const days of [2, 3, 4, 5, 6]) for (const goal of ['muscle', 'diet'] as const) {
    for (const d of buildLocalPlan(person({ env, days, goal }), 7).days) for (const id of d.ids) assert.ok(!more.has(id), `${env} ${days} ${id}`);
  }
  assert.deepEqual(planFromAI({ days: [{ ids: ['sumodeadlift', 'deadlift', 'burpee', 'plank'] }] }, person())?.days[0].ids, ['deadlift', 'plank']);
  for (const e of ALL_EX) for (const j of JOINTS) {
    const to = substitute(e.id, fitCtx(person()), [j], []);
    assert.ok(!to || !more.has(to), `${e.id} → ${to}`);
  }
  // 저장 · 불러오기 — 새 종목은 날짜와 상관없이 남는다(예전 앱이 넣어 둘 수 없던 id 라 되살아날 것도 없다)
  const ids = MORE.slice(0, 12).map((e) => e.id);
  for (const updatedAt of [undefined, '2026-12-01T00:00:00.000Z', '2026-12-27T00:00:00.000Z']) {
    assert.deepEqual(normalizePlan({ days: [{ id: 'day1', name: '내 날', focus: '', ids }], updatedAt } as never)?.days[0].ids, ids);
  }
  // 아픈 곳이 없으면 오늘 운동도 그대로
  const kept = fitToday(ids.map((id) => ({ id, sets: 3 })), fitCtx(person()), { pain: [] }).items.map((x) => x.id);
  assert.deepEqual(kept, ids);
});

test('아픈 곳 — 누구나 아는 것 몇 가지', () => {
  const hard: [string, (typeof JOINTS)[number]][] = [
    ['sumodeadlift', 'back'], ['trapbardeadlift', 'back'], ['powerclean', 'back'], ['kbswing', 'back'], ['sissysquat', 'knee'], ['pistolsquat', 'knee'],
    ['boxjump', 'knee'], ['jumprope', 'ankle'], ['handstandpushup', 'shoulder'], ['snatch', 'shoulder'], ['wristcurl', 'wrist'], ['neckcurl', 'neck'], ['deadhang', 'shoulder'],
  ];
  for (const [id, j] of hard) assert.ok(loadOn(id, j) >= 2, `${id} ${j} ${loadOn(id, j)}`);
  for (const [id, j] of [['latraisemc', 'knee'], ['hipthrustmc', 'shoulder'], ['wristcurl', 'knee'], ['clamshell', 'shoulder']] as const) assert.ok(loadOn(id, j) < 2, `${id} ${j}`);
});

test('흔히 하는 종목을 치면 그 종목이 맨 앞에 나온다', () => {
  const first: [string, string][] = [
    // 관제가 적어 준 빠진 종목
    ['스모 데드리프트', 'sumodeadlift'], ['스모데드', 'sumodeadlift'], ['트랩바 데드리프트', 'trapbardeadlift'], ['트랩바', 'trapbardeadlift'], ['덤벨 풀오버', 'dbpullover'],
    ['리버스 펙덱', 'reversepecdeck'], ['리버스펙덱플라이', 'reversepecdeck'], ['사이드 레터럴 머신', 'latraisemc'], ['사레레 머신', 'latraisemc'], ['노르딕 햄스트링 컬', 'nordiccurl'], ['노르딕컬', 'nordiccurl'],
    ['시시 스쿼트', 'sissysquat'], ['힙쓰러스트 머신', 'hipthrustmc'], ['힙쓰 머신', 'hipthrustmc'], ['케이블 풀스루', 'pullthrough'], ['리스트컬', 'wristcurl'], ['손목 컬', 'wristcurl'],
    ['파머스 워크', 'farmerwalk'], ['파머스캐리', 'farmerwalk'], ['데드행', 'deadhang'], ['철봉 매달리기', 'deadhang'], ['케틀벨 스윙', 'kbswing'], ['파워클린', 'powerclean'], ['쓰러스터', 'thruster'],
    ['스러스터', 'thruster'], ['버피', 'burpee'], ['버피테스트', 'burpee'], ['버드독', 'birddog'], ['토즈투바', 'toestobar'], ['토투바', 'toestobar'], ['ttb', 'toestobar'],
    // 그 밖에 흔한 이름
    ['윗몸일으키기', 'situp'], ['줄넘기', 'jumprope'], ['머슬업', 'muscleup'], ['시티드로우', 'cablerow'], ['벤치', 'bench'], ['데드', 'deadlift'], ['루데', 'rdl'], ['ohp', 'ohp'], ['불가리안', 'bulgarian'],
    ['랫풀', 'latpull'], ['턱걸이', 'pullup'], ['레그익스', 'legext'], ['펙덱', 'pecdeck'], ['슈러그', 'shrug'],
    ['bench press', 'bench'], ['sumo deadlift', 'sumodeadlift'], ['farmers walk', 'farmerwalk'], ['toes to bar', 'toestobar'], ['burpees', 'burpee'], ['reverse pec deck', 'reversepecdeck'], ['wrist curls', 'wristcurl'],
  ];
  const wrong = first.filter(([q, id]) => exFind(q, ALL_EX, same)[0]?.id !== id).map(([q, id]) => `${q} → ${exFind(q, ALL_EX, same).slice(0, 3).map((e) => e.id).join()} (바란 것 ${id})`);
  assert.deepEqual(wrong, []);
});

test('부위 · 기구 · 자리 이름으로도 찾고, 없는 말에는 아무것도 지어내지 않는다', () => {
  for (const [q, part] of [['전완', 'forearms'], ['전신', 'full'], ['이두', 'biceps'], ['삼두', 'triceps'], ['복근', 'abs']] as const) {
    assert.ok(names(q).length >= 4, q);
    assert.equal(exFind(q, ALL_EX, same)[0].part, part, q);
  }
  assert.ok(names('케틀벨').length >= 3 && names('스미스').length >= 5 && names('밴드').length >= 4);
  assert.ok(exFind('엉덩이', ALL_EX, same).slice(0, 8).every((e) => e.g.includes('둔근')));
  for (const q of ['농구', '클라이밍', '없는종목이름']) assert.equal(exSearch(q, [ALL_EX], same).list.length, 0, q);
});

test('고른 칸에 없으면 넓혀 찾고, 어디까지 넓혔는지 알려 준다', () => {
  const chest = ALL_EX.filter((e) => inPart(e, 'chest'));
  const home = ALL_EX.filter((e) => e.pl.includes('home'));
  assert.deepEqual([exSearch('벤치', [chest, ALL_EX], same).at, exSearch('스쿼트', [chest, ALL_EX], same).at], [0, 1]);
  const mc = exSearch('레그프레스', [home.filter((e) => inPart(e, 'legs')), home, ALL_EX], same);
  assert.ok(mc.at === 2 && mc.list[0].id === 'legpress' && !mc.near, JSON.stringify([mc.at, mc.list[0]?.id]));
  const near = exSearch('케틀벨 아놀드 프레스', [chest, ALL_EX], same);
  assert.ok(near.near && near.list[0].n.includes('아놀드'), near.list[0]?.n);
  assert.equal(exSearch('', [chest, ALL_EX], same).list.length, chest.length);
  // 유산소는 종목이 아니라 유산소 루틴으로 보낸다 — 길이 끊기지 않게
  for (const q of ['러닝머신', '트레드밀', '천국의 계단', '스텝밀', '인클라인 걷기', '유산소', 'treadmill', 'stairmaster']) assert.ok(cardioById(cardioFor(q) ?? ''), q);
  for (const q of ['벤치', '계란', '인클라인 벤치', '파머스 워크', 'walking lunge', '매달리기', '철봉에 매달리기']) assert.equal(cardioFor(q), null, q);
  // 유산소를 찾는 말이면 그 길이 맨 위 — 종목을 찾는 말에는 끼어들지 않는다
  for (const q of ['달리기', '걷기', '걷기 운동', '유산소 운동', '계단', '계단 오르기', '러닝머신 30분', 'running', 'run', 'walk', 'stair climbing', '有酸素', 'ランニング', '跑步机']) assert.ok(cardioOnly(q) && cardioFor(q), q);
  for (const q of ['계단 카프레이즈', '제자리 달리기', '농부 걷기', '곰 걷기', '옆으로 걷기', '워킹 런지', '버피', 'incline', '']) assert.ok(!cardioOnly(q), q);
  assert.ok(!exFind('달리기', ALL_EX, same).some((e) => e.id === 'deadhang'), "'매달리기'에 든 달리기");
  assert.equal(exSearch('계단 카프레이즈', [ALL_EX], same).list[0]?.id, 'calfraise');
  // 이름을 그대로 쳤는가 — 교체 창이 '이미 이 목록에 있어요'라고 말하는 기준
  const walk = ALL_EX.find((e) => e.id === 'farmerwalk')!;
  for (const q of ['파머스 워크', '파머스워크', "farmer's walk"]) assert.ok(exSame(q, walk, same), q);
  for (const q of ['파머스', '워크', '']) assert.ok(!exSame(q, walk, same), q);
});

test('찾는 말에 붙은 군말 — 운동 · 근 · 영어 기구 이름이 붙어도 같은 답이 나온다(12/26 독립 검수)', () => {
  const ids = (q: string) => exSearch(q, [ALL_EX], same).list.map((e) => e.id);
  for (const [long, short] of [['가슴 운동', '가슴'], ['가슴운동', '가슴'], ['팔 운동', '팔'], ['엉덩이 운동', '엉덩이'], ['전신 운동', '전신'], ['chest workout', 'chest'], ['back exercises', 'back'],
    ['광배근', '광배'], ['이두근', '이두'], ['대퇴사두근', '대퇴사두'], ['전완근', '전완']] as const) {
    assert.ok(ids(short).length > 5, short);
    assert.deepEqual(ids(long), ids(short), long);
  }
  for (const [q, part] of [['대흉근', 'chest'], ['삼각근', 'shoulders'], ['이두박근', 'biceps'], ['삼두박근', 'triceps']] as const) assert.ok(ids(q).length > 10 && exSearch(q, [ALL_EX], same).list.every((e) => e.part === part), q);
  for (const q of ['대둔근', '비복근', '능형근']) assert.ok(ids(q).length > 2, q);
  for (const [q, id] of [['barbell deadlift', 'deadlift'], ['barbell squat', 'backsquat'], ['barbell row', 'bbrow'], ['barbell curl', 'bbcurl'], ['바벨 데드리프트', 'deadlift'], ['운동화', undefined]] as const) assert.equal(ids(q)[0], id, q);
});

test('부위 칸 — 전완 · 전신이 생겨도 지금 일곱 칸은 그대로, 해 본 뒤에만 기록 그래프에 붙는다', () => {
  assert.deepEqual(PART_ALL.slice(0, PART_ORDER.length), [...PART_ORDER]);
  for (const p of PART_ALL) assert.ok(PART_LABEL[p] && ALL_EX.filter((e) => e.part === p).length >= 7, p);
  const v = Object.fromEntries(PART_ALL.map((p) => [p, 0])) as Parameters<typeof shownParts>[0];
  assert.deepEqual(shownParts(v), [...PART_ORDER]);
  assert.deepEqual(shownParts({ ...v, full: 100 }), PART_ALL.filter((p) => PART_ORDER.includes(p) || p === 'full'));
  // 전완 칸에는 전완을 같이 쓰는 이두 종목도 보인다
  assert.ok(ALL_EX.filter((e) => inPart(e, 'forearms')).length > ALL_EX.filter((e) => e.part === 'forearms').length);
});

const log = (id: string, date: string, detail: { w: number; r: number }[]): WorkoutLog => ({
  id: `${id}${date}`, userId: 'u', date, dayIdx: 0, dayName: '날', durationSec: 600, totalSets: detail.length, totalVolume: 0, createdAt: `${date}T09:00:00.000Z`,
  exercises: [{ id, sets: detail.length, volume: 0, best: bestSet(detail, isTimed(id)), detail }],
} as unknown as WorkoutLog);

test('무게를 들고 버티는 종목 — 초를 횟수로 보고 1RM 을 지어내지 않는다', () => {
  assert.ok(isTimed('farmerwalk') && isTimed('plank') && isTimed('sledpush') && !isTimed('kbswing') && !isTimed('bench'));
  // 무거운 쪽이 먼저, 같은 무게면 더 오래
  assert.deepEqual(bestSet([{ w: 20, r: 60 }, { w: 30, r: 20 }, { w: 30, r: 25 }], true), { w: 30, r: 25 });
  assert.ok(setScore({ w: 32, r: 10 }, true) > setScore({ w: 30, r: 90 }, true));
  const a = log('farmerwalk', '2026-12-20', [{ w: 24, r: 40 }]), b = log('farmerwalk', '2026-12-26', [{ w: 24, r: 45 }]);
  assert.deepEqual(personalBest([a, b], 'farmerwalk'), { w: 24, r: 45 });
  assert.equal([...prIdsIn(b, [a])].join(), 'farmerwalk');
  assert.equal([...prIdsIn(log('farmerwalk', '2026-12-26', [{ w: 20, r: 90 }]), [a])].join(), '');
  assert.equal(fmtBest('farmerwalk', { w: 24, r: 45 }), '24kg × 45초');
  assert.equal(fmtSets('plank', [{ w: 0, r: 40 }, { w: 10, r: 30 }]), '40초  10×30초');
  assert.equal(fmtBest('bench', { w: 60, r: 8 }), '60kg × 8');
  assert.equal(fmtSetDetail({ w: 0, r: 12 }), '12회');
});

test('무게 걸음 — 케틀벨은 4kg, 전용 도구는 권하지 않는다. 바퀴에는 1kg 눈금이 있다', () => {
  assert.equal(stepFor(['kb']), 4);
  assert.equal(suggestStep(exById('sledpush')!.eq), 0);
  assert.equal(suggestStep(exById('bench')!.eq), stepFor(exById('bench')!.eq));
  assert.equal(wheelSpec('w', false, exById('wallball')!.eq).step, 1);
});

test('한쪽씩 하는 종목 — 표시가 있고, 두 다리를 번갈아 하는 것에는 없다', () => {
  for (const id of ['onearmcablerow', 'pistolsquat', 'suitcasecarry', 'bulgarian', 'clamshell']) assert.ok(isOneSide(id), id);
  for (const id of ['lunge', 'bench', 'burpee', 'farmerwalk', 'renegaderow', 'bandwalk']) assert.ok(!isOneSide(id), id);
});

test('그 종목에 맞는 말과 칸만 — 버티기 · 나르기 · 전신 · 목에는 늘리며 내리라고 하지 않고, 줄에는 무게 칸이 없다', () => {
  for (const id of ['burpee', 'farmerwalk', 'plank', 'neckcurl', 'jumplunge', 'deadhang']) assert.equal(romNote(exById(id)!), null, id);
  for (const id of ['sumodeadlift', 'bbcurl', 'dbpullover', 'latpull']) assert.ok(romNote(exById(id)!), id);
  // 강도 — 제목 줄(form 이면 '자세가 무너지기 전까지', 아니면 '세트마다 N회 여유')과 설명이 같은 말을 한다. 한계까지 밀라는 말은 시시 스쿼트에 없다
  for (const e of ALL_EX) { if (e.part === 'warm') continue; const r = rirFor(e, 3); assert.equal(!!r.form, /무너지기 직전까지를/.test(r.note), e.id); assert.equal(!!r.form, !/3회 정도 남기/.test(r.note), e.id); }
  for (const id of ['burpee', 'sissysquat', 'crunch', 'plank', 'farmerwalk']) assert.ok(rirFor(exById(id)!).form, id);
  for (const id of ['sumodeadlift', 'bbcurl', 'powerclean']) assert.ok(!rirFor(exById(id)!).form, id);
  for (const id of ['jumprope', 'battlerope', 'burpee', 'pullup']) assert.equal(isNoLoad(exById(id)!), true, id);
  for (const id of ['goblet', 'wristroller', 'sledpush', 'bandedrow', 'farmerwalk']) assert.equal(isNoLoad(exById(id)!), false, id);
});

test('부위를 누르면 그 부위 종목이 먼저 — 같이 쓰는 종목은 뒤에', () => {
  const fore = ofPart(ALL_EX, 'forearms');
  const own = fore.filter((e) => e.part === 'forearms').length;
  assert.ok(own >= 7 && fore.length > own && fore.slice(0, own).every((e) => e.part === 'forearms'), fore.map((e) => e.n).join());
  for (const p of PART_ORDER) assert.deepEqual(ofPart(ALL_EX, p), ALL_EX.filter((e) => e.part === p), p);
  // 바꿀 종목을 먼저 보여 주는 묶음 — 카프레이즈 자리에 정강이 앞 운동이, 후면삼각 자리에 회전근개 운동이 먼저 뜨지 않게
  assert.notEqual(patternOf('tibialisraise'), patternOf('calfraise'));
  assert.notEqual(patternOf('externalrotation'), patternOf('facepull'));
});

test('코치 서버 — 초로 재는 종목을 횟수나 1RM 으로 말하지 않는다', () => {
  assert.deepEqual(['farmerwalk', 'deadhang', 'plank', 'sumodeadlift', 'bench'].map(coachKey), ['farmerwalk_sec', 'deadhang_sec', 'plank', 'sumodeadlift', 'bench']);
  const now = Date.parse('2026-12-26T10:00:00+09:00');
  const at = (d: number, farmer: [number, number], sumo: number) => {
    const day = new Date(now - d * 864e5 + 324e5).toISOString().slice(0, 10);
    const ex = (id: string, w: number, r: number) => ({ id, sets: [{ w, r }], best: { w, r } });
    return { date: day, createdAt: `${day}T01:00:00.000Z`, exercises: [ex('farmerwalk', ...farmer), ex('sumodeadlift', sumo, 5)] };
  };
  const run = (exNames: Record<string, string>, q = '파머스 워크 기록 어때?') => {
    const r = computeSignals({ now, targetDays: 3, fallbackPhase: 'cut', weights: [], project: null, lastCheckinAt: null, exNames, logs: [at(1, [28, 40], 105), at(5, [24, 40], 100), at(26, [20, 40], 90)] } as never);
    return [...r.signals.map((s) => s.text), ...statusFor('workout', r, null, q), ...statusFor('progress', r, null, '')].join('\n');
  };
  const says = run({ [coachKey('farmerwalk')]: '파머스 워크', sumodeadlift: '스모 데드리프트' });
  assert.match(says, /파머스 워크: .*28kg 40초/);
  assert.doesNotMatch(says, /28kg × 40회|파머스 워크 3~6주/);
  assert.match(says, /스모 데드리프트 105kg × 5회/);
  assert.match(run({ [coachKey('farmerwalk')]: 'Farmer walk' }, 'How is my farmer walk weight?'), /Farmer walk: /);
});

test('도구 · 자세 변형 41개(12/30) — 이름을 치면 옛 종목이 아니라 제 종목이 먼저 나오고, 옛 종목은 제 이름으로 그대로 나온다', () => {
  const first: [string, string][] = [
    ['덤벨 런지', 'dblunge'], ['dumbbell lunge', 'dblunge'], ['덤벨 스텝업', 'dbstepup'], ['덤벨 리버스런지', 'dbreverselunge'], ['바벨 백런지', 'barbellreverselunge'], ['바벨 스텝업', 'barbellstepup'],
    ['덤벨 카프레이즈', 'dbcalfraise'], ['스미스 카프레이즈', 'smithcalf'], ['싱글레그 카프레이즈', 'singlelegcalf'], ['V바 푸시다운', 'vbarpushdown'], ['이지바 푸시다운', 'ezpushdown'],
    ['시티드 덤벨컬', 'seateddbcurl'], ['시티드 사레레', 'seatedlatraise'], ['덤벨 루마니안 데드리프트', 'dbrdl'], ['케이블 루마니안 데드리프트', 'cablerdl'], ['중량 플랭크', 'weightedplank'],
    ['중량 딥스', 'weighteddip'], ['링 딥스', 'ringdips'], ['중량 친업', 'weightedchinup'], ['중량 풀업', 'weightedpullup'], ['중량 턱걸이', 'weightedpullup'], ['케이블 슈러그', 'cableshrug'], ['핀 프레스', 'pinpress'],
    ['덤벨 업라이트로우', 'dbuprightrow'], ['케이블 업라이트로우', 'cableuprightrow'], ['이지바 업라이트로우', 'ezuprow'], ['스미스 업라이트로우', 'smithuprow'], ['밴드 팔로프 프레스', 'bandpallof'],
    ['밴드 페이스풀', 'bandfacepull'], ['인클라인 해머컬', 'inclinehammer'], ['덤벨 불가리안', 'dbbulgarian'], ['케틀벨 스내치', 'kbsnatch'], ['짐볼 스쿼트', 'gymballsquat'], ['오버헤드 런지', 'overheadlunge'],
    ['몬스터 워크', 'monsterwalk'], ['로프 암풀다운', 'ropestraightarm'], ['원암 숄더프레스', 'onearmdbpress'], ['케이블 숄더프레스', 'cableshoulderpress'], ['케이블 리버스컬', 'cablereversecurl'],
    ['이지바 케이블컬', 'ezcablecurl'], ['비하인드백 케이블 레터럴레이즈', 'behindbackcablelat'], ['밴드 킥백', 'bandkickback'], ['케이블 Y레이즈', 'cableyraise'],
    // 옛 이름은 옛 종목 그대로
    ['런지', 'lunge'], ['스텝업', 'stepup'], ['카프레이즈', 'calfraise'], ['푸시다운', 'pushdown'], ['덤벨컬', 'dbcurl'], ['사레레', 'latraise'], ['루마니안', 'rdl'], ['플랭크', 'plank'], ['딥스', 'dipschest'],
    ['친업', 'chinup'], ['풀업', 'pullup'], ['업라이트로우', 'uprow'], ['팔로프', 'pallofpress'], ['페이스풀', 'facepull'], ['해머컬', 'hammercurl'], ['불가리안', 'bulgarian'], ['암풀다운', 'straightarmpull'], ['리버스런지', 'reverselunge'],
  ];
  const wrong = first.filter(([q, id]) => exFind(q, ALL_EX, same)[0]?.id !== id).map(([q, id]) => `${q} → ${exFind(q, ALL_EX, same).slice(0, 3).map((e) => e.id).join()} (바란 것 ${id})`);
  assert.deepEqual(wrong, []);
  for (const e of MORE.slice(110, 151)) assert.ok(first.some(([, id]) => id === e.id), e.id);
  // 같은 별명이 두 종목에 적히지 않는다(새 종목 기준)
  const fold = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
  const owner = new Map<string, string>();
  for (const [id, v] of Object.entries(EX_AKA)) for (const a of v.split(', ')) owner.set(fold(a), id);
  for (const e of MORE.slice(110)) for (const a of [e.n, ...EX_AKA[e.id].split(', ')]) assert.ok((owner.get(fold(a)) ?? e.id) === e.id, `${e.id} ${a} ${owner.get(fold(a))}`);
});

test('옮긴 별명 51개(옛 종목 23개, 12/30): 치면 새 종목이 맨 위, 전에 나오던 종목도 아래에 나온다', () => {
  const moved: Record<string, string> = {
    bench: '핀 프레스',
    dipschest: '중량 딥스, 링 딥스, weighted dips, ring dips',
    pullup: '중량 풀업, 중량 턱걸이, weighted pull up',
    chinup: '중량 친업, weighted chin up',
    rdl: '덤벨 루마니안 데드리프트, 덤벨 rdl, dumbbell romanian deadlift, db rdl',
    facepull: '밴드 페이스풀, band face pull',
    straightarmpull: '로프 풀다운',
    shrug: '케이블 슈러그, cable shrug',
    lunge: '덤벨 런지, dumbbell lunge',
    reverselunge: '덤벨 리버스런지',
    stepup: '덤벨 스텝업',
    calfraise: '덤벨 카프레이즈, 싱글레그 카프레이즈, single leg calf raise, dumbbell calf raise',
    dbshoulderpress: '원암 숄더프레스, one arm shoulder press',
    latraise: '시티드 사레레, seated lateral raise',
    uprow: '케이블 업라이트로우, 덤벨 업라이트로우, 이지바 업라이트로우, cable upright row',
    dbcurl: '시티드 덤벨컬, seated dumbbell curl',
    hammercurl: '인클라인 해머컬, incline hammer curl',
    pushdown: 'V바 푸시다운, v bar pushdown',
    plank: '중량 플랭크, weighted plank',
    pallofpress: '밴드 팔로프 프레스',
    bandwalk: '몬스터 워크, monster walk',
    calfraisemc: '스미스 카프레이즈, 스미스머신 카프레이즈, smith machine calf raise',
    dbsnatch: '케틀벨 스내치, kettlebell snatch',
  };
  assert.equal(Object.keys(moved).length, 23);
  assert.deepEqual([...new Set(Object.entries(EX_LIKE).filter(([a]) => MORE.slice(110, 151).some((e) => e.id === a)).map(([, b]) => b))].sort(), Object.keys(moved).sort());
  const fresh = new Set(MORE.slice(110, 151).map((e) => e.id));
  const wrong: string[] = [];
  let n = 0;
  for (const [old, v] of Object.entries(moved)) for (const q of v.split(', ')) {
    n++;
    const l = exFind(q, ALL_EX, same).map((e) => e.id);
    if (!fresh.has(l[0]) || EX_LIKE[l[0]] !== old || l.indexOf(old) < 1 || new Set(l).size !== l.length) wrong.push(`${q} → ${l.slice(0, 4).join()} (옛 ${old})`);
  }
  assert.equal(n, 51);
  assert.deepEqual(wrong, []);
  for (const [a, b] of Object.entries(EX_LIKE)) assert.ok(MORE.slice(110).some((e) => e.id === a) && !!exById(b) && !fresh.has(b), `${a} ${b}`);
});

test('새 종목 41개와 홈트 171개: 꿀팁(실수 2줄 · 올바른 수행 3줄)이 다 있고 다른 종목 글을 그대로 쓰지 않는다', () => {
  const all = FORM.flatMap((f) => [...f.w, ...f.c].map((s) => [s, f.exId] as const));
  for (const e of MORE.slice(110)) {
    const f = FORM.filter((x) => x.exId === e.id);
    assert.equal(f.length, 1, e.id);
    assert.deepEqual([f[0].w.length, f[0].c.length], [2, 3], e.id);
    for (const s of [...f[0].w, ...f[0].c]) {
      assert.ok(s.trim().length > 5, `${e.id} ${s}`);
      assert.deepEqual(all.filter(([x, id]) => x === s && id !== e.id).map(([, id]) => id), [], `${e.id} ${s}`);
    }
  }
});
