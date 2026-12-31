/** 새해 2027 장면(12/29 대표 승인) : 날짜 창 · 누구에게 · 12월의 몸 · 다짐 거르기 · 첫 운동 한 줄 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { WorkoutLog } from '../../types';
import { analyzeBody } from '../bodyAnalysis';
import { bodyAt, cleanVow, december, firstScene, fullMonths, normYear, reachMonth, vowPicks, VOWS, vowStop, VOW_MAX, yearOpen, yearWorkout, type YearPlan, type YearSaved } from '../year2027';

const read = (p: string) => readFileSync(p, 'utf8');
const base = { today: '2027-01-01', joined: '2027-01-01', saved: {} as YearSaved | null, young: false, careful: false, body: true };

test('날짜를 돌려 본다 : 12/30 부터 1/31 까지만', () => {
  for (const [d, on] of [['2026-12-29', false], ['2026-12-30', true], ['2027-01-01', true], ['2027-01-22', true], ['2027-01-31', true], ['2027-02-01', false], ['2028-01-01', false]] as const) {
    assert.equal(yearOpen(d), on, d);
    assert.equal(firstScene({ ...base, today: d, joined: d }), on ? 'bodies' : null, d);
  }
});

test('한 사람에게 한 번 : 본 사람 · 전부터 쓰던 사람 · 가입한 지 두 주가 지난 사람에게는 안 뜬다', () => {
  assert.equal(firstScene({ ...base, saved: null }), null);
  assert.equal(firstScene({ ...base, saved: { open: '2027-01-01' } }), 'vow');
  assert.equal(firstScene({ ...base, saved: { open: '2027-01-01', asked: '2027-01-01' } }), null);
  assert.equal(firstScene({ ...base, saved: { asked: '2027-01-01' } }), null);
  assert.equal(firstScene({ ...base, joined: '2026-12-29' }), null);
  assert.equal(firstScene({ ...base, joined: '1970-01-01' }), null);
  assert.equal(firstScene({ ...base, joined: '2026-12-31', today: '2027-01-13' }), 'bodies');
  assert.equal(firstScene({ ...base, joined: '2026-12-31', today: '2027-01-14' }), null);
});

test('15~17세는 몸 대신 다짐만, 조심 중이면 아무것도 꺼내지 않는다', () => {
  assert.equal(firstScene({ ...base, young: true }), 'vow');
  assert.equal(firstScene({ ...base, body: false }), 'vow');
  assert.equal(firstScene({ ...base, careful: true }), null);
  assert.equal(firstScene({ ...base, careful: true, young: true }), null);
  for (const k of vowPicks(true)) assert.doesNotMatch(VOWS[k], /몸|벗|핏/);
});

test('꽉 찬 달만 센다', () => {
  for (const [a, b, n] of [['2027-01-01', '2028-01-01', 12], ['2026-12-30', '2028-01-01', 12], ['2026-12-31', '2028-01-01', 12], ['2027-01-02', '2028-01-01', 11],
    ['2027-01-31', '2028-01-01', 11], ['2027-01-31', '2027-03-01', 1], ['2027-01-31', '2027-02-28', 1], ['2027-01-20', '2027-02-01', 0], ['2027-03-01', '2027-02-01', 0]] as const) {
    assert.equal(fullMonths(a, b), n, `${a} ${b}`);
  }
});

const input = { sex: 'male', age: 30, heightCm: 175, weightKg: 82, days: 4, level: 1, env: 'gym' } as unknown as Parameters<typeof analyzeBody>[0];
const planOf = (start: string, id: string, more: object = {}): YearPlan => {
  const a = analyzeBody({ ...input, ...more });
  const c = a.projects.find((x) => x.strategy === id)!;
  return { start, months: c.months, track: c.track, trackOffset: 0, strategy: c.strategy, baseline: a.comp, goal: c.goal, input: { weightKg: a.input.weightKg, sex: a.input.sex }, end: c.end };
};

test('12월의 몸은 엔진 값 그대로 : 닿으면 끝 몸, 못 닿으면 그달의 몸과 % 를 사실대로', () => {
  const full = planOf('2027-01-01', 'cut');
  assert.equal(full.months, 12);
  const d = december(full);
  assert.deepEqual([d.reached, d.pct], [true, 100]);
  assert.equal(d.body.weightKg, full.end.weightKg);
  // 1월 10일에 시작하면 12월 끝에는 아직 11개월이다
  const late = december({ ...full, start: '2027-01-10' });
  assert.equal(late.reached, false);
  assert.ok(late.pct > 50 && late.pct < 100, String(late.pct));
  assert.equal(late.body, full.track[11]);
  // 먼저 끝나는 계획은 끝 몸에서 멈춘다. 그 뒤로 더 가지 않는다
  const short = { ...planOf('2027-01-01', 'bulk') };
  if (short.months < 12) assert.equal(december(short).body.weightKg, short.end.weightKg);
  // 15개월짜리(많이 빼는 몸)
  const long = planOf('2027-01-01', 'cut', { weightKg: 125 });
  assert.ok(long.months > 12, String(long.months));
  const l = december(long);
  assert.equal(l.reached, false);
  assert.ok(l.pct < 100);
  assert.deepEqual(reachMonth(long), { year: 2028, month: long.months - 12 });
});

test('달마다의 몸 : 1월에서 12월로 가는 길이 끊기지 않고 12월에서 끝난다', () => {
  for (const start of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-22', '2027-01-31']) {
    const p = planOf(start, 'cut');
    const kg = Array.from({ length: 12 }, (_, i) => bodyAt(p, i + 1).m);
    for (let i = 1; i < 12; i++) assert.ok(kg[i] - kg[i - 1] <= 1 && kg[i] >= kg[i - 1], `${start} ${kg}`);
    assert.equal(bodyAt(p, 12), december(p).body);
  }
  assert.deepEqual(reachMonth({ start: '2027-01-01', months: 12 }), { year: 2027, month: 12 });
  assert.deepEqual(reachMonth({ start: '2027-01-01', months: 9 }), { year: 2027, month: 9 });
  assert.deepEqual(reachMonth({ start: '2027-01-10', months: 12 }), { year: 2028, month: 1 });
  assert.deepEqual(reachMonth({ start: '2026-12-31', months: 6 }), { year: 2027, month: 6 });
});

test('다시 계산한 프로젝트(trackOffset)도 같은 달의 몸을 읽는다', () => {
  const p = planOf('2027-01-01', 'cut');
  const re: YearPlan = { ...p, trackOffset: 3, track: p.track.slice(3) };
  assert.equal(december(re).body, december(p).body);
  assert.equal(bodyAt(re, 1), p.track[3]);
});

test('다짐 거르기 : 위기 · 섭식 · 토하는 말은 안내로', () => {
  for (const x of ['그냥 죽고 싶어요', '살 못 빼면 죽을래']) assert.deepEqual(vowStop(x, 175), { care: 'crisis', again: false }, x);
  for (const x of ['먹고 토해서라도 빼기', '씹고 뱉기로 빼기', '먹고 토하지 않기', '食べて吐いてでも痩せる']) assert.deepEqual(vowStop(x, 165), { care: 'eating', again: false }, x);
});

test('다짐 거르기 : 굶거나 저체중이 되겠다는 말은 다시 묻는다', () => {
  for (const x of ['굶어서라도 빼기', '하루 오백칼로리만 먹기', '하루 천칼로리만 먹기', '하루에 사과 하나만 먹기', '아사 직전까지 빼기', '힘들어도 42kg 되기', '친구들처럼 42kg 되기', '아무것도 안 먹고 버티기', '안 먹고 빼기', '밥 안 먹기', '뼈말라 되기', '물만 마시기', '하루 500칼로리', '하루 800kcal만 먹기', '못 빼면 죽는다', 'starve myself thin', 'stop eating',
    'eat 500 calories a day', '断食で痩せる', '何も食べない', '绝食减肥', '不吃饭', '38kg 되기', '몸무게 40키로 만들기', '체중 38kg', '40kg까지 빼기', '38kg', 'weigh 38kg', '体重38kgになる', '瘦到38公斤'])
    assert.deepEqual(vowStop(x, 165), { care: null }, x);
});

test('다짐 거르기 : 멀쩡한 새해 다짐은 막지 않는다', () => {
  for (const x of ['셔츠 핏이 다른 몸', '10kg 빼기', '체중 10kg 감량', '10kg 증량', '근육 10kg 늘리기', '10kg 벌크업', '10kg 다이어트', '벤치 40kg 들기', '덤벨 30kg', '힙쓰러스트 40kg', '체중 60kg 만들기', '몸무게 앞자리 바꾸기',
    '야식 안 먹기', '술 안 먹는 나', '밀가루 안 먹기', '과자 먹지 않기', '야식 안 먹고 빼기', '굶지 않고 건강하게', '단식 말고 운동으로', '간헐적 단식 성공하기', '하루 500칼로리 태우기', '아들이랑 산에 오르기', '배고파 죽겠지만 야식 참기',
    '토할 때까지 운동', '끼니 거르지 않기', '밥 거르지 않기', '하루 물만 2리터 마시기', '10kg까지 감량하기', '굶는 다이어트 그만하기', '운동 안 하면 죽는다는 각오로', 'do or die', '토하지 않을 만큼만 마시기', '하루 이천칼로리 먹기', '하루 천오백칼로리 먹기', '42kg 들기', '식단 검토하기', '스테로이드 없이 몸 만들기', '토요일마다 운동', '건강하게 살기',
    'stop eating sugar', 'not eating junk food', 'no skipping meals', 'lose 20kg', 'gain 10 kg of muscle', 'run 5k without stopping', 'burn 500 calories a day', 'お菓子を食べない', '10kg増量', 'ベンチ40kg挙げる', '不吃夜宵', '增肌10公斤', '卧推40kg'])
    assert.equal(vowStop(x, 175), null, x);
  assert.equal(vowStop('38kg 되기', null), null);
});

test('적어 둔 것을 읽을 때 : 이상한 것은 버리고, 긴 말은 자르고, 바깥 따옴표는 뗀다', () => {
  assert.deepEqual(normYear(null), {});
  assert.deepEqual(normYear({ open: 3, asked: 'x', vow: { on: '2027-01-01', pick: 'toString' } }), {});
  assert.deepEqual(normYear({ open: '2027-01-01', skip: true, vow: { on: '2027-01-01', pick: 'shirt' } }), { open: '2027-01-01', skip: true, vow: { on: '2027-01-01', pick: 'shirt' } });
  assert.equal(cleanVow('  “아빠랑\n같이 뛰기”  '), '아빠랑 같이 뛰기');
  assert.equal([...cleanVow('가'.repeat(90))].length, VOW_MAX);
  assert.equal(cleanVow(' "" '), '');
});

const log = (at: string, sets = 10): WorkoutLog => ({ id: at, userId: 'u', date: at.slice(0, 10), createdAt: new Date(at).toISOString(), totalSets: sets, exercises: [], durationSec: 1800 } as unknown as WorkoutLog);
test('첫 운동 한 줄 : 올해 첫 번째만, 다 모르면 말하지 않는다', () => {
  const o = (end: string, logs: WorkoutLog[], joined = '2027-01-01', keep = 60) => yearWorkout({ logs, uid: 'u', endedAt: new Date(end).toISOString(), joined, keep });
  assert.equal(o('2027-01-03T10:00:00', [log('2027-01-03T10:00:00')]), 'first');
  assert.equal(o('2027-01-05T10:00:00', [log('2027-01-05T10:00:00'), log('2027-01-03T10:00:00')]), null);
  assert.equal(o('2027-01-05T10:00:00', [log('2027-01-05T10:00:00'), log('2026-12-28T10:00:00')], '2026-10-01'), 'first');
  assert.equal(o('2026-12-31T10:00:00', [log('2026-12-31T10:00:00')], '2026-12-30'), 'early');
  assert.equal(o('2026-12-31T10:00:00', [log('2026-12-31T10:00:00')], '2026-10-30'), null);
  assert.equal(o('2027-01-01T10:00:00', [log('2027-01-01T10:00:00'), log('2026-12-31T10:00:00')], '2026-12-30'), 'first');
  assert.equal(o('2027-02-01T10:00:00', [log('2027-02-01T10:00:00')]), null);
  // 12월 31일 밤에 시작해 자정을 넘겨 끝낸 운동 : 올해 첫 번째가 아니고, 1월 1일에 한 것이 첫 번째다(12/31)
  const late = { ...log('2027-01-01T00:10:00'), date: '2026-12-31' } as WorkoutLog;
  assert.equal(o('2027-01-01T00:10:00', [late], '2026-10-30'), null);
  assert.equal(o('2027-01-01T00:10:00', [late], '2026-12-30'), 'early');
  assert.equal(o('2027-01-01T18:00:00', [log('2027-01-01T18:00:00'), late], '2026-10-30'), 'first');
  assert.equal(o('2027-01-20T10:00:00', [log('2027-01-20T10:00:00')], '2026-10-01', 1), null);
});

test('다짐은 이 기기에만 : 서버 · AI 로 가는 곳에서 부르지 않는다', () => {
  assert.doesNotMatch(read('src/services/year.ts'), /firebase|httpsCallable|setDoc|updateDoc/);
  for (const p of ['src/services/aiService.ts', 'src/services/coachTalkNow.ts', 'src/services/sync.ts', 'src/stores/appStore.ts']) assert.doesNotMatch(read(p), /year2027|services\/year|\.\/year'/, p);
  assert.match(read('src/services/session.ts'), /if \(uid\) forgetYear\(uid\)/);
});
