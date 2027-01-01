// 하루 목표 칼로리를 직접 정하기(2027-01-01 의견 "3300칼로리 먹고 싶은데 … 그런 게 없네요")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcBodyStats } from '../body';
import { kcalRange, monthlyChange, ownAt, ownKcalOf } from '../ownKcal';
import { kcalRange as serverRange, ownKcalOf as serverOwn } from '../../../functions/src/engine/ownKcal';
import { gainSurplus, phaseNutrition } from '../projection';
import type { BodyProject, UserProfile } from '../../types';

const P = (o: object = {}) => ({ sex: 'male', age: '22', height: '172', weight: '61', goal: 'muscle', strategy: 'bulk', env: 'gym', days: 4, level: 1, food: 'self', allergy: '', ...o }) as unknown as UserProfile;
const own = (n: number, at: string) => ({ ownKcal: { n, at } });

test('정한 숫자가 목표가 된다 — 단백질은 그대로, 탄수화물 · 지방은 새 칼로리에 맞춰', () => {
  const a = calcBodyStats(P())!;
  const b = calcBodyStats(P(own(3300, 'bulk:gain')))!;
  assert.equal(a.kcalSet.own, false); assert.equal(a.kcal, a.kcalSet.auto);
  assert.equal(b.kcal, 3300); assert.equal(b.kcalSet.own, true); assert.equal(b.kcalSet.auto, a.kcal);
  assert.equal(b.protein, a.protein); assert.equal(b.tdee, a.tdee);
  assert.ok(b.carb > a.carb && b.fat > a.fat);
  assert.ok(Math.abs(b.protein * 4 + b.carb * 4 + b.fat * 9 - 3300) < 10);
});

test('다른 계획에서 정한 숫자는 쓰지 않는다(벌크업에서 정한 3,300 이 감량에 남지 않게)', () => {
  const cut = calcBodyStats(P({ strategy: 'cut', goal: 'cut', ...own(3300, 'bulk:gain') }))!;
  assert.equal(cut.kcalSet.own, false); assert.equal(cut.kcal, cut.kcalSet.auto);
  const habit = calcBodyStats(P({ goal: 'habit', strategy: undefined, ...own(2600, 'none:keep') }))!;
  assert.equal(habit.kcal, 2600);
});

test('프로젝트 중에도 — 단계가 바뀌면 앱 계산으로 돌아간다. 서버 식단도 같은 숫자', () => {
  const input = { sex: 'male', age: 22, heightCm: 172, weightKg: 61, days: 4, level: 1, env: 'gym', food: 'self' };
  const pj = (phase: string) => ({ status: 'active', startedAt: new Date().toISOString(), input, strategy: 'bulk', trackOffset: 0, track: [{ m: 0, weightKg: 61, bfPct: 13, nffmi: 18, cell: 'F1M1', phase }] }) as unknown as BodyProject;
  const st = calcBodyStats(P(own(3300, 'bulk:gain')), [], pj('gain'))!;
  assert.equal(st.kcal, 3300);
  assert.equal(calcBodyStats(P(own(3300, 'bulk:gain')), [], pj('keep'))!.kcalSet.own, false);
  const ctx = { sex: 'male' as const, age: 22, heightCm: 172, weightKg: 61, days: 4, level: 1 as const, nffmi: 18 };
  const n = phaseNutrition('gain', ctx, 'bulk');
  assert.equal(serverOwn({ n: 3300, at: ownAt('bulk', 'gain') }, 'bulk:gain', serverRange(ctx, n)), 3300);
});

test('아래로는 막는다 — 기초대사량 · 1,500/1,200 · 주 1%, 만 18세 미만과 저체중은 앱 계산보다 적게 못 정한다', () => {
  for (const sex of ['male', 'female']) for (const age of ['15', '17', '18', '30', '60']) for (const weight of ['42', '55', '75', '110', '150']) for (const days of [2, 4, 6]) for (const strategy of ['cut_fast', 'cut', 'leanmass', 'bulk']) {
    const p = P({ sex, age, weight, height: sex === 'male' ? '175' : '162', days, strategy, goal: strategy.startsWith('cut') ? 'cut' : 'muscle' });
    const a = calcBodyStats(p)!;
    const low = calcBodyStats({ ...p, ownKcal: { n: 800, at: a.kcalSet.at } })!;
    const who = `${sex} ${age} ${weight} ${days} ${strategy}`;
    assert.equal(low.kcal, a.kcalSet.min, who);
    assert.ok(a.kcalSet.min <= a.kcal && a.kcal <= a.kcalSet.max, who);
    assert.ok(low.kcal >= (sex === 'male' ? 1500 : 1200), who);
    // 한 주에 체중의 1%(반올림 10kcal 여유)보다 빨리 빠지지 않는다
    assert.ok(((a.tdee - low.kcal) * 7) / 7700 <= Number(a.weightUsed) * 0.01 + 0.02, who);
    if (Number(age) < 18 || a.kcalSet.careful) assert.ok(low.kcal >= Math.min(a.kcal, a.tdee) - 10, who);
    assert.ok(calcBodyStats({ ...p, ownKcal: { n: 9000, at: a.kcalSet.at } })!.kcal <= 6000, who);
  }
  const r = { min: 1800, max: 4000, careful: false };
  assert.equal(ownKcalOf({ n: NaN, at: 'a' }, 'a', r), null);
  assert.equal(ownKcalOf(undefined, 'a', r), null);
  assert.equal(ownKcalOf({ n: 3304, at: 'a' }, 'a', r), 3300);
});

test('한 달 변화 — 카드와 같은 상수(벌크업 숫자면 근육과 지방이 반반), 더 올리면 지방 몫이 커진다', () => {
  const c = { sex: 'male' as const, age: 22, heightCm: 172, weightKg: 61, days: 4, level: 1 as const };
  const tdee = phaseNutrition('keep', c).tdee;
  const bulk = monthlyChange(c, tdee, tdee + gainSurplus('male', 1, 'bulk'));
  assert.ok(Math.abs(bulk.kg - 1.44) < 0.05 && Math.abs(bulk.fatKg / bulk.kg - 0.5) < 0.03, JSON.stringify(bulk));
  const more = monthlyChange(c, tdee, 3300);
  assert.ok(more.kg > bulk.kg && more.fatKg / more.kg > 0.6);
  assert.ok(Math.abs(monthlyChange(c, tdee, tdee - 500).kg + 1.98) < 0.02);
  let prev = -99;
  for (let k = tdee - 800; k <= tdee + 1500; k += 10) { const v = monthlyChange(c, tdee, k).kg; assert.ok(v >= prev); prev = v; }
  assert.deepEqual(kcalRange(c, phaseNutrition('gain', c, 'bulk')), serverRange(c, phaseNutrition('gain', c, 'bulk')));
});

test('이어진 곳 — 규칙 · 저장 · 프로젝트 식단 · 코치 · 식단 탭 · 내 정보', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  assert.match(read('firestore.rules'), /'bodyShape', 'equip', 'ownKcal'/);
  assert.match(read('firestore.rules'), /p\.ownKcal\.keys\(\)\.hasOnly\(\['n', 'at'\]\)/);
  // 합쳐 저장이라 되돌리면 서버의 값도 지운다
  assert.match(read('src/services/authService.ts'), /p\.ownKcal \? \{\} : \{ ownKcal: deleteField\(\) \}/);
  assert.match(read('src/services/aiService.ts'), /p\.ownKcal \? \{ ownKcal: p\.ownKcal \} : \{\}/);
  assert.match(read('functions/src/index.ts'), /ownKcalOf\(ownIn\(own\), ownAt\(pj\.strategy, pt\.phase\), kcalRange\(ctx, n\)\)/);
  assert.match(read('app/tabs/diet.tsx'), /onSet=\{\(\) => router\.push\('\/kcal' as never\)\}/);
  assert.match(read('app/profile/edit.tsx'), /touched\.current = false; router\.push\('\/kcal' as never\)/);
  assert.match(read('functions/src/coach/prompt.ts'), /'목표 칼로리 직접 정하기'/);
  assert.doesNotMatch(read('functions/src/coach/prompt.ts'), /숫자를 직접 넣는 칸은 없고/);
});
