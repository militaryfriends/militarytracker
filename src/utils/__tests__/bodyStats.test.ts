import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcBodyStats } from '../body';
import type { BodyProject, UserProfile, WeightRecord } from '../../types';

const today = new Date().toISOString().slice(0, 10);

test('식단 계산 줄: 프로젝트가 있으면 유지 칼로리 · BMI 도 계산 기준 체중으로(체중 기록 추세에 끌려가지 않는다)', () => {
  const profile = {
    sex: 'male', age: '30', height: '175', weight: '98', goal: 'cut', env: 'gym', days: 3, level: 1, food: 'self', allergy: '',
  } as unknown as UserProfile;
  const input = { sex: 'male', age: 30, heightCm: 175, weightKg: 98, days: 3, level: 1, env: 'gym', food: 'self' };
  const project = {
    status: 'active', startedAt: new Date().toISOString(), input, strategy: 'cut_fast', trackOffset: 0,
    track: [{ m: 0, weightKg: 98, bfPct: 32, nffmi: 20, cell: 'F4M3', phase: 'cut' }],
  } as unknown as BodyProject;
  // 옛 체중 기록(71kg)이 남아 있어도
  const weights = [{ date: today, kg: 71, createdAt: new Date().toISOString() }] as unknown as WeightRecord[];
  const st = calcBodyStats(profile, weights, project)!;
  assert.equal(st.weightUsed, 98);
  assert.equal(st.bmi, '32.0');
  // Mifflin 98kg · 175cm · 30세 남 = 1,929 × 1.55
  assert.equal(st.tdee, Math.round((10 * 98 + 6.25 * 175 - 5 * 30 + 5) * 1.55));
  assert.ok(st.kcal < st.tdee);
});

test('온보딩에서 고른 기구는 저장할 프로필에 남고, 장소가 바뀌면 버린다', async () => {
  const { profileFromAnalysis } = await import('../../components/body/format');
  const a = {
    input: { sex: 'male', age: 30, heightCm: 175, weightKg: 70, days: 3, level: 1, env: 'gym', food: 'self' },
    goal: { mode: 'auto' }, comp: { bfPct: 18, nffmi: 19, cell: 'F2M2' },
  } as never;
  const base = { sex: 'male', env: 'gym', equip: ['db', 'bench'], focus: ['어깨'], allergy: '유제품' } as never;
  const p = profileFromAnalysis(a, base, 'cut');
  assert.deepEqual(p.equip, ['db', 'bench']);
  assert.equal(p.allergy, '유제품');
  const moved = profileFromAnalysis(a, { ...(base as object), env: 'home' } as never, 'cut');
  // 장소가 바뀌면 예전 목록은 버리고 새 장소 기본값(헬스장 = 전부) — undefined 로 두면 merge 저장이라 서버에 예전 목록이 남는다
  assert.deepEqual(moved.equip, ['bb', 'db', 'mc', 'cb', 'sm']);
});
