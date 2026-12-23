import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalPlan, easyOf } from '../planner';
import { exById } from '../../data/exercises';
import { canDo, kitOf } from '../../data/equipment';
import { splitTemplates } from '../../data/planTemplates';
import type { UserProfile } from '../../types';

const base: UserProfile = { sex: 'male', age: '28', height: '175', weight: '70', goal: 'muscle', env: 'gym', days: 3, level: 2, food: 'self', allergy: '' };

test('주 1일 · 주 7일 루틴이 그 일수만큼 나온다', () => {
  for (const env of ['gym', 'home'] as const) for (const lv of [1, 2, 3] as const) {
    const p1 = buildLocalPlan({ ...base, env, level: lv, days: 1, equip: env === 'home' ? ['db', 'band', 'bar', 'bench'] : undefined });
    assert.equal(p1.days.length, 1, `${env} lv${lv} 1일`);
    assert.ok(p1.days[0].ids.length >= 4);
    const p7 = buildLocalPlan({ ...base, env, level: lv, days: 7, equip: env === 'home' ? ['db', 'band', 'bar', 'bench'] : undefined });
    assert.equal(p7.days.length, 7, `${env} lv${lv} 7일`);
  }
});

test('템플릿의 모든 종목 id 가 종목표에 있다', () => {
  for (const env of ['gym', 'home'] as const) for (const d of [1, 2, 3, 4, 5, 6, 7])
    for (const t of splitTemplates(env, d, 2)) for (const sl of t.slots)
      for (const id of [...sl.opts, ...(sl.beginner ?? []), ...(sl.easy ?? [])]) assert.ok(exById(id), `${t.id}: ${id}`);
});

test('입문 여성 · 맨몸 홈트 — 첫 푸시 종목은 무릎 푸시업, 백익스텐션 없음, 못 하는 기구 종목 없음', () => {
  const p: UserProfile = { ...base, sex: 'female', height: '160', weight: '63', env: 'home', level: 1, equip: [] };
  assert.ok(easyOf(p));
  for (const days of [1, 2, 3, 4, 5, 6, 7] as const) {
    const plan = buildLocalPlan({ ...p, days });
    const ids = plan.days.flatMap((d) => d.ids);
    assert.ok(!ids.includes('backext'), `주 ${days}일 backext`);
    assert.ok(!ids.includes('pushup') && !ids.includes('widepushup'), `주 ${days}일 일반 푸시업`);
    assert.ok(ids.includes('kneepushup'), `주 ${days}일 무릎 푸시업`);
    for (const id of ids) {
      assert.ok(exById(id)?.pl.includes('home'), `주 ${days}일 ${id} 장소`);
      assert.ok(canDo(id, kitOf(p)), `주 ${days}일 ${id} 기구`);
    }
  }
});

test('쉬운 대체는 입문 여성 · 입문 BMI 27 이상만', () => {
  assert.ok(!easyOf(base));
  assert.ok(!easyOf({ ...base, level: 1 }));
  assert.ok(easyOf({ ...base, level: 1, weight: '90' }));
  assert.ok(!easyOf({ ...base, sex: 'female', level: 2 }));
  const plan = buildLocalPlan({ ...base, env: 'home', level: 1, equip: [] });
  assert.ok(!plan.days.flatMap((d) => d.ids).includes('kneepushup'));
});
