/* i18n-skip-file */
/** 집에 기구가 하나도 없는 사람의 루틴(2027-01-02 대표 "기구가 아예 없다고 누르면 맞는 종목으로 되나? 온보딩과 AI 구성 둘 다") */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_EX, exById } from '../../data/exercises';
import { canDo, kitOf } from '../../data/equipment';
import type { Plan, UserProfile } from '../../types';
import { autoOn } from './autoOn';
import { buildLocalPlan, conformToTemplates, planFromAI, templateSlots } from '../planner';

const person = (o: Partial<UserProfile>): UserProfile => ({ sex: 'male', age: '24', height: '175', weight: '73', goal: 'muscle', env: 'home', equip: [], days: 3, level: 2, food: 'family', allergy: '', ...o }) as UserProfile;

test('맨몸만 — 정석도 AI 구성도 기구가 필요한 종목이 없고, 날 수 · 하루 종목 수가 모자라지 않고, 등이 빠지지 않는다', () => {
  for (const goal of ['muscle', 'cut', 'habit'] as const) for (const level of [1, 2, 3] as const) for (const days of [1, 2, 3, 4, 5, 6, 7] as const) for (const sex of ['male', 'female'] as const) {
    const p = person({ goal, level, days, sex }), kit = kitOf(p), tag = `${goal} 레벨${level} 주${days} ${sex}`;
    const slots = templateSlots(p, () => 0.5);
    assert.ok(slots.every((d) => d.slots.flat().every((id) => canDo(id, kit))), `${tag} AI 에 보내는 후보`);
    const last = { days: slots.map((d, i) => ({ id: `d${i}`, name: d.name, focus: d.focus, ids: d.slots.map((c) => c[c.length - 1]) })), reason: 'x' };
    // AI 가 목록에 없는 헬스장 종목을 섞어 보내도
    const wild = { ...last, days: last.days.map((d) => ({ ...d, ids: [...ALL_EX.slice(0, 12).map((e) => e.id), ...d.ids] })) };
    const plans: [string, Plan | null][] = [['정석', buildLocalPlan(p)], ['AI', planFromAI(last, p)], ['엉뚱한 AI', planFromAI(wild, p)]];
    for (const [who, raw] of plans) {
      const plan = who === '정석' ? raw! : conformToTemplates(raw!, p);
      assert.equal(plan.days.length, days, `${tag} ${who} 날 수`);
      for (const d of plan.days) {
        assert.ok(d.ids.length >= (goal === 'habit' ? 3 : 4), `${tag} ${who} ${d.name} ${d.ids.length}종목`);
        for (const id of d.ids) assert.ok(canDo(id, kit) && exById(id)!.eq.includes('bw'), `${tag} ${who} ${id}`);
      }
    }
  }
});

test('맨몸만 — 영상이 올라온 등 종목이 있으면 홈 풀 날에 등이 들어간다', () => {
  autoOn(['superman']);
  try {
    for (const days of [1, 2, 3, 5, 6] as const) assert.ok(buildLocalPlan(person({ days })).days.some((d) => d.ids.some((id) => exById(id)?.part === 'back')), `주${days}`);
  } finally { autoOn([]); }
});
