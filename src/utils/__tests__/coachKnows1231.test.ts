/** 코치가 앱에 있는 숫자를 안다 · 습관으로 바꾸면 감량 칼로리가 남지 않는다(12/31, 가상 인물 5 · 6번) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSignals, statusFor } from '../../../functions/src/coach/signals';
import { calcBodyStats } from '../body';

const now = Date.parse('2027-01-15T18:00:00+09:00');
const log = (date: string, sets: { w: number; r: number }[]) => ({ date, exercises: [{ id: 'bench', best: sets[0], sets }] });
const sig = computeSignals({ now, today: '2027-01-15', fallbackPhase: 'cut', logs: [log('2027-01-02', [{ w: 110, r: 5 }, { w: 112.5, r: 5 }]), log('2027-01-08', [{ w: 110, r: 6 }])], weights: [], checkins: [], exNames: { bench: '벤치프레스' }, targetDays: 5, project: null } as never);

test('최고 기록과 추정 1RM 은 물을 때만, 화면과 같은 식으로', () => {
  const s = statusFor('workout', sig, null, '내 벤치 최고 기록 알아요?').join('\n');
  assert.match(s, /벤치프레스 110kg × 6회\(1\/8, 추정 1RM 132kg\)/); assert.match(s, /이번 달 운동: 2번/);
  assert.match(statusFor('general', sig, null, '1RM 계산해 줘').join('\n'), /132kg/);
  assert.doesNotMatch(statusFor('workout', sig, null, '오늘 뭐 해요?').join('\n'), /추정 1RM/);
});

test('운동 질문이라도 오늘 먹은 것을 말하면 오늘 합계를 준다', () => {
  const r = { ...sig!, status: [...sig!.status, { g: 'diet_today' as const, t: '오늘 먹은 것 997kcal' }] };
  assert.match(statusFor('workout', r, null, '오늘 먹은 거 어때요? 이따 하체 운동하는데 탄수 더 넣어야 돼요?').join(), /997/);
  assert.match(statusFor('progress', r, null, '오늘 총 몇 kcal예요?').join(), /997/);
  assert.doesNotMatch(statusFor('workout', r, null, '오늘 하체 뭐 해요?').join(), /997/);
});

test('습관 만들기를 고르면 옛 감량 방식이 남아 있어도 유지 칼로리다', () => {
  const p = { sex: 'female', age: '38', height: '158', weight: '82', days: 3, env: 'home', level: 'beginner', allergy: '' };
  const habit = calcBodyStats({ ...p, goal: 'habit' } as never)!; const left = calcBodyStats({ ...p, goal: 'habit', strategy: 'cut_fast' } as never)!;
  assert.equal(left.kcal, habit.kcal); assert.ok(left.kcal > calcBodyStats({ ...p, goal: 'cut', strategy: 'cut_fast' } as never)!.kcal);
});
