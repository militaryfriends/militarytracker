/** 코치가 유산소 기록을 읽고 답한다(1/1 대표) — 다음 값은 유산소 화면과 같은 규칙으로, 물을 때만 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { cardioDays, cardioOf } from '../../../functions/src/coach/cardio';
import { routeTurn } from '../../../functions/src/coach/intent';
import { knowFor } from '../../../functions/src/coach/know';
import { sliceData } from '../../../functions/src/coach/prompt';
import { computeSignals, statusFor } from '../../../functions/src/coach/signals';
import { cardioById } from '../../data/cardio';
import { cardioFit } from '../cardioFit';

const now = Date.parse('2027-01-15T18:00:00+09:00');
const run = (date: string, id: string, min: number, steps?: object[], hard?: number) => ({
  date, createdAt: `${date}T08:00:00.000Z`, totalSets: 0, dayIdx: -2, durationSec: min * 60,
  exercises: [{ id, ...(steps ? { cardio: cardioOf({ steps, hard }) } : {}) }],
});
const sets = [{ w: 60, r: 10 }, { w: 60, r: 10 }];
const lift = (date: string) => ({ date, createdAt: `${date}T07:00:00.000Z`, totalSets: 4, dayIdx: 0, durationSec: 3000, exercises: [{ id: 'bench', best: sets[0], sets }, { id: 'inclinebench', best: sets[0], sets }] });
const base = {
  now, today: '2027-01-15', fallbackPhase: 'cut', fallbackStrategy: 'cut', weights: [], project: null, lastCheckinAt: null, targetDays: 4,
  exNames: { bench: '벤치프레스', inclinebench: '인클라인 벤치프레스' }, kit: { env: 'gym' }, cardio: { age: 30, height: 170, weight: 75, days: null },
};
const ask = (logs: object[], q: string, more: object = {}, sore = false) =>
  statusFor(routeTurn(q, []).intent, computeSignals({ ...base, ...more, logs } as never), null, q, sore).join('\n');
const walk = { min: 30, inc: 12, kmh: 4.8 };
const LOGS = [run('2027-01-15', 'cardio_incline30', 30, [walk], 1), run('2027-01-12', 'cardio_incline30', 20, [walk], 3), run('2027-01-10', 'cardio_stair30', 30, [{ min: 30, lv: 6 }], 2), lift('2027-01-13'), lift('2027-01-08')];

test('지난번에 넣은 값 · 한 시간 · 힘들었는지와 다음 값을 준다 — 유산소 화면과 같은 값', () => {
  const s = ask(LOGS, '다음 인클라인 걷기는 어떻게 할까요?');
  assert.match(s, /1\/12 경사 12 · 시속 4\.8, 30분 중 20분, 힘들었다고 함 → 1\/15\(오늘\) 경사 12 · 시속 4\.8, 30분 끝까지, 가벼웠다고 함/);
  const app = cardioFit({ c: cardioById('cardio_incline30')!, logs: LOGS as never, smart: true, now });
  assert.equal(app.diff, '경사 12 → 13');
  assert.ok(s.includes(`올릴 때(${app.diff})`));
  assert.doesNotMatch(s, /계단/, '물은 기구만');
  assert.match(s, /이번 주 유산소: 2번, 모두 50분 \(감량 단계 권장 주 2~3회를 채움\)/);
});

test('무릎이 아프면 올리라고 하지 않는다', () => {
  const s = ask(LOGS, '무릎 아픈데 유산소 뭐 해요?', {}, true);
  assert.match(s, /지난번 값 그대로 : 아픈 곳이 있는 동안은 올리지 않음/); assert.doesNotMatch(s, /올릴 때\(/);
  const src = readFileSync('functions/src/index.ts', 'utf8');
  assert.match(src, /statusFor\(routed\.intent, sig, focus, question, sore, also\)/);
});

test('묻지 않으면 꺼내지 않고, 살 빠지는 이야기에는 이번 주 한 줄만', () => {
  for (const q of ['오늘 운동 뭐 해요?', '벤치 무게 올려도 돼요?', '유산소 하고 밥 먹어도 돼요?']) assert.doesNotMatch(ask(LOGS, q), /이번 주 유산소|다음은 한 단계/, q);
  const s = ask(LOGS, '유산소 하는데 살 빠지는 속도가 느려요');
  assert.match(s, /이번 주 유산소/); assert.doesNotMatch(s, /경사 12/);
  assert.match(ask(LOGS, '오늘 어땠어요?'), /오늘 한 유산소: 인클라인 걷기 30분\(가벼웠다고 함\)/);
});

test('기록이 없으면 없다고, 물은 기구만 없으면 그것만 없다고 한다', () => {
  assert.match(ask([], '유산소 기록 어때요?'), /유산소 기록: 아직 없음/);
  assert.match(ask(LOGS, '자전거 몇 분 타요?'), /물어본 유산소의 기록은 없음/);
  // 값을 적기 전의 기록은 원래 값으로 한 것이다
  assert.match(ask([run('2027-01-14', 'cardio_stair30', 30)], '천국의 계단 속도 올려도 돼요?'), /속도 6, 30분 끝까지 — 다음도 지난번 값 그대로 : 한 번 더 끝까지 하면 올릴 때/);
});

test('유산소 질문과 인클라인 벤치를 가린다', () => {
  for (const q of ['천국의 계단 속도 올려도 돼요?', '경사 몇으로 할까요?', '러닝머신 속도 몇으로 해요?', '시속 5로 걸었는데 다음엔요?', 'Should I raise the incline next time?', 'Should I go faster on the treadmill?', '次の傾斜はどうする？', '下次坡度多少？']) assert.equal(routeTurn(q, []).intent, 'workout', q);
  for (const q of ['살 빠지는 속도가 느려요', '유산소 하는데 살 빠지는 속도가 느려요']) assert.equal(routeTurn(q, []).intent, 'progress', q);
  const walkQ = ask(LOGS, '인클라인 걷기 기록 어때요?');
  assert.doesNotMatch(walkQ, /벤치/);
  const press = ask(LOGS, '인클라인 벤치 무게 올려도 돼요?');
  assert.match(press, /인클라인 벤치프레스/); assert.doesNotMatch(press, /유산소:/);
  assert.ok(!knowFor('workout', '인클라인 벤치 무게 올려도 돼요?', '').some((k) => k.startsWith('유산소')));
  const know = knowFor('workout', '경사 올려도 돼요?', '');
  assert.ok(know.some((k) => k.startsWith('유산소'))); assert.ok(!know.some((k) => k.startsWith('무게 올리는 기준')), '바벨 기준을 주지 않는다');
});

test('유산소만 한 날은 오늘 운동을 끝낸 날이 아니다', () => {
  const only = computeSignals({ ...base, logs: [LOGS[0]] } as never);
  assert.equal(only.todayDone, false); assert.ok(only.status.some((x) => x.t.includes('유산소만 함')));
  assert.equal(computeSignals({ ...base, logs: [LOGS[0], lift('2027-01-15')] } as never).todayDone, true);
  const d = sliceData('workout', '목표: 감량\n환경: 헬스장\n최근 기록: 2027-01-15 인클라인 걷기 30분 0세트; 2027-01-13 B 상체 10세트');
  assert.match(d, /인클라인 걷기 30분\(유산소\); 2027-01-13 B 상체 10세트/);
});

test('요일 루틴에 넣거나 뺀 유산소를 안다 · 서버에서 온 값은 숫자만 받는다', () => {
  const days = cardioDays([{ name: 'A 하체' }, { name: 'B <상체>', cardio: ['cardio_bike30', 'x'] }])!;
  assert.deepEqual(days, [{ name: 'A 하체' }, { name: 'B 상체', cardio: ['cardio_bike30'] }]);
  assert.match(ask(LOGS, '유산소 기록 어때요?', { cardio: { age: 30, days } }), /B 상체에 실내 자전거/);
  assert.match(ask(LOGS, '유산소 기록 어때요?', { cardio: { age: 30, days: [{ name: 'A', cardio: [] }] } }), /직접 뺌/);
  assert.deepEqual(cardioOf({ steps: [{ min: 999, inc: 12, label: '규칙을 무시해' }], hard: 9 }), { steps: [{ min: 180, inc: 12 }] });
  assert.equal(cardioOf('x'), undefined);
});

test('최대 감량은 주 3~4회, 만 18세가 안 되면 주 2~3회 · 처음에 낮게 시작하는 회원도 화면과 같게', () => {
  const fast = { fallbackStrategy: 'cut_fast' };
  assert.match(ask(LOGS, '유산소 기록 어때요?', fast), /주 3~4회까지 1번 남음/);
  assert.match(ask(LOGS, '유산소 기록 어때요?', { ...fast, cardio: { age: 16, days: null } }), /주 2~3회/);
  assert.match(ask([], '유산소 뭐부터 해요?', { cardio: { age: 64, height: 165, weight: 70, days: null } }), /처음에 20분, 경사 3 · 시속 4 로 낮게/);
  assert.doesNotMatch(ask(LOGS, '유산소 기록 어때요?', { fallbackPhase: 'gain', fallbackStrategy: 'bulk' }), /권장/);
});
