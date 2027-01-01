/** 다른 앱 기록 가져오기 · 지난 운동 적기(2027-01-02) — 실행: npm test */
/* i18n-skip-file */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readCsv, readText, readWhen } from '../importText';
import { already, draftFromLog, draftOf, joinScreens, knownEx, logOf, matchEx, partsTitle, prLost, ready, setsIn, statsAdd, statsDrop, toKg, type PhotoDay } from '../importLog';
import { screenReader } from '../screenReader';
import { normalizeScreens, screensOpen, SCREENS_OPEN, SCREENS_SYSTEM } from '../../../functions/src/workoutPhoto';
import { PRIVACY_NEXT_FROM } from '../../config/entitlements';
import type { WorkoutLog } from '../../types';

const T = '2027-01-02';
const pick = (n: string) => matchEx(n).id;
const log = (x: object): WorkoutLog => ({ id: 'x', userId: 'u', date: T, dayIdx: -1, dayName: '', exercises: [], totalSets: 0, totalVolume: 0, durationSec: 0, createdAt: '2027-01-02T03:00:00.000Z', ...x }) as WorkoutLog;

test('날짜 글자 — 앱마다 다른 모양을 읽고, 해가 없으면 지나간 가장 가까운 날', () => {
  for (const [s, d] of [['2026-12-28', '2026-12-28'], ['2026.12.28', '2026-12-28'], ['2026년 12월 28일 (월)', '2026-12-28'], ['28 Dec 2026, 18:02', '2026-12-28'], ['Dec 28, 2026', '2026-12-28'], ['12/28/2026', '2026-12-28'], ['28/12/2026', '2026-12-28'], ['12월 28일', '2026-12-28'], ['1/2', '2027-01-02'], ['1/3', '2026-01-03']] as const) assert.equal(readWhen(s, T)?.date, d, s);
  assert.equal(readWhen('벤치프레스', T), null);
  assert.equal(readWhen('2026-02-30', T), null);
});

test('CSV — Hevy · Strong · FitNotes · 한국어 표', () => {
  const hevy = readCsv('"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n"Push","28 Dec 2026, 18:00","28 Dec 2026, 19:05","","Bench Press (Barbell)","","","0","normal","60","10","","",""\n"Push","28 Dec 2026, 18:00","28 Dec 2026, 19:05","","Bench Press (Barbell)","","","1","normal","62.5","8","","",""\n"Push","28 Dec 2026, 18:00","28 Dec 2026, 19:05","","Plank","","","0","normal","","","","60",""', T)!;
  assert.equal(hevy.unit, 'kg');
  assert.equal(hevy.days.length, 1);
  assert.equal(hevy.days[0].min, 65);
  assert.deepEqual(hevy.days[0].exs.map((x) => [x.name, x.sets.length]), [['Bench Press (Barbell)', 2], ['Plank', 1]]);
  const strong = readCsv('Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n2026-12-20 07:10:00,"Legs",55m,"Squat (Barbell)",1,225,5,0,0,"","",\n2026-12-20 07:10:00,"Legs",55m,"Squat (Barbell)",Rest Timer,0,0,0,120,"","",', T)!;
  assert.equal(strong.unit, null);
  assert.deepEqual(strong.days[0].exs, [{ name: 'Squat (Barbell)', sets: [{ w: 225, r: 5 }] }]);
  assert.equal(draftOf(strong.days[0], pick, true).exs[0].sets[0].w, toKg(225));
  const notes = readCsv('Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time\n2026-12-01,Flat Barbell Bench Press,Chest,80,kgs,5,,,\n', T)!;
  assert.equal(notes.unit, 'kg');
  const ko = readCsv('날짜,종목,무게(kg),횟수,세트\n2026-12-28,벤치프레스,60,10,3\n2026-12-28,랫풀다운,50,12,4', T)!;
  assert.deepEqual(ko.days[0].exs.map((x) => x.sets.length), [3, 4]);
  assert.equal(readCsv('이름,전화\n홍길동,010', T), null);
});

test('메모장 글 — 날짜 · 이름 · 세트를 여러 모양으로', () => {
  const r = readText('12/28 가슴\n벤치프레스 60kg 10회 3세트\n인클라인 덤벨프레스 22x12, 22x10\n\n12/30 (수)\n1. 랫풀다운 50kg x 12 x 4\n풀업 10 8 6\n플랭크 60초 3세트\n오늘도 힘들었다!!!', T, knownEx);
  assert.deepEqual(r.days.map((d) => [d.date, d.title, d.exs.map((x) => [x.name, x.sets.length])]), [
    ['2026-12-28', '가슴', [['벤치프레스', 3], ['인클라인 덤벨프레스', 2]]],
    ['2026-12-30', undefined, [['랫풀다운', 4], ['풀업', 3], ['플랭크', 3]]],
  ]);
  assert.equal(r.skipped.length, 1);
});

test('종목 이름 — 똑같은 것만 저절로, 비슷한 것은 확인, 유산소는 옮기지 않는다', () => {
  for (const [n, id] of [['Bench Press (Barbell)', 'bench'], ['바벨 벤치 프레스', 'bench'], ['Lat Pulldown - Close Grip (Cable)', 'closelatpull'], ['Bench Press - Close Grip (Barbell)', 'closegripbench']] as const) assert.deepEqual(matchEx(n), { id, how: 'same' }, n);
  assert.equal(matchEx('Treadmill').how, 'cardio');
  assert.equal(matchEx('Elliptical Trainer').how, 'cardio');
  assert.notEqual(matchEx('Back Extension (Weighted Hyperextension)').how, 'same');
});

const sc = (day: Partial<PhotoDay>, exs: PhotoDay['exs']): PhotoDay => ({ y: 2026, m: 12, d: 28, exs, ...day });
test('화면 잇기 — 겹쳐 찍힌 세트는 한 번만, 날짜 없는 화면은 앞 날에 이어진다', () => {
  const set = (no: number, w = 60, r = 10) => ({ w, r, no });
  // 똑같은 세트 넷 가운데 둘이 겹쳐 찍혔다 — 번호로 이어 넷
  const a = joinScreens([[sc({}, [{ name: '벤치프레스', sets: [set(1), set(2), set(3)] }])], [sc({ y: null, m: null, d: null }, [{ name: '벤치프레스', sets: [set(2), set(3), set(4)] }, { name: '랫풀다운', sets: [set(1, 50)] }]), sc({ d: 30 }, [{ name: '풀업', sets: [set(1, 0, 8)] }])]], T);
  assert.deepEqual(a.map((d) => [d.date, d.exs.map((x) => x.sets.length)]), [['2026-12-28', [4, 1]], ['2026-12-30', [1]]]);
  // 앞 묶음이 28일 머리말까지 보였고, 다음 묶음은 겹쳐서 30일의 끝부터 다시 시작한다
  const e = joinScreens([[sc({ d: 30 }, [{ name: '풀업', sets: [set(1, 0, 8)] }]), sc({}, [{ name: '벤치프레스', sets: [set(1)] }])], [sc({ y: null, m: null, d: null }, [{ name: '풀업', sets: [set(1, 0, 8), set(2, 0, 7)] }]), sc({}, [{ name: '벤치프레스', sets: [set(1), set(2)] }])]], T);
  assert.deepEqual(e.map((d) => [d.date, d.exs.map((x) => [x.name, x.sets.length])]), [['2026-12-30', [['풀업', 2]]], ['2026-12-28', [['벤치프레스', 2]]]]);
  // 사이의 묶음을 못 읽었으면 앞 날에 붙이지 않고 날짜를 비운다
  const gap = joinScreens([[sc({}, [{ name: '벤치프레스', sets: [set(1)] }])], null, [sc({ y: null, m: null, d: null }, [{ name: '풀업', sets: [set(1, 0, 8)] }])]], T);
  assert.deepEqual(gap.map((d) => d.date), ['2026-12-28', null]);
  // 번호가 안 보이면 끝과 앞이 같은 만큼만 겹친 것으로 본다
  const b = joinScreens([[sc({}, [{ name: 'A', sets: [{ w: 60, r: 10 }, { w: 65, r: 8 }] }])], [sc({}, [{ name: 'A', sets: [{ w: 65, r: 8 }, { w: 70, r: 6 }] }])]], T);
  assert.equal(b[0].exs[0].sets.length, 3);
  // 파운드는 kg 으로, 앞날 · 없는 날은 날짜를 비운다
  const c = joinScreens([[sc({ unit: 'lb' }, [{ name: 'A', sets: [{ w: 100, r: 5 }] }])], [sc({ y: 2027, m: 5, d: 1 }, [{ name: 'B', sets: [{ w: 1, r: 1 }] }])]], T);
  assert.equal(c[0].exs[0].sets[0].w, 45.4);
  // 해가 안 보이면 지나간 가장 가까운 날
  assert.equal(joinScreens([[sc({ y: null, m: 3, d: 5 }, [{ name: 'A', sets: [{ w: 1, r: 1 }] }])]], T)[0].date, '2026-03-05');
});

test('서버 답 고르기 — 안 한 세트 · 숫자가 아닌 것은 버리고 적힌 것만', () => {
  const r = normalizeScreens({ days: [{ y: 2026, m: 12, d: 28, title: ' 가슴 ', min: 62, unit: 'kg', ex: [
    { n: '벤치프레스', sets: [{ i: 1, w: 60, r: 10, s: null, done: true }, { i: 2, w: 60, r: 10, s: null, done: false }, { i: 3, w: null, r: null, s: null, done: null }], count: null, vol: null },
    { n: '랫풀다운', sets: [], count: 4, vol: 2400 }, { n: '', sets: [{ i: 1, w: 1, r: 1, s: null, done: null }], count: null, vol: null },
  ] }, { y: null, m: 13, d: 40, title: null, min: null, unit: 'stone', ex: [] }, 'x'] });
  assert.deepEqual(r, [{ y: 2026, m: 12, d: 28, title: '가슴', min: 62, unit: 'kg', exs: [{ name: '벤치프레스', sets: [{ w: 60, r: 10, no: 1 }] }, { name: '랫풀다운', sets: [], count: 4, vol: 2400 }, { name: '', sets: [{ w: 1, r: 1, no: 1 }] }] }]);
  assert.deepEqual(normalizeScreens(null), []);
  assert.match(SCREENS_SYSTEM, /짐작하지 않고/);
});

test('모두에게 여는 때 — 방침 1.7 시행일부터 저절로, 끄면 언제든 닫힌다', () => {
  assert.equal(SCREENS_OPEN, PRIVACY_NEXT_FROM);
  assert.deepEqual([undefined, true, false].map((f) => [screensOpen(f, SCREENS_OPEN - 1), screensOpen(f, SCREENS_OPEN)]), [[false, true], [true, true], [false, false]]);
});

test('우리 기록으로 — 그날 낮에 놓고, 겹치면 1초씩 앞으로, 오늘이면 지금보다 앞', () => {
  const used = new Set<string>();
  const d = { date: '2026-12-28', title: '', min: 60, exs: [{ id: 'bench', sets: [{ w: 60, r: 10 }, { w: 60, r: 0 }] }] };
  const a = logOf(d, { uid: 'u', src: 'import', imp: 'i1', used }), b = logOf(d, { uid: 'u', src: 'import', imp: 'i1', used });
  assert.equal(Date.parse(a.createdAt) - Date.parse(b.createdAt), 1000);
  assert.deepEqual([a.totalSets, a.totalVolume, a.durationSec, a.src, a.imp, a.dayIdx], [1, 600, 3600, 'import', 'i1', -1]);
  assert.equal(setsIn(d), 1);
  const now = new Date(2026, 11, 28, 9).getTime();
  assert.ok(Date.parse(logOf(d, { uid: 'u', src: 'manual', used: new Set(), now }).createdAt) < now);
  assert.equal(ready({ ...d, date: '2027-01-03' }, T), false);
  assert.equal(ready({ ...d, exs: [{ id: 'bench', sets: [{ w: 60, r: 0 }] }] }, T), false);
  assert.equal(partsTitle(a), '가슴');
  // 고치려고 다시 열어도 같은 내용
  assert.deepEqual(draftFromLog(log({ ...a })).exs, [{ id: 'bench', sets: [{ w: 60, r: 10 }] }]);
});

test('이미 있는 날 — 같은 파일을 또 넣거나 두 앱에 함께 적은 날은 빼 둔다', () => {
  const d = { date: '2026-12-28', title: '', min: null, exs: [{ id: 'bench', sets: [{ w: 60, r: 10 }] }] };
  const same = log(logOf(d, { uid: 'u', src: 'import', used: new Set() }));
  assert.equal(already(d, [same]), 'same');
  assert.equal(already({ ...d, exs: [{ id: 'bench', sets: [{ w: 65, r: 8 }] }] }, [same]), 'near');
  assert.equal(already({ ...d, exs: [{ id: 'squat', sets: [{ w: 65, r: 8 }] }] }, [same]), null);
  assert.equal(already({ ...d, date: '2026-12-29' }, [same]), null);
});

test('누적 — 넣은 만큼 늘고, 되돌리면 넣기 전으로 돌아간다', () => {
  const mk = (date: string, w: number) => log(logOf({ date, title: '', min: null, exs: [{ id: 'bench', sets: [{ w, r: 5 }] }] }, { uid: 'u', src: 'import', used: new Set() }));
  const mine = { ...mk('2026-12-31', 70), src: undefined };
  const before = { pr: { bench: { w: 70, r: 5, date: '2026-12-31' } }, totalLogs: 1, totalVolume: 350 };
  const added = [mk('2026-06-01', 60), mk('2026-08-01', 90)];
  const after = statsAdd(before, added, [mine, ...added]);
  assert.deepEqual([after.totalLogs, after.totalVolume, after.pr.bench], [3, 1100, { w: 90, r: 5, date: '2026-08-01' }]);
  assert.deepEqual(prLost(after, added), ['bench']);
  assert.deepEqual(statsDrop(after, added, [mine]), before);
});

test('보내는 차례 — 네 장씩, 한 묶음이 실패해도 이어 가고 차례를 지킨다', async () => {
  const seen: string[][] = [];
  const day = (n: number): PhotoDay => sc({ d: n }, [{ name: 'A', sets: [{ w: n, r: 1 }] }]);
  const r = screenReader({ wait: async () => {}, isFull: (e) => (e as Error).message === 'full', read: async (p) => {
    seen.push([...p]);
    if (p[0] === '5') { await new Promise((ok) => setTimeout(ok, 5)); if (seen.filter((x) => x[0] === '5').length < 2) throw new Error('busy'); }
    if (p[0] === '9') throw new Error('down');
    return [day(Number(p[0]))];
  } });
  for (let i = 1; i <= 14; i++) r.add(String(i));
  const out = await r.end();
  assert.deepEqual(out.screens.map((x) => x?.[0].d ?? null), [1, 5, null, 13]);
  assert.equal(out.failed, 4);
  const f = screenReader({ wait: async () => {}, isFull: () => true, read: async () => { throw new Error('full'); } });
  for (let i = 0; i < 40; i++) f.add('x');
  const end = await f.end();
  assert.equal((end.full as Error).message, 'full');
});
