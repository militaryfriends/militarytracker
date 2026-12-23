/**
 * 12/22 실기기 r04 에서 나온 두 가지.
 * 1) 맨몸 홈트 보충 종목이 그날 이미 있는 같은 동작을 또 넣었다(다이아몬드 푸시업 + 다이아몬드 푸시업 (삼두)).
 * 2) 인바디를 골랐는데 안 보이는 예전 허리 칸이 키와 안 맞아 '고쳤어요'가 아무 안내 없이 안 눌렸다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalPlan } from '../planner';
import { hasSimilar } from '../planAddons';
import { validateBodyDraft } from '../../components/onboard/draftInput';
import type { UserProfile } from '../../types';

const base: UserProfile = { sex: 'male', age: '49', height: '163', weight: '84.6', goal: 'cut', env: 'home', days: 3, level: 2, food: 'self', allergy: '', equip: [] };

test('홈 맨몸 — 하루에 같은 동작 두 번 없음', () => {
  for (const days of [2, 3, 4, 5, 6] as const) for (const level of [1, 2, 3] as const) for (const goal of ['cut', 'muscle', 'habit'] as const)
    for (const focus of [undefined, ['shoulders'], ['abs'], ['legs', 'abs', 'arms']] as const) for (const seed of [undefined, 7]) {
      const p: UserProfile = { ...base, days, level, goal, ...(focus ? { focus: [...focus] } : {}) };
      for (const d of buildLocalPlan(p, seed).days) {
        d.ids.forEach((id, i) => assert.ok(!hasSimilar(d.ids.slice(0, i), id), `주${days} Lv${level} ${goal} ${focus ?? ''} ${d.name}: ${d.ids.join(',')}`));
      }
    }
});

test('인바디를 고르면 남아 있는 허리 값으로 막지 않는다', () => {
  const inbody = { on: true, bf: '30', smm: '30', date: '' };
  const d = { profile: { ...base, height: '190' }, waist: '40', inbody };
  assert.equal(validateBodyDraft(d).waist, undefined);
  // 허리로 재면 그대로 막는다
  assert.ok(validateBodyDraft({ ...d, inbody: { ...inbody, on: false } }).waist);
});
