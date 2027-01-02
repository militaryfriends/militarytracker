/* i18n-skip-file */
/**
 * 1/2 회원 의견 세 가지
 *  · 세트 수를 직접 정하고 싶다 → PlanDay.sets
 *  · 헬스장에 있는 기구만 골라 루틴이 만들어지면 좋겠다 → 종목에서 바로 '이 기구가 없어요'(utils/noGear.ts)
 *  · 군인이라 식단 조절이 안 된다 → 부대 급식(utils/messPlan.ts)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { textMeal } from '../../../functions/src/photoMeal';
import { canDo, gymGear, kitOf, NO_RACK } from '../../data/equipment';
import { ALL_EX, exById } from '../../data/exercises';
import { ROUTINES } from '../../data/routines';
import type { Plan, UserProfile } from '../../types';
import { applyKit, undoKit } from '../coachKit';
import { splitFoods } from '../mealText';
import { messDiet, pickMess, PORTIONS, PX_ITEMS } from '../messPlan';
import { avoidOf } from '../myPlan';
import { fitRoutine, gearNow, gearUnits, swapsOf, swapsTo, withoutGear } from '../noGear';
import { addEx, dropEx, emptyDraft, ownPlan, readDraft, setSets } from '../ownRoutine';
import { removeExercise } from '../planAddons';
import { checkPlan } from '../planCheck';
import { moveInDay, setDaySets, swapInDay } from '../planEdit';
import { buildLocalPlan, planFromRoutine } from '../planner';
import { prescription, sessionMinutes } from '../prescription';
import { baseItems, dayMinutes, fitCtx, fitToday } from '../todayFit';

(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const read = (p: string) => readFileSync(p, 'utf8');
const P: UserProfile = { sex: 'male', age: '25', height: '175', weight: '70', goal: 'muscle', env: 'gym', days: 3, level: 2, food: 'self', allergy: '', equip: ['bb', 'db', 'mc', 'cb', 'sm'] };
const plan = (ids: string[], sets?: Record<string, number>): Plan => ({ days: [{ id: 'a', name: '가슴 데이', focus: '가슴', ids, ...(sets ? { sets } : {}) }], planSrc: 'LOCAL', planReason: '' });
const e = (id: string) => exById(id)!;

// ─── 세트 수 ────────────────────────────────────────────────────────────────
test('정한 세트 수가 계획 · 시간 · 점검 · 오늘 목록에 모두 같은 수로 나온다', () => {
  const base = prescription(e('bench'), 2).sets;
  const p = setDaySets(plan(['bench', 'latraise']), 0, 'bench', base + 2, base);
  assert.deepEqual(p.days[0].sets, { bench: base + 2 });
  const d = p.days[0];
  assert.equal(prescription(e('bench'), 2, d.sets).sets, base + 2);
  assert.equal(prescription(e('bench'), 2, d.sets).reps, e('bench').r);
  assert.deepEqual(baseItems(d.ids, 2, d.sets).map((x) => x.sets), [base + 2, prescription(e('latraise'), 2).sets]);
  const exs = d.ids.map(e);
  assert.ok(sessionMinutes(exs, 2, undefined, { bench: 10 }) > sessionMinutes(exs, 2));
  assert.ok(dayMinutes(d.ids, 2, undefined, { bench: 10 }) > dayMinutes(d.ids, 2));
  assert.equal(checkPlan(p, 2).days[0].sets, checkPlan(plan(['bench', 'latraise']), 2).days[0].sets + 2);
});

test('앱이 정한 수로 돌아가면 적어 둔 것을 지우고, 1~10 밖은 묶고, 이상한 값은 무시한다', () => {
  const base = prescription(e('bench'), 2).sets;
  const p = setDaySets(plan(['bench']), 0, 'bench', base + 1, base);
  const back = setDaySets(p, 0, 'bench', base, base);
  assert.ok(!('sets' in back.days[0]), 'Firestore 는 undefined 를 받지 않는다 — 열쇠째 없어야 한다');
  assert.equal(setDaySets(p, 0, 'bench', 99, base).days[0].sets!.bench, 10);
  assert.equal(setDaySets(p, 0, 'bench', 0, base).days[0].sets!.bench, 1);
  assert.equal(setDaySets(p, 0, 'squat', 5, 3), p);
  assert.equal(setDaySets(p, 3, 'bench', 5, 3), p);
  for (const bad of [0, -2, NaN, '5', null]) assert.equal(prescription(e('bench'), 2, { bench: bad as number }).sets, base);
});

test('바꾸면 따라가고, 빼면 지워지고, 순서를 바꿔도 남는다', () => {
  const p = plan(['bench', 'latraise', 'pushdown'], { bench: 6, pushdown: 2 });
  assert.deepEqual(swapInDay(p, 0, 'bench', 'dbbench').days[0].sets, { dbbench: 6, pushdown: 2 });
  assert.deepEqual(swapInDay(p, 0, 'latraise', 'cablelatraise').days[0].sets, p.days[0].sets);
  assert.deepEqual(removeExercise(p, 0, 0).days[0].sets, { pushdown: 2 });
  assert.ok(!('sets' in removeExercise(plan(['bench', 'latraise'], { bench: 6 }), 0, 0).days[0]));
  assert.deepEqual(moveInDay(p, 0, 0, 1).days[0].sets, p.days[0].sets);
});

test('아픈 곳 때문에 바뀐 종목도 정한 세트 수로 하고, 가볍게 하면 거기서 줄인다', () => {
  const ctx = fitCtx(P);
  const r = fitToday(baseItems(['bench', 'latraise', 'pushdown', 'cablefly'], 2, { bench: 7 }), ctx, { pain: ['shoulder'] });
  const to = r.items.find((x) => x.from === 'bench');
  if (to) assert.equal(to.sets, 7);
  const light = fitToday(baseItems(['bench', 'latraise', 'pushdown'], 2, { bench: 7 }), ctx, { pain: [], light: true });
  assert.equal(light.items[0].sets, 6);
});

test('직접 만들기에도 세트 수가 남고, 저장했다 읽어도 그대로다', () => {
  let d = addEx(addEx(emptyDraft(1), 0, 'bench'), 0, 'latraise');
  d = setSets(d, 0, 'bench', 6, 4);
  assert.deepEqual(readDraft(JSON.stringify(d))!.days[0], { name: '', ids: ['bench', 'latraise'], sets: { bench: 6 } });
  assert.deepEqual(ownPlan(d)!.days[0].sets, { bench: 6 });
  assert.ok(!('sets' in setSets(d, 0, 'bench', 4, 4).days[0]));
  assert.ok(!('sets' in dropEx(d, 0, 'bench').days[0]));
  // 전에 쓰던 것(세트 수가 없던 때) · 깨진 것
  assert.deepEqual(readDraft('{"n":1,"days":[{"name":"","ids":["bench"],"sets":{"bench":"x","squat":3}}]}')!.days[0], { name: '', ids: ['bench'] });
});

test('화면: 세트 수를 정하는 곳이 편집 · 직접 만들기 · 종목 화면에 있고, 운동 중에는 다음에도 쓸지 묻는다', () => {
  assert.match(read('app/tabs/plan.tsx'), /<SetStepper n=\{rx\.sets\}/);
  assert.match(read('app/routine/new.tsx'), /<SetStepper n=\{prescription\(e, lv, x\.sets\)\.sets\}/);
  assert.match(read('app/exercise/[exerciseId].tsx'), /<InMyPlan exId=\{e\.id\} \/>/);
  const ses = read('src/components/SessionPlayer.tsx');
  assert.match(ses, /다음에도 \{n\}세트로/);
  assert.match(ses, /const rx = e \? prescription\(e, lv, daySets\(inPlan\)\) : null;/);
  assert.match(read('src/stores/appStore.ts'), /prescription\(ex, lv, daySets\(day\)\)\.sets/);
});

// ─── 없는 기구 ──────────────────────────────────────────────────────────────
test('종목에 꼭 필요한 기구만 묻는다', () => {
  assert.deepEqual(gearUnits('backsquat', P), ['rack', 'bb']);
  assert.deepEqual(gearUnits('legpress', P), ['mc.legpress']);
  assert.deepEqual(gearUnits('bench', P), ['bb']);
  assert.deepEqual(gearUnits('pushup', P), []);
  // 여러 기계를 한 이름으로 묶은 '그 밖의 머신'은 하나가 없다고 다 지우지 않는다
  assert.ok(!ALL_EX.some((x) => gearUnits(x.id, P).includes('mc.etc' as never)));
  // 고른 적이 없는 사람도 같다
  assert.deepEqual(gearUnits('legpress', { env: 'gym' }), ['mc.legpress']);
  assert.deepEqual(gearUnits('pullup', { env: 'home', equip: ['bar'] }), ['bar']);
});

test('그 기구만 빠지고 나머지는 그대로다', () => {
  const no = withoutGear(P, 'mc.legpress');
  assert.ok(!canDo('legpress', kitOf({ env: 'gym', equip: no })) && canDo('legext', kitOf({ env: 'gym', equip: no })) && canDo('pecdeck', kitOf({ env: 'gym', equip: no })));
  const rack = withoutGear(P, 'rack');
  assert.ok(rack.includes(NO_RACK) && !canDo('backsquat', kitOf({ env: 'gym', equip: rack })) && canDo('bench', kitOf({ env: 'gym', equip: rack })));
  assert.ok(!withoutGear({ env: 'gym', equip: ['bb', 'db', NO_RACK] }, 'bb').includes(NO_RACK));
  assert.deepEqual(gearNow({ env: 'gym' }), ['bb', 'db', 'mc', 'cb', 'sm']);
});

test('모든 종목 × 그 기구 없음 — 바뀐 루틴에 못 하는 종목이 없고, 되돌리면 그대로다', () => {
  let n = 0;
  for (const days of [3, 5] as const) for (const level of [1, 2, 3] as const) {
    const p: UserProfile = { ...P, days, level };
    const base = buildLocalPlan(p);
    for (const id of new Set(base.days.flatMap((d) => d.ids))) for (const u of gearUnits(id, p)) {
      const equip = withoutGear(p, u);
      const list = swapsTo(base, p, equip, []);
      assert.ok(list.some((x) => x.from === id), `${id} · ${u}`);
      const { plan: next, days: put } = applyKit(base, list);
      const kit = kitOf({ env: 'gym', equip });
      const left = new Set(list.filter((x) => !x.to).map((x) => x.from));
      for (const d of next.days) { assert.equal(new Set(d.ids).size, d.ids.length); for (const x of d.ids) assert.ok(canDo(x, kit) || left.has(x), `${u}: ${x}`); }
      assert.deepEqual(undoKit(next, put).plan.days.map((d) => d.ids), base.days.map((d) => d.ids));
      n++;
    }
  }
  assert.ok(n > 60, String(n));
});

test('기구 이름이 없는 머신은 그 종목만 바꾼다. 정한 세트 수는 그 자리에 남고 되돌려도 돌아온다', () => {
  const p = plan(['hacksquat', 'legext', 'lyinglegcurl'], { hacksquat: 6 });
  const list = swapsOf(p, P, 'hacksquat', []);
  assert.equal(list.length, 1);
  assert.ok(list[0].to && list[0].to !== 'hacksquat');
  const { plan: next, days } = applyKit(p, list);
  assert.equal(next.days[0].sets![list[0].to!], 6);
  assert.deepEqual(undoKit(next, days).plan, p);
});

test('미리 만든 루틴도 내 기구에 맞춰 들어간다 — 모두 있는 헬스장 · 집에서 헬스장 루틴을 고른 사람은 그대로', () => {
  const small: UserProfile = { ...P, equip: ['db', 'cb.lat', 'mc.legpress'] };
  let changed = 0;
  for (const r of ROUTINES.filter((x) => x.kind !== 'focus' && x.place.includes('gym'))) {
    const made = planFromRoutine(r.id)!;
    assert.equal(fitRoutine(made, P, r.place).plan, made);
    assert.equal(fitRoutine(made, null, r.place).plan, made);
    if (!r.place.includes('home')) assert.equal(fitRoutine(made, { ...P, env: 'home', equip: [] }, r.place).plan, made);
    const { plan: next, swapped, dropped } = fitRoutine(made, small, r.place);
    const kit = kitOf(small);
    next.days.forEach((d, i) => {
      const bad = d.ids.filter((id) => !canDo(id, kit));
      // 대신할 것이 없는데 세 종목뿐이라 남긴 날만 예외
      assert.ok(!bad.length || d.ids.length <= 3, `${r.id} ${d.name}: ${bad.join()}`);
      assert.ok(d.ids.length >= Math.min(3, made.days[i].ids.length));
    });
    if (swapped || dropped) changed++;
  }
  assert.ok(changed > 3, String(changed));
  assert.ok(gymGear(small).length > 0);
});

test('화면: 못 하는 종목을 만난 자리마다 길이 있다', () => {
  assert.match(read('app/exercise/[exerciseId].tsx'), /<NoGearLine /);
  assert.match(read('app/tabs/plan.tsx'), /canSayNoGear\(id\) \? \[\{ text: '이 기구가 없어요'/);
  assert.match(read('src/components/SessionPlayer.tsx'), /onNoGear=\{picker === 'swap'/);
  assert.match(read('app/profile/settings.tsx'), /\/profile\/edit\?at=equip/);
  assert.match(read('app/routine/[routineId]/index.tsx'), /fitRoutine\(made, me, routine\.place/);
});

// ─── 부대 급식 ──────────────────────────────────────────────────────────────
test('적힌 숫자 = 기록되는 숫자 — 서버 음식표로 다시 재도 같다', () => {
  for (const f of [...PORTIONS, ...PX_ITEMS]) {
    const got = textMeal([f.m]);
    assert.equal(got.length, 1, f.m);
    assert.deepEqual([Math.round(got[0].kcal), Math.round(got[0].p)], [f.kcal, f.p], f.m);
  }
  for (const [kcal, protein] of [[1800, 120], [2200, 140], [2600, 150], [3000, 130], [3600, 160]]) {
    for (const m of messDiet(kcal, protein).meals) {
      const got = textMeal(splitFoods(m.m));
      const k = got.reduce((a, x) => a + x.kcal, 0);
      assert.ok(!got.some((x) => x.miss), m.m);
      assert.ok(m.k.includes(`${Math.round(k).toLocaleString('en-US')}kcal`), `${m.m}: ${m.k} · ${k}`);
    }
  }
});

test('하루 목표에 가깝게 — 1,950 ~ 3,600kcal 은 6% 안, 세 끼는 한 단계 안에서, 사는 것은 넷까지', () => {
  for (let kcal = 1950; kcal <= 3600; kcal += 50) for (const protein of [110, 140, 160]) {
    const r = pickMess(kcal, protein);
    if (protein <= 140) assert.ok(Math.abs(r.kcal - kcal) / kcal <= 0.06, `${kcal}/${protein} → ${r.kcal}`);
    assert.ok(r.p >= protein * 0.83, `${kcal}/${protein} → 단백질 ${r.p}`);
    assert.ok(Math.max(...r.eat) - Math.min(...r.eat) <= 1);
    assert.ok(r.px.length <= 4);
  }
});

test('못 먹는 음식은 PX 에서 권하지 않고, 부대 급식이 목표보다 크게 많으면 그렇게 말한다', () => {
  for (const [no, re] of [['유제품', /프로틴|우유/], ['견과류', /견과|프로틴바/], ['계란', /훈제란/]] as const) {
    for (const kcal of [2100, 2800, 3600]) assert.ok(!messDiet(kcal, 150, avoidOf(no)).meals.some((m) => re.test(m.m)), no);
  }
  assert.match(messDiet(1500, 100).tip, /1,500kcal 목표와 차이가 있어요/);
  assert.ok(!/차이가 있어요/.test(messDiet(2200, 140).tip));
  assert.match(messDiet(2200, 140).tip, /추정/);
});

test('규칙 · 서버 · 화면이 부대 급식을 안다', () => {
  assert.match(read('firestore.rules'), /p\.food in \['convenience', 'self', 'family', 'out', 'mess'\]/);
  assert.match(read('functions/src/bodyProject.ts'), /mess: '부대 급식'/);
  assert.match(read('functions/src/coach/prompt.ts'), /식사가 '부대 급식'인 회원/);
  assert.match(read('src/components/onboard/basicSteps.tsx'), /label="부대 급식"/);
  assert.match(read('app/profile/edit.tsx'), /'mess', '부대 급식'/);
  // AI 를 부르지 않는다
  assert.match(read('src/services/aiService.ts'), /if \(p\.food === 'mess'\)/);
});
