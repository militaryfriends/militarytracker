/* i18n-skip-file */
/** 가져온 운동으로 내 루틴 만들기 · 몸무게 가져오기(2027-01-02) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeScreens } from '../../../functions/src/workoutPhoto';
import type { WorkoutLog } from '../../types';
import { bodiesOf, joinScreens, knownEx } from '../importLog';
import { readCsv, readText } from '../importText';
import { ownPlan } from '../ownRoutine';
import { routineFrom } from '../routineFrom';

const T = '2027-01-02';
const log = (date: string, ids: string[], dayName = '', dayIdx = -1) => ({ date, dayIdx, dayName, exercises: ids.map((id) => ({ id, sets: 3, volume: 0 })) }) as Pick<WorkoutLog, 'date' | 'dayIdx' | 'dayName' | 'exercises'>;
const P = ['bench', 'incdbpress', 'latraise'], L = ['latpull', 'bbrow', 'bbcurl'], G = ['backsquat', 'legpress', 'legcurl'];

test('이름이 되풀이되면 이름으로 — 가장 오래전에 한 날이 첫날', () => {
  const d = routineFrom([log('2026-12-30', P, '가슴'), log('2026-12-28', L, '등'), log('2026-12-26', G, '하체'), log('2026-12-23', P, '가슴'), log('2026-12-21', L, '등'), log('2026-12-19', G, '하체')])!;
  const three = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 3]));
  assert.deepEqual([d.n, d.days.slice(0, 3)], [3, [{ name: '하체', ids: G, sets: three(G) }, { name: '등', ids: L, sets: three(L) }, { name: '가슴', ids: P, sets: three(P) }]]);
  assert.equal(d.days.length, 7);
  // 그대로 플랜이 된다
  assert.deepEqual(ownPlan(d)!.days.map((x) => x.name), ['하체', '등', '가슴']);
});

test('이름이 없거나 모두 같으면 종목이 겹치는 날끼리, 한 번 끼워 넣은 종목은 뺀다', () => {
  for (const name of ['', '운동']) {
    const d = routineFrom([log('2026-12-30', [...P, 'dbfly'], name), log('2026-12-28', L, name), log('2026-12-26', P, name), log('2026-12-24', [...L, 'facepull'], name), log('2026-12-22', P, name), log('2026-12-20', L, name)])!;
    assert.deepEqual(d.days.slice(0, d.n).map((x) => x.ids), [L, P]);
  }
  // 되풀이한 날이 있으면 한 번만 한 날은 루틴이 아니다
  const d = routineFrom([log('2026-12-30', P), log('2026-12-28', L), log('2026-12-27', G), log('2026-12-26', P), log('2026-12-24', L)])!;
  assert.deepEqual(d.days.slice(0, d.n).map((x) => x.ids), [L, P]);
});

test('유산소 · 두 달 넘은 옛 운동은 보지 않고, 볼 것이 모자라면 만들지 않는다', () => {
  assert.equal(routineFrom([]), null);
  assert.equal(routineFrom([log('2026-12-30', P)]), null);
  assert.equal(routineFrom([log('2026-12-30', P), log('2026-12-29', ['cardio_other'], '러닝', -2)]), null);
  const d = routineFrom([log('2026-12-30', P), log('2026-12-28', P), log('2026-08-01', G), log('2026-07-30', G)])!;
  assert.deepEqual(d.days.slice(0, d.n).map((x) => x.ids), [P]);
  // 같은 날 두 번 한 것은 하루다
  assert.deepEqual(routineFrom([log('2026-12-30', ['bench']), log('2026-12-30', ['latraise']), log('2026-12-28', ['bench', 'latraise'])])!.days[0].ids, ['bench', 'latraise']);
});

test('몸무게 — 화면 · 글 · CSV 에서 읽고, 이미 적힌 날과 사람 몸무게가 아닌 것은 뺀다', () => {
  const none = new Set<string>();
  const day = (m: number, d: number, bw: number, ex: object[] = []) => ({ when: `${m}월 ${d}일`, y: null, m, d, title: '', min: 0, unit: 'kg', ex, cardio: [], bw });
  const r = joinScreens([normalizeScreens({ days: [day(12, 28, 72.5, [{ n: '벤치프레스', u: '', sum: false, sets: [{ i: 1, w: 60, r: 10, s: 0, done: null }], count: 0, vol: 0 }]), day(12, 27, 72.9), day(12, 26, 0), day(12, 25, 12)] })], T);
  assert.deepEqual(r.map((d) => [d.date, d.exs.length, d.bw]), [['2026-12-28', 1, 72.5], ['2026-12-27', 0, 72.9]]);
  assert.deepEqual(bodiesOf(r, { today: T, had: new Set(['2026-12-27']) }), { list: [{ date: '2026-12-28', kg: 72.5 }], skipped: 1 });
  const memo = readText('12/28 가슴\n체중 72.5kg\n벤치프레스 60kg 10회\n12/27 73.1kg\n12/26\n몸무게: 73', T, knownEx);
  assert.deepEqual(memo.days.map((d) => [d.date, d.bw, d.exs.length]), [['2026-12-28', 72.5, 1], ['2026-12-27', 73.1, 0], ['2026-12-26', 73, 0]]);
  // 종목 이름의 '체중'은 몸무게가 아니다
  assert.equal(readText('12/28\n체중 스쿼트 20회 3세트', T, knownEx).days[0].bw, undefined);
  const hevy = readCsv('date,weight_kg,fat_percent\n"28 Dec 2026, 08:00",72.5,15\n"27 Dec 2026, 08:00",,16', T)!;
  assert.deepEqual([hevy.unit, hevy.days], ['kg', [{ date: '2026-12-28', exs: [], bw: 72.5 }]]);
  const fit = readCsv('Date,Time,Measurement,Value,Unit,Comment\n2026-12-28,08:00,Bodyweight,160,lbs,\n2026-12-28,08:00,Waist,32,in,', T)!;
  assert.deepEqual(bodiesOf(fit.days, { lb: fit.unit === 'lb', today: T, had: none }).list, [{ date: '2026-12-28', kg: 72.6 }]);
  assert.equal(readCsv('이름,나이\n가,20', T), null);
});

test('규칙과 방침 — 몸무게에 붙는 표가 막히지 않고, 방침에 체중이 적혀 있다', () => {
  const rules = readFileSync('firestore.rules', 'utf8'), at = rules.indexOf('function validWeight'), one = rules.slice(at, at + 600);
  assert.match(one, /'src', 'imp'\]/); assert.match(one, /'import'/);
  const html = readFileSync('public/privacy.html', 'utf8');
  assert.match(html, /거리 · 체중을 옮겨 적는 동안에만/); assert.match(html, /적힌 운동 기록 · 체중 옮기기에만 사용/);
});
