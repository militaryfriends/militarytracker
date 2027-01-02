/** 2027-01-01 유산소 : 경사 · 속도 입력, 종목 추가의 유산소, 감량 회원 맞춤 값, 요일 루틴에서 넣고 빼기 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CARDIO_DAY_IDX, CARDIO_ROUTINES, cardioById, cardioKcalRange, cardioKm, cardioName, cardioTitle, clampVal, setText, withText, type CardioVals,
} from '../../data/cardio';
import type { Plan, UserProfile, WorkoutLog } from '../../types';
import { MAX_DAY_CARDIO, addCardio, cardioDayOf, carryCardio, normDayCardio, recDays, removeCardio } from '../cardioDay';
import { cardioFit, diffOf, normCardio, normMine, notch } from '../cardioFit';
import { cardioRec } from '../cardioRec';
import { normalizePlan } from '../planner';
import { cardioFor, cardioOnly } from '../exSearch';
import { findCardio } from '../routineSearch';

const src = (p: string) => readFileSync(p, 'utf8');
const C = (id: string) => cardioById(id)!;
const DAY = 86_400_000;
const NOW = Date.parse('2027-01-10T10:00:00Z');
const log = (id: string, ago: number, sec: number, steps?: CardioVals[], hard?: 1 | 2 | 3): WorkoutLog => {
  const at = new Date(NOW - ago * DAY).toISOString();
  return { userId: 'u', date: at.slice(0, 10), dayIdx: CARDIO_DAY_IDX, dayName: 'x', totalSets: 0, totalVolume: 0, durationSec: sec, createdAt: at,
    exercises: [{ id, sets: 1, volume: 0, ...(steps ? { cardio: { steps, ...(hard ? { hard } : {}) } } : {}) }] };
};
const INC = 'cardio_incline30';
const at12 = [{ min: 30, inc: 12, kmh: 4.8 }];
const fit = (o: Partial<Parameters<typeof cardioFit>[0]>) => cardioFit({ c: C(INC), logs: [], smart: true, now: NOW, ...o });

test('기구 값: 예전 글과 같은 말로 나오고, 범위 밖은 안으로 · 소수 한 자리', () => {
  assert.equal(C(INC).steps[0].set, '경사 12 · 시속 4.8');
  assert.equal(C('cardio_stair30').steps[0].set, '속도 6');
  assert.deepEqual(C('cardio_treadmill_interval').steps.map((x) => x.set), ['시속 5', '시속 8', '시속 11', '시속 8', '시속 5']);
  assert.equal(setText('treadmill', { inc: 2, kmh: 9.5 }), '경사 2 · 시속 9.5');
  assert.equal(clampVal('kmh', 99), 25);
  assert.equal(clampVal('inc', -3), 0);
  assert.equal(clampVal('kmh', 4.8 + 0.2), 5);
  assert.equal(clampVal('min', 0.4), 1);
  for (const c of CARDIO_ROUTINES) for (const s of c.steps) assert.ok(s.kmh || s.lv || s.watt, c.id);
});

test('칼로리: 값을 안 바꾸면 예전 그대로, 올리면 늘고 시간에 비례한다. 걷기와 뛰기 사이가 뚝 끊기지 않는다', () => {
  for (const c of CARDIO_ROUTINES) assert.deepEqual(cardioKcalRange(c, 70, c.steps), cardioKcalRange(c, 70));
  const c = C(INC);
  const mid = (v: CardioVals[], id = INC) => { const [a, b] = cardioKcalRange(C(id), 80, v); return (a + b) / 2; };
  // ACSM 보행식을 그대로 셈한 값과 10% 안
  const acsm = (inc: number, kmh: number, min: number) => ((0.1 * (kmh * 1000) / 60 + 1.8 * ((kmh * 1000) / 60) * (inc / 100) + 3.5) * 80 / 1000) * 5 * min;
  for (const [inc, kmh, min] of [[12, 4.8, 30], [6, 4.8, 30], [10, 5.5, 20], [3, 4, 20]] as const) assert.ok(Math.abs(mid([{ min, inc, kmh }]) / acsm(inc, kmh, min) - 1) < 0.1, `${inc} ${kmh}`);
  assert.ok(Math.abs(mid([{ min: 60, inc: 12, kmh: 4.8 }]) / mid(at12) - 2) < 0.06);
  let was = 0;
  for (let k = 3; k <= 14; k += 0.5) { const n = mid([{ min: 30, inc: 0, kmh: k }], 'cardio_treadmill_free'); assert.ok(n >= was && (was === 0 || n / was < 1.35), `${k} ${was} ${n}`); was = n; }
  assert.equal(cardioKm('incline', at12), 2.4);
  assert.equal(cardioKm('stair', [{ min: 30, lv: 6 }]), null);
  assert.equal(c.kcal80, 345);
});

test("이름: 시간을 바꾸면 '30분'이 빠진다", () => {
  assert.equal(cardioName(C(INC)), '인클라인 걷기 30분');
  assert.equal(cardioName(C(INC), [{ min: 20, inc: 5, kmh: 5 }]), '인클라인 걷기');
  assert.equal(cardioTitle(C('cardio_stair30')), '천국의 계단');
  for (const c of CARDIO_ROUTINES) assert.ok(cardioName(c).length <= 40);
});

test('맞춤: 처음 · 직접 정한 값 · 지난번 값', () => {
  assert.equal(fit({}).from, 'base');
  const mine = { steps: [{ min: 25, inc: 9, kmh: 5 }], at: new Date(NOW).toISOString() };
  assert.equal(fit({ mine }).from, 'mine');
  assert.equal(fit({ mine }).steps[0].set, '경사 9 · 시속 5');
  // 한 번 하고 나면 바꿔 둔 값보다 기록이 새것이다
  const logs = [log(INC, 1, 1800, [{ min: 30, inc: 8, kmh: 5 }])];
  const old = { steps: mine.steps, at: new Date(NOW - 3 * DAY).toISOString() };
  assert.equal(fit({ logs, mine: old }).steps[0].inc, 8);
  // '지난번 값 그대로 하기'를 누르면 올리지 않는다
  const two = [log(INC, 1, 1800, at12), log(INC, 3, 1800, at12)];
  assert.equal(fit({ logs: two }).from, 'up');
  const keep = fit({ logs: two, mine: { steps: at12, at: new Date(NOW).toISOString() } });
  assert.equal(keep.from, 'last'); assert.equal(keep.steps[0].inc, 12);
  // 값을 적기 전의 옛 기록은 원래 값으로 한 것이다
  assert.equal(fit({ logs: [log(INC, 1, 1800)] }).last?.[0].inc, 12);
});

test('맞춤: 올리고 내리는 까닭', () => {
  const one = (sec: number, hard?: 1 | 2 | 3, ago = 2) => fit({ logs: [log(INC, ago, sec, at12, hard)] });
  assert.equal(one(1800, 1).from, 'up');
  assert.equal(one(1800, 1).steps[0].inc, 13);
  assert.equal(one(1800, 1).diff, '경사 12 → 13');
  assert.equal(one(1800).from, 'hold');
  assert.equal(one(1800, 3).from, 'hold');
  assert.equal(one(1000).from, 'down');
  assert.equal(one(1000).steps[0].inc, 11);
  assert.equal(one(1450).from, 'hold');
  assert.equal(one(1800, 1, 30).from, 'back');
  // 힘들었다고 했으면 두 번 이어서 했어도 올리지 않는다
  assert.equal(fit({ logs: [log(INC, 1, 1800, at12, 3), log(INC, 3, 1800, at12)] }).from, 'hold');
  // 아픈 곳이 있는 동안은 올리지 않는다. 손목은 괜찮다
  const two = [log(INC, 1, 1800, at12), log(INC, 3, 1800, at12)];
  assert.equal(fit({ logs: two, pain: ['knee'] }).from, 'hold');
  assert.equal(fit({ logs: two, pain: ['wrist'] }).from, 'up');
  // 지지난번이 더 가벼운 값이었으면 아직 한 번 한 것이다
  assert.equal(fit({ logs: [log(INC, 1, 1800, at12), log(INC, 3, 1800, [{ min: 30, inc: 8, kmh: 4.8 }])] }).from, 'hold');
  // 구독이 없거나 감량이 아니면 지난번 값 그대로, 까닭도 말하지 않는다
  const free = fit({ logs: two, smart: false });
  assert.deepEqual([free.from, free.why, free.steps[0].inc], ['last', null, 12]);
  // 다른 유산소의 기록은 보지 않는다
  assert.equal(fit({ logs: [log('cardio_bike30', 1, 1800, [{ min: 30, watt: 60 }], 1)] }).from, 'base');
});

test('맞춤: 나이가 많거나 체중이 많이 나가면 더 짧고 낮게 시작한다', () => {
  const easy = C('cardio_incline_easy');
  const p = (x: object) => ({ age: '30', height: '175', weight: '80', ...x }) as UserProfile;
  assert.equal(fit({ c: easy, p: p({}) }).from, 'base');
  for (const x of [{ age: '62' }, { weight: '112' }]) { const f = fit({ c: easy, p: p(x) }); assert.equal(f.from, 'start'); assert.equal(f.steps[0].min, 20); assert.ok(f.steps[0].inc! < 6); }
});

test('한 단계: 기구마다 작게, 숨 고르기 구간은 그대로, 끝이 있다', () => {
  const up = (id: string, v?: CardioVals[]) => notch(C(id).machine, v ? withText(C(id).machine, v) : C(id).steps, 1);
  assert.deepEqual(up('cardio_stair_interval')!.map((x) => x.lv), [7, 4, 7, 4]);
  assert.deepEqual(up('cardio_treadmill_interval')!.map((x) => x.kmh), [5, 8, 11.5, 8, 5]);
  assert.equal(up('cardio_bike30')![0].watt, 70);
  assert.equal(up('cardio_treadmill_free')![0].inc, 2);
  assert.equal(up(INC, [{ min: 30, inc: 15, kmh: 4.8 }])![0].kmh, 5);
  assert.equal(up(INC, [{ min: 30, inc: 15, kmh: 6.5 }]), null);
  for (const c of CARDIO_ROUTINES) for (const dir of [1, -1] as const) {
    let v = c.steps, n = 0;
    while (n++ < 200) { const x = notch(c.machine, v, dir); if (!x) break; assert.ok(diffOf(c.machine, v, x), c.id); v = x; }
    assert.ok(n < 200, c.id);
  }
});

test('저장본 · 서버 값: 이상한 것은 버리고 쓸 수 있는 것만', () => {
  assert.equal(normCardio(null), undefined);
  assert.equal(normCardio({ steps: [] }), undefined);
  assert.deepEqual(normCardio({ steps: [{ min: 30, inc: 999, kmh: 'x', zzz: 1 }, null, { min: 0 }], hard: 7 }), { steps: [{ min: 30, inc: 40 }] });
  assert.deepEqual(normMine({ a: { steps: [{ min: 5, lv: 3 }], at: 'x' }, b: { steps: 'no', at: 'x' }, c: null }), { a: { steps: [{ min: 5, lv: 3 }], at: 'x' } });
  assert.deepEqual(normMine(undefined), {});
});

const plan = (n: number, over: Partial<Plan> = {}): Plan => ({ routineId: null, planSrc: 'LOCAL', planReason: '',
  days: Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `${i}`, focus: '', ids: i === 1 ? ['squat', 'legpress'] : ['bench', 'pushup'] })), ...over });
const cutRec = cardioRec({ sex: 'male', age: '25', height: '175', weight: '80', goal: 'cut', env: 'gym', level: 2, strategy: 'cut' } as unknown as UserProfile)!;

test('요일 루틴: 감량 회원은 추천이 들어가 있고, 빼면 다시 안 나오고, 아무나 더할 수 있다', () => {
  const p3 = plan(3);
  assert.deepEqual(cardioDayOf(p3, 0, cutRec), [{ id: INC, auto: true }]);
  assert.deepEqual(cardioDayOf(p3, 0, null), []);
  // 날이 더 많으면 하체 날부터 뺀다
  assert.deepEqual(recDays(plan(4), 3), [0, 2, 3]);
  const off = removeCardio(p3, 0, INC, cutRec);
  assert.deepEqual(off.days[0].cardio, []);
  assert.deepEqual(cardioDayOf(off, 0, cutRec), []);
  assert.deepEqual(cardioDayOf(off, 1, cutRec), [{ id: INC, auto: true }]);
  const on = addCardio(off, 0, 'cardio_stair30', cutRec);
  assert.deepEqual(cardioDayOf(on, 0, cutRec), [{ id: 'cardio_stair30', auto: false }]);
  // 추천이 있는 날에 더하면 추천도 남는다
  assert.deepEqual(addCardio(p3, 2, 'cardio_bike30', cutRec).days[2].cardio, [INC, 'cardio_bike30']);
  // 감량이 아닌 회원도 더한다
  assert.deepEqual(addCardio(p3, 0, 'cardio_treadmill_free', null).days[0].cardio, ['cardio_treadmill_free']);
  assert.equal(addCardio(p3, 0, 'cardio_gone', null), p3);
  assert.equal(addCardio(p3, 9, INC, null), p3);
  let full = p3; for (const c of CARDIO_ROUTINES) full = addCardio(full, 0, c.id, null);
  assert.equal(full.days[0].cardio?.length, MAX_DAY_CARDIO);
  // 종목 목록은 그대로다
  assert.deepEqual(full.days[0].ids, p3.days[0].ids);
});

test('루틴을 다시 짜도 넣고 뺀 것이 남고, 저장본을 읽을 때 지워지지 않는다', () => {
  const mine = addCardio(removeCardio(plan(3), 0, INC, cutRec), 1, 'cardio_bike30', null);
  const next = carryCardio(mine, plan(4));
  assert.deepEqual(next.days.map((d) => d.cardio), [[], ['cardio_bike30'], undefined, undefined]);
  // 모두 뺀 사람에게는 새 날에도 넣지 않는다
  const none: Plan = { ...plan(2), days: plan(2).days.map((d) => ({ ...d, cardio: [] })) };
  assert.deepEqual(carryCardio(none, plan(3)).days.map((d) => d.cardio), [[], [], []]);
  // 손댄 적이 없으면 아무것도 적지 않는다
  const fresh = plan(3);
  assert.equal(carryCardio(plan(3), fresh), fresh);
  assert.deepEqual(normalizePlan({ ...mine, updatedAt: '2027-01-01' })?.days.map((d) => d.cardio), [[], ['cardio_bike30'], undefined]);
  assert.ok(!('cardio' in normalizePlan(plan(2))!.days[0]), 'Firestore 는 undefined 칸을 받지 않는다');
  assert.deepEqual(normDayCardio(['cardio_bike30', 'cardio_bike30', 'x', 3]), ['cardio_bike30']);
  assert.match(src('src/services/sync.ts'), /filledPlan\(carryCardio\(cur, made\)\) : tunedPlan\(carryCardio\(cur, made\)\)/);
  assert.match(src('src/services/sync.ts'), /carryCardio\(useAppStore\.getState\(\)\.plan, fresh\)/);
});

test('종목 추가에서 찾기: 기구 이름이면 그 기구 것만, 유산소면 전부', () => {
  const find = (q: string) => { assert.ok(cardioOnly(q), q); return findCardio(CARDIO_ROUTINES, q, cardioFor(q)).map((c) => c.machine); };
  for (const q of ['러닝머신', '트레드밀', '런닝머신', 'treadmill', '달리기']) { const m = find(q); assert.ok(m.length >= 2 && m.every((x) => x !== 'stair' && x !== 'bike'), `${q} ${m}`); }
  for (const q of ['천국의 계단', '천계', '스텝밀', 'stairmaster']) { const m = find(q); assert.ok(m.length >= 2 && m.every((x) => x === 'stair'), `${q} ${m}`); }
  assert.deepEqual(find('사이클'), ['bike']);
  assert.equal(find('유산소').length, CARDIO_ROUTINES.length);
});

test('화면: 종목 추가에 유산소 칸이 있고, 교체에는 없다. 바꾼 값은 계정마다 남는다', () => {
  const player = src('src/components/SessionPlayer.tsx');
  assert.match(player, /\['all', \.\.\.\(onCardio \? \['cardio'\] : \[\]\)/);
  assert.match(player, /onCardio=\{picker === 'add' \?/);
  assert.match(src('app/tabs/plan.tsx'), /onCardio=\{\(id\) =>/);
  const store = src('src/stores/appStore.ts');
  assert.match(store, /cardioVals: normMine\(mine\.cardioVals\)/);
  assert.equal(store.split('cardioPick: null, cardioVals: {}').length, 3);
  // 기록의 값이 서버에서 읽을 때 지워지지 않는다
  assert.match(src('src/services/workoutService.ts'), /\.\.\.\(cardio \? \{ cardio \} : \{\}\)/);
  // AI 가 골라 준다고 말하지 않는다 : 규칙으로 셈한 값이다
  assert.doesNotMatch(src('src/utils/cardioFit.ts').replace(/^ \*.*$/gm, ''), /AI/);
});
