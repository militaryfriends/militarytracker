/**
 * 12/1 클라이언트 검수 — 온보딩 기구 저장 · 체중 기준 · 근육 많은 몸의 증량 칼로리
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBody } from '../bodyAnalysis';
import { profileFromAnalysis } from '../../components/body/format';
import { buildLocalPlan } from '../planner';
import { calcBodyStats, trendWeight } from '../body';
import { canDo, kitOf } from '../../data/equipment';
import type { UserProfile, WeightRecord } from '../../types';

const base = { sex: 'male', age: 30, heightCm: 175, weightKg: 70, level: 2, days: 4, food: 'self' } as const;
const draft = (env: 'gym' | 'home', equip: string[]): UserProfile =>
  ({ sex: 'male', age: '30', height: '175', weight: '70', goal: 'keep', env, days: 4, level: 2, food: 'self', allergy: '', equip } as unknown as UserProfile);

test('온보딩에서 고른 기구가 저장할 프로필에 들어간다 — 홈 덤벨만 · 작은 헬스장', () => {
  for (const [env, equip] of [['home', ['db']], ['home', []], ['gym', ['db', 'mc', 'sm']]] as const) {
    const a = analyzeBody({ ...base, env, waistCm: 80 });
    const prof = profileFromAnalysis(a, draft(env, [...equip]));
    assert.deepEqual(prof.equip, [...equip]);
    const kit = kitOf(prof);
    for (const d of buildLocalPlan(prof).days) for (const id of d.ids) {
      assert.ok(canDo(id, kit), `${env} ${JSON.stringify(equip)}: ${id}`);
    }
  }
});

test('장소가 바뀌면 예전 기구 목록은 버리고 새 장소 기본값', () => {
  const a = analyzeBody({ ...base, env: 'gym', waistCm: 80 });
  assert.deepEqual(profileFromAnalysis(a, draft('home', ['band'])).equip, ['bb', 'db', 'mc', 'cb', 'sm']);
});

test('체중을 새로 넣은 기록(src: profile) 앞의 옛 기록은 추세에서 빠진다', () => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const old: WeightRecord[] = [1, 2, 3, 4, 5].map((n) => ({ userId: 'u', date: day(n), kg: 72 }));
  assert.equal(trendWeight(old), 72);
  assert.equal(trendWeight([{ userId: 'u', date: day(0), kg: 98, src: 'profile' }, ...old]), 98);
});

test('식단 탭 BMI · 유지 칼로리는 하루 목표와 같은 체중으로', () => {
  const p = { ...draft('gym', ['bb']), weight: '56', height: '175' } as UserProfile;
  const day = new Date().toISOString().slice(0, 10);
  const st = calcBodyStats(p, [{ userId: 'u', date: day, kg: 56, src: 'profile' }, { userId: 'u', date: day, kg: 90 }]);
  assert.ok(st);
  assert.equal(st!.bodyType, '마른 체형');
});

test('안전 하한 — 저체중은 감량 카드를 막고, 감량은 BMI 20 아래로 계획하지 않는다(12/2)', () => {
  const thin = analyzeBody({ sex: 'male', age: 22, heightCm: 175, weightKg: 54.2, level: 1, days: 3, env: 'gym', food: 'self' });
  for (const p of thin.projects.filter((x) => x.strategy === 'cut' || x.strategy === 'cut_fast')) {
    assert.equal(p.fit.block, true);
    assert.equal(p.recommended, false);
  }
  const f = analyzeBody({ sex: 'female', age: 28, heightCm: 160, weightKg: 55.8, level: 1, days: 3, env: 'home', food: 'self' });
  for (const p of f.projects) assert.ok(p.end.weightKg / 1.6 ** 2 >= 19.95, `${p.strategy} 끝 BMI ${(p.end.weightKg / 2.56).toFixed(1)}`);
});

test('알레르기 — 기본 식단에서 유제품 · 견과 빼기, 편의점은 편의점 메뉴(12/2)', async () => {
  const { allergyRegex } = await import('../allergy');
  const re = allergyRegex('유제품');
  assert.ok(re && re.test('그릭요거트') && re.test('버터') && re.test('프로틴 음료 1개'));
  assert.equal(allergyRegex('없음'), null);
});

test('허리로 잰 몸의 근육 상한은 서서히 걸린다 — 허리 1cm 에 체지방이 튀지 않는다(12/4)', async () => {
  const { estimateBodyComp } = await import('../bodyComp');
  for (const [sex, heightCm, weightKg] of [['male', 175, 95], ['male', 180, 100], ['female', 162, 78]] as const) {
    let prev: number | null = null;
    for (let waistCm = 70; waistCm <= 120; waistCm++) {
      const bf = estimateBodyComp({ sex, age: 30, heightCm, weightKg, waistCm }).bfPct;
      if (prev !== null) {
        assert.ok(bf >= prev - 1e-9, `${sex} ${weightKg}kg 허리 ${waistCm}: 체지방이 줄었다`);
        assert.ok(bf - prev < 1.6, `${sex} ${weightKg}kg 허리 ${waistCm}: ${prev.toFixed(1)} → ${bf.toFixed(1)}`);
      }
      prev = bf;
    }
  }
});
