/**
 * 12/21 전수 테스트(경우의 수 매트릭스)에서 나온 실패 입력을 그대로 사례로 — 숫자 읽기 · 플랜 가장자리 조합 · 식사 가이드.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNum, validateField } from '../body';
import { buildLocalPlan } from '../planner';
import { exById } from '../../data/exercises';
import { mealBudget, guideBrand, guideSets, toItem } from '../eatGuide';
import EAT from '../../data/eatGuide.json';
import type { UserProfile } from '../../types';

test('숫자 칸 — 10진 표기만 숫자로 읽는다(0x48 이 72 로 통과하던 것)', () => {
  for (const v of ['0x48', '1e2', '0b11', 'Infinity', '7 2', '72kg']) assert.ok(Number.isNaN(parseNum(v)), v);
  assert.equal(parseNum('72'), 72);
  assert.equal(parseNum(' 72.5 '), 72.5);
  assert.equal(parseNum('72,5'), 72.5);
  assert.equal(parseNum('.5'), 0.5);
  assert.equal(parseNum(''), 0); // 빈 칸은 예전처럼 0
  assert.equal(parseNum(72), 72);
  assert.ok(validateField('age', '0x48'));
  assert.ok(validateField('weight', '0x48'));
  assert.equal(validateField('weight', '72'), null);
});

const base: UserProfile = { sex: 'male', age: '30', height: '175', weight: '75', goal: 'cut', env: 'gym', days: 5, level: 1, food: 'self', allergy: '', equip: [] };

test('헬스장 + 맨몸만 — 요청한 일수 · 하루 최소 종목 · 입문에게 상급 종목 없음', () => {
  for (const days of [2, 3, 4, 5, 6] as const) for (const level of [1, 2, 3] as const) for (const goal of ['cut', 'muscle', 'habit'] as const)
    for (const focus of [undefined, ['abs'], ['legs', 'abs', 'arms']] as const) for (const seed of [undefined, 7]) {
      const p: UserProfile = { ...base, days, level, goal, ...(focus ? { focus: [...focus] } : {}) };
      const plan = buildLocalPlan(p, seed);
      const tag = `주${days} Lv${level} ${goal} ${focus ?? ''} ${seed ?? ''}`;
      assert.equal(plan.days.length, days, tag);
      for (const d of plan.days) {
        assert.ok(d.ids.length >= (goal === 'habit' ? 3 : 4), `${tag} ${d.name} ${d.ids.join(',')}`);
        assert.equal(new Set(d.ids).size, d.ids.length, tag);
        if (level === 1) for (const id of d.ids) assert.notEqual(exById(id)!.lv, 3, `${tag} ${id}`);
      }
    }
  // 테스터 예: 주 2일 입문 감량 — 상체가 딥스 · 풀업 2개뿐이었다
  const up = buildLocalPlan({ ...base, days: 2 }).days[0];
  // 1/2: 입문자에게 풀업 대신 인버티드 로우
  assert.deepEqual(up.ids.slice(0, 2), ['dipschest', 'invertedrow']);
  assert.ok(up.ids.length >= 4);
});

test('입문 + 복부 집중 + 케이블 없는 헬스장 — 행잉 레그레이즈(lv3) 대신 쉬운 종목', () => {
  const ids = buildLocalPlan({ ...base, days: 2, focus: ['abs'] }).days.flatMap((d) => d.ids);
  assert.ok(!ids.includes('hanginglegraise'));
  const lv2 = buildLocalPlan({ ...base, days: 2, level: 2, focus: ['abs'] }).days.flatMap((d) => d.ids);
  assert.ok(lv2.includes('hanginglegraise')); // 레벨 2 이상은 그대로
});

test('기구를 다 가진 헬스장 루틴은 그대로(채우기는 모자란 날에만)', () => {
  const full = buildLocalPlan({ ...base, equip: undefined, days: 5, level: 2, goal: 'muscle' });
  assert.equal(full.days[0].ids[0], 'bench');
  assert.ok(full.days.every((d) => !d.name.includes('맨몸')));
});

const data = EAT as any;
const brands = data.brands.map((b: any) => ({ n: b.n, c: b.c, items: b.i.map(toItem) }));
const brandOf = (n: string) => brands.find((b: any) => b.n === n);

test('식사 가이드 — 감량 아침 300kcal: 기준 안 메뉴가 있으면 그것만, 없으면 가장 가벼운 하나만', () => {
  const b = mealBudget(1200, 110, '아침', 0, 'cut');
  assert.equal(b.kcal, 300);
  for (const br of brands) {
    const g = guideBrand(br, b, 'cut');
    const over = g.picks.filter((c) => c.over > 0);
    if (over.length) assert.equal(g.picks.length, 1, `${br.n}: 넘는 조합은 기준 안 후보가 없을 때 하나만`);
  }
  const pb = guideBrand(brandOf('파리바게뜨'), b, 'cut');
  assert.ok(!pb.picks.some((c) => c.parts.some((x) => x.it.n === '마늘토스트')), '마늘토스트(505kcal) 권하지 않음');
});

test("식사 가이드 — '기준보다 n kcal 많아요'가 붙는 카드에 '기준 안' 꼬리표를 같이 달지 않는다", () => {
  let seen = 0;
  for (const goal of ['cut', 'keep', 'gain'] as const) for (const day of [1200, 2000, 2800]) {
    const b = mealBudget(day, 120, '점심', 0, goal);
    for (const br of brands) for (const c of guideBrand(br, b, goal).picks) {
      if (c.over > 0) seen += 1;
      assert.ok(!(c.tag === 'fit' && c.over > 0), `${br.n} ${goal} ${day}: ${c.kcal}kcal`);
    }
  }
  assert.ok(seen > 0, '기준을 넘는 카드가 하나는 있어야 이 시험이 뜻이 있다');
});

test('식사 가이드 — 나눠 먹는 양: 한 조각도 기준 35% 넘게 넘으면 빼고, 남기면 over 로 알린다', () => {
  const b = mealBudget(1200, 110, '아침', 0, 'cut');
  for (const br of brands) {
    const g = guideBrand(br, b, 'cut');
    for (const s of g.shares) if (s.kcal > b.kcal * 1.35) {
      assert.equal(g.shares.length, 1, br.n);
      assert.equal(g.picks.length, 0, br.n);
      assert.equal(s.over, s.kcal - b.kcal, br.n);
    }
  }
});

test('식사 가이드 — 감량 세트: 10% 넘게 넘는 조합(닭가슴살 현미밥 430 / 300)은 빼고, 다 넘으면 가장 덜 넘는 하나만', () => {
  const b = mealBudget(1200, 110, '아침', 0, 'cut');
  for (const kind of ['home', 'solo', 'cvs'] as const) {
    const sets = guideSets(data.sets[kind], data.staples, b, 'cut');
    const big = sets.filter((c) => c.over > b.kcal * 0.1);
    if (big.length) assert.equal(sets.length, 1, kind);
    assert.ok(!sets.some((c) => c.title === '닭가슴살 현미밥' && c.kcal > 330), kind);
  }
  // 유지 · 증량은 예전 그대로(빼지 않는다)
  const keep = mealBudget(2000, 130, '점심', 0, 'keep');
  assert.equal(guideSets(data.sets.home, data.staples, keep, 'keep').length, data.sets.home.length);
});
