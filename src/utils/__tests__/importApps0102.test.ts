/* i18n-skip-file */
/**
 * 시중 앱 64개의 화면을 보고 추린 모양들(2027-01-02, 대표 "모든 헬스어플들의 운동기록 캡쳐본을 서칭해서 잘 되는지 직접 해보고").
 * 숫자는 지어낸 것이고, 모양(날짜를 적는 법 · 종목과 날짜의 차례 · 요약과 세트 · 단위)만 실제 앱과 같다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeScreens, SCREENS_SCHEMA } from '../../../functions/src/workoutPhoto';
import { CARDIO_DAY_IDX } from '../../data/cardio';
import type { WorkoutLog } from '../../types';
import { already, cardioLine, CARDIO_OTHER, draftFromLog, draftOf, joinScreens, knownEx, loadedNames, logsOf, matchEx, ready, unitIn, type PhotoDay } from '../importLog';
import { datesIn, readCsv, readText, relDate, weekdayIn } from '../importText';
import { shotAt } from '../shotAt';

const T = '2027-01-02', shot = new Date(2027, 0, 2, 7, 30).getTime();
const set = (w: number | null, r: number | null, o: object = {}) => ({ i: null, w, r, s: null, done: null, ...o });
const ex = (n: string, sets: object[], o: object = {}) => ({ n, u: null, sum: false, sets, count: null, vol: null, ...o });
const day = (when: string | null, y: number | null, m: number | null, d: number | null, x: object[], o: object = {}) => ({ when, y, m, d, title: null, min: null, unit: 'kg', ex: x, cardio: [], ...o });
const read = (...batches: object[][]) => joinScreens(batches.map((days) => normalizeScreens({ days })), T, shot);
const sets = (l: { w: number; r: number }[]) => l.map((s) => `${s.w}x${s.r}`).join(' ');
const draft = (d: ReturnType<typeof read>[number], days = [d]) => { const L = loadedNames(days); return draftOf(d, (n) => matchEx(n, L.has(n)).id); };

test('날짜가 말로 적힌 앱 — 화면을 찍은 날부터 센다', () => {
  assert.deepEqual(['오늘', 'TODAY', '어제', 'Yesterday', '3일 전', '9 days ago', 'Monday', '월요일', '2 hours ago', '8시간 전'].map((w) => relDate(w, shot)),
    ['2027-01-02', '2027-01-02', '2027-01-01', '2027-01-01', '2026-12-30', '2026-12-24', '2026-12-28', '2026-12-28', '2027-01-02', '2027-01-01']);
  // 하루로 못 정하는 말은 짐작하지 않는다
  assert.deepEqual(['2주 전', '지난 월요일', 'last week', '3 months ago', '', 'Chest Day'].map((w) => relDate(w, shot)), [null, null, null, null, null, null]);
  const [a] = read([day('3일 전', null, null, null, [ex('벤치프레스', [set(60, 10)])])]);
  assert.deepEqual([a.date, a.rel], ['2026-12-30', true]);
  // 찍은 날을 바꾸면 따라 바뀐다
  assert.equal(joinScreens([normalizeScreens({ days: [day('3일 전', null, null, null, [ex('벤치프레스', [set(60, 10)])])] })], T, new Date(2026, 11, 31, 12).getTime())[0].date, '2026-12-28');
});

test('해가 안 적힌 날짜 — 요일 · 며칠 전 · 이어지는 차례로 해를 안다', () => {
  assert.deepEqual(['02-13 금 229일 전', '12월 28일 (월)', 'TUESDAY, JANUARY 9', '28일', '12/20 하체'].map(weekdayIn), [5, 1, 2, null, null]);
  const of = (l: [string, number, number][]) => datesIn(l.map(([when, m, d]) => ({ when, m, d })), T, shot);
  assert.deepEqual(of([['FRIDAY, JANUARY 12', 1, 12], ['TUESDAY, JANUARY 9', 1, 9]]), ['2024-01-12', '2024-01-09']);
  // 최근 → 옛날로 내려가다 1월 다음에 12월이 나오면 그 전 해다
  assert.deepEqual(of([['12월 30일', 12, 30], ['12월 28일', 12, 28], ['1월 5일', 1, 5], ['12월 29일', 12, 29], ['12월 20일', 12, 20]]), ['2026-12-30', '2026-12-28', '2026-01-05', '2025-12-29', '2025-12-20']);
  // 옛날 → 최근
  assert.deepEqual(of([['12.20', 12, 20], ['12.29', 12, 29], ['1.5', 1, 5], ['6.1', 6, 1], ['12.28', 12, 28]]), ['2025-12-20', '2025-12-29', '2026-01-05', '2026-06-01', '2026-12-28']);
  // 아무 날이나 눌러 본 녹화는 그대로 둔다
  assert.deepEqual(of([['12.20', 12, 20], ['12.28', 12, 28], ['12.24', 12, 24]]), ['2026-12-20', '2026-12-28', '2026-12-24']);
  // 글자에 없는 해를 AI 가 채웠으면 믿지 않는다
  assert.deepEqual(datesIn([{ y: 2024, m: 12, d: 30, when: '12월 30일' }, { y: 26, m: 5, d: 17, when: '26.5.17' }], T, shot), ['2026-12-30', '2026-05-17']);
});

test('한 종목의 날짜별 기록(FitNotes · Setgraph · Hevy 종목 화면) — 이름이 위로 지나가도 이어진다', () => {
  const r = read(
    [day('12월 28일', null, 12, 28, [ex('Bench Press', [set(60, 10), set(60, 8)])]), day('12월 26일', null, 12, 26, [ex('Bench Press', [set(55, 10)])])],
    [day('12월 24일', null, 12, 24, [ex('', [set(50, 10), set(50, 9)])]), day('12월 22일', null, 12, 22, [ex('', [set(45, 10)])])]);
  assert.deepEqual(r.map((d) => [d.date, d.exs.map((x) => `${x.name} ${sets(x.sets)}`).join()]),
    [['2026-12-28', 'Bench Press 60x10 60x8'], ['2026-12-26', 'Bench Press 55x10'], ['2026-12-24', 'Bench Press 50x10 50x9'], ['2026-12-22', 'Bench Press 45x10']]);
});

test('이름이 안 보이는 세트 — 앞 화면의 같은 자리 종목에 붙인다', () => {
  const a = [day('12월 28일', null, 12, 28, [ex('벤치프레스', [set(60, 10), set(60, 9)]), ex('랫풀다운', [set(40, 12)])])];
  // 아래에 랫풀다운이 보이니 그 위의 이름 없는 줄은 벤치프레스다
  const r = read(a, [day(null, null, null, null, [ex('', [set(60, 9)]), ex('랫풀다운', [set(40, 12), set(40, 11)])])]);
  assert.deepEqual(r[0].exs.map((x) => `${x.name} ${sets(x.sets)}`), ['벤치프레스 60x10 60x9', '랫풀다운 40x12 40x11']);
  // 맨 처음부터 이름이 없으면 지어내지 않는다
  assert.deepEqual(read([day('12월 28일', null, 12, 28, [ex('', [set(60, 10)])])]), []);
});

test('요약 한 줄과 자세한 세트가 같이 나오는 앱(플랜핏) — 두 번 세지 않는다', () => {
  const five = Array.from({ length: 5 }, () => set(6, 10));
  const one = read([day('12.28. 운동', null, 12, 28, [ex('사이드 레터럴 레이즈', five, { sum: true }), ex('숄더프레스', five, { sum: true }), ex('사이드 레터럴 레이즈', [...five.slice(0, 4), set(8, 10)])])]);
  assert.deepEqual(one[0].exs.map((x) => sets(x.sets)), ['6x10 6x10 6x10 6x10 8x10', '6x10 6x10 6x10 6x10 6x10']);
  // 요약은 첫 묶음, 세트는 다음 묶음에 있어도 같다
  const two = read([day('12.28. 운동', null, 12, 28, [ex('숄더프레스', five, { sum: true })])], [day(null, null, null, null, [ex('숄더프레스', [...five.slice(0, 4), set(8, 8)])])]);
  assert.deepEqual(two[0].exs.map((x) => sets(x.sets)), ['6x10 6x10 6x10 6x10 8x8']);
});

test('무게 — 종목마다 단위가 다르거나, 안 적혀 있거나, 맨몸 이름에 무게가 적힌 것', () => {
  const r = read([day('12월 28일', null, 12, 28, [ex('바벨 스쿼트', [set(100, 5)]), ex('덤벨 벤치프레스', [set(100, 10)], { u: 'lb' })])]);
  assert.deepEqual(r[0].exs.map((x) => sets(x.sets)), ['100x5', '45.4x10']);
  // 파운드 앱에서 단위가 안 보이는 화면도 다른 화면의 단위로 읽는다
  const lb = [[day('12월 28일', null, 12, 28, [ex('Squat', [set(200, 5)])], { unit: 'lb' })], [day('12월 26일', null, 12, 26, [ex('Squat', [set(200, 5)])], { unit: null })]];
  assert.deepEqual(read(...lb).map((d) => sets(d.exs[0].sets)), ['90.7x5', '90.7x5']);
  // 어디에도 없으면 회원에게 묻는다. 무게가 아예 없으면 물을 것도 없다
  const scr = (d: object): PhotoDay[][] => [normalizeScreens({ days: [d] })];
  assert.equal(unitIn(scr(day('12월 28일', null, 12, 28, [ex('Squat', [set(200, 5)])], { unit: null }))), null);
  assert.equal(unitIn(scr(day('12월 28일', null, 12, 28, [ex('Push Up', [set(0, 20)])], { unit: null }))), 'kg');
  // 'Squat 200lb' 를 맨몸 스쿼트로 넣으면 무게가 사라진다
  const d = draft(read(...lb)[0]);
  assert.deepEqual([d.exs[0].id, sets(d.exs[0].sets)], ['backsquat', '90.7x5']);
  assert.equal(matchEx('Squat').id, 'bwsquat');
  assert.equal(matchEx('풀업', true).id, 'weightedpullup');
  // '4 x 8 바벨 스쿼트' 처럼 무게가 안 보이면 0kg 으로 적지 않고 세트 수만
  assert.deepEqual(draft(read([day('12월 28일', null, 12, 28, [ex('바벨 스쿼트', [set(null, 8), set(null, 8)])])])[0]).exs, [{ id: 'backsquat', sets: [], count: 2 }]);
  assert.deepEqual(draft(read([day('12월 28일', null, 12, 28, [ex('푸시업', [set(null, 20)])])])[0]).exs, [{ id: 'pushup', sets: [{ w: 0, r: 20 }] }]);
});

test('종목 이름 — 기구를 뒤에 붙이는 앱 · 부위를 붙이는 앱 · 덤벨을 바벨로 권하지 않기', () => {
  const same = (n: string, l = false) => { const m = matchEx(n, l); return m.how === 'same' ? m.id : `(${m.how})`; };
  assert.deepEqual(['벤치 프레스: 바벨', '벤치 프레스 • 바벨', 'Bench Press · Barbell', 'Deadlift, Barbell', '하체 | 바벨 백스쿼트', '벤치 프레스 (가슴)', 'Flat Dumbbell Bench Press', '플랫 벤치프레스', 'Sled 45° Leg Press', 'Romanian Deadlifts · Dumbbells'].map((n) => same(n)),
    ['bench', 'bench', 'bench', 'deadlift', 'backsquat', 'bench', 'dbbench', 'bench', 'legpress', 'dbrdl']);
  assert.deepEqual(['라잉 바벨 트라이셉 익스텐션', '스미스 인클라인 벤치 프레스', '케이블 바이셉 컬', '후면 사레레'].map((n) => same(n)), ['lyingext', 'smithinclinebench', 'cablecurl', 'bentoverraise']);
  // 케이블 벤치프레스는 벤치프레스가 아니다
  assert.notEqual(same('Bench Press (Cable)'), 'bench');
  assert.notEqual(matchEx('Flat Knee Raise').how, 'same');
});

test('유산소 — 시간이 적혀 있으면 따로 한 건으로, 적히지 않은 속도는 지어내지 않는다', () => {
  const run = { n: '러닝머신', min: 30, km: null, mi: null, kmh: 8, inc: 1, lv: null, watt: null }, bike = { ...run, n: '실외 자전거', min: 34.35, km: 11.74, kmh: 20.5, inc: null };
  const [d] = read([day('12월 28일', null, 12, 28, [ex('벤치프레스', [set(60, 10)])], { cardio: [run, bike, { ...run, n: '걷기', min: null }] })]);
  const x = draft(d);
  assert.deepEqual(x.cardio, [{ name: '러닝머신', min: 30, id: 'cardio_treadmill_free', vals: { min: 30, inc: 1, kmh: 8 } }, { name: '실외 자전거', min: 34, km: 11.7 }]);
  const logs = logsOf(x, { uid: 'u', src: 'import', imp: 'i', used: new Set() });
  assert.deepEqual(logs.map((l) => [l.dayIdx, l.dayName, l.totalSets, l.durationSec, l.exercises[0].id]), [[-1, '', 1, 0, 'bench'], [CARDIO_DAY_IDX, '러닝머신', 0, 1800, 'cardio_treadmill_free'], [CARDIO_DAY_IDX, '실외 자전거 11.7km', 0, 2040, CARDIO_OTHER]]);
  assert.equal(logs[2].exercises[0].cardio, undefined);
  assert.equal(new Set(logs.map((l) => l.createdAt)).size, 3);
  // 겹쳐 찍혀도 한 번 · 유산소만 한 날도 넣는다 · 다시 넣으면 이미 있는 날
  const only = read([day('12월 27일', null, 12, 27, [], { cardio: [bike] })], [day('12월 27일', null, 12, 27, [], { cardio: [bike] })]);
  assert.equal(only[0].cardio?.length, 1);
  const y = draft(only[0]);
  assert.ok(ready(y, T));
  const kept = logsOf(y, { uid: 'u', src: 'import', used: new Set() }).map((l, i) => ({ id: String(i), ...l }) as WorkoutLog);
  assert.equal(already(y, kept), 'same');
  // 고치려고 다시 열어도 그대로
  assert.deepEqual(draftFromLog(kept[0]).cardio, [{ name: '실외 자전거 11.7km', min: 34 }]);
  // 글 · CSV 도
  const memo = readText('12/20 하체\n런닝머신 경사5 속도 4.0 7분', T).days[0];
  assert.deepEqual(draft(memo).cardio, [{ name: '런닝머신', min: 7, id: 'cardio_treadmill_free', vals: { min: 7, inc: 5, kmh: 4 } }]);
  const csv = readCsv('title,start_time,end_time,exercise_title,set_index,weight_kg,reps,distance_km,duration_seconds\nRun,"28 Dec 2026, 18:00","28 Dec 2026, 18:30",Running,0,,,5.2,1800', T)!;
  assert.deepEqual(draft(csv.days[0]).cardio!.map((c) => `${cardioLine(c)} ${c.min}`), ['Running 5.2km 30']);
});

test('글 — 회원들이 실제로 적는 모양', () => {
  const of = (s: string) => readText(`12/20\n${s}`, T, knownEx).days[0]?.exs.map((x) => `${x.name} ${sets(x.sets)}`).join(' / ');
  assert.equal(of('레그프레스 40kg 15개 2세트'), '레그프레스 40x15 40x15');
  assert.equal(of('덤벨킥백 2kg 오른팔 20개 2세트'), '덤벨킥백 2x20 2x20');
  assert.equal(of('스쿼트\n빈봉 20개 1세트\n25kg 20개 2세트'), '스쿼트 0x20 25x20 25x20');
  assert.equal(of('Bench Press 100kg - 12, 9, 7'), 'Bench Press 100x12 100x9 100x7');
  assert.equal(of('벤치프레스 60kg 10/8/6'), '벤치프레스 60x10 60x8 60x6');
  assert.equal(of('스쿼트 5x5 100kg'), '스쿼트 100x5 100x5 100x5 100x5 100x5');
  assert.equal(of('벤치프레스 60kg 10x3'), '벤치프레스 60x10 60x10 60x10');
  assert.equal(of('벤치프레스 60x10, 60x8'), '벤치프레스 60x10 60x8');
  assert.equal(of('벤치프레스 60kg 10회 3세트 70kg 8회 2세트'), '벤치프레스 60x10 60x10 60x10 70x8 70x8');
  const lb = readText('Jan 21\nDeadlift 5 x 250 lbs', T);
  assert.deepEqual([lb.days[0].date, sets(draft(lb.days[0]).exs[0].sets)], ['2026-01-21', '113.4x5']);
  assert.deepEqual(readText('20th March 2026\nUpper\nPull ups - 10,8,7', T, (n) => (/pull/i.test(n) ? 'body' : null)).days.map((d) => [d.date, d.title, sets(d.exs[0].sets)]), [['2026-03-20', 'Upper', '0x10 0x8 0x7']]);
  assert.equal(readText('07.31. 운동\n벤치프레스 60kg 10회', T).days[0].date, '2026-07-31');
});

test('찍은 때 — 파일 이름에 적힌 때를 먼저, 없으면 파일이 바뀐 때', () => {
  const at = (name: string, mod = 0) => new Date(shotAt([{ name, mod }], shot)).toISOString().slice(0, 10);
  const sec = Math.floor(new Date(2026, 11, 31, 12).getTime() / 1000);
  assert.equal(at(`RPReplay_Final${sec}.MP4`, shot), '2026-12-31');
  assert.equal(at('Screen_Recording_20261230_121500_Hevy.mp4', shot), '2026-12-30');
  assert.equal(at('Screenshot_2026-12-29-12-15-00.png', shot), '2026-12-29');
  assert.equal(at('IMG_1234.PNG', new Date(2026, 11, 28, 12).getTime()), '2026-12-28');
  assert.equal(shotAt([{ name: 'IMG_1.PNG', mod: 0 }], shot), shot);
  assert.equal(shotAt(undefined, shot), shot);
});

test('답의 틀 — null 을 함께 받는 칸은 16개까지(넘으면 Anthropic 이 요청을 거절한다)', () => {
  let union = 0;
  const walk = (x: unknown): void => { if (!x || typeof x !== 'object') return; if (Array.isArray((x as { type?: unknown }).type) || 'anyOf' in x) union++; Object.values(x).forEach(walk); };
  walk(SCREENS_SCHEMA);
  assert.ok(union > 0 && union <= 16, String(union));
  // 없는 값은 0 · 빈 글자로 온다
  const [d] = normalizeScreens({ days: [{ when: '', y: null, m: null, d: null, title: '', min: 0, unit: '', ex: [{ n: '벤치프레스', u: '', sum: false, sets: [{ i: 0, w: 60, r: 10, s: 0, done: null }], count: 0, vol: 0 }], cardio: [{ n: '걷기', min: 30, km: 0, mi: 0, kmh: 0, inc: 0, lv: 0, watt: 0 }] }] });
  assert.deepEqual(d, { y: null, m: null, d: null, exs: [{ name: '벤치프레스', sets: [{ w: 60, r: 10 }] }], cardio: [{ name: '걷기', min: 30 }] });
});
