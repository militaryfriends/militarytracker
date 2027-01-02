/** 내 루틴 점검(2027-01-01) : 세는 법 · 결론 · 추천 종목 · 코치에게 적어 줄 글 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { exById, PART_ORDER, type Part } from '../../data/exercises';
import { kitOf } from '../../data/equipment';
import { hurts } from '../../data/joints';
import { ROUTINES } from '../../data/routines';
import type { Plan, UserProfile } from '../../types';
import { applyAsk, askedRoutine } from '../coachHearPlan';
import { ownWords } from '../mealsAsk';
import { addExercise } from '../planAddons';
import { checkPlan, checkWords, dayToAdd, ENOUGH, fmtSets, MAIN_PARTS, partsToAdd, picksFor, planAsk, reachOf } from '../planCheck';
import { buildLocalPlan, templateSlots } from '../planner';
import { prescription, sessionMinutes } from '../prescription';
import { fitCtx } from '../todayFit';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const plan = (...days: string[][]): Plan => ({ planSrc: 'LOCAL', planReason: '', days: days.map((ids, i) => ({ id: `d${i}`, name: `${i + 1}일`, focus: '', ids })) });
const of = (c: ReturnType<typeof checkPlan>, p: Part) => c.parts.find((r) => r.part === p)!;
const who = (env: 'gym' | 'home', days: number, level: 1 | 2 | 3): UserProfile =>
  ({ sex: 'male', age: '24', height: '175', weight: '72', goal: 'muscle', env, days, level, food: 'family', allergy: '' }) as unknown as UserProfile;

test('세는 법: 직접 하는 세트는 1, 함께 쓰는 근육은 0.5', () => {
  const c = checkPlan(plan(['bench', 'latpull', 'latraise']), 2);
  const sets = (id: string) => prescription(exById(id)!, 2).sets;
  assert.equal(of(c, 'chest').sets, sets('bench'));
  assert.equal(of(c, 'triceps').sets, sets('bench') / 2);
  assert.equal(of(c, 'triceps').own, 0);
  assert.equal(of(c, 'biceps').sets, sets('latpull') / 2);
  // 어깨 = 사이드 레터럴 + 벤치의 절반
  assert.equal(of(c, 'shoulders').sets, sets('latraise') + sets('bench') / 2);
  assert.equal(c.push, sets('bench'));
  assert.equal(c.pull, sets('latpull'));
  assert.equal(c.days[0].minutes, sessionMinutes(['bench', 'latpull', 'latraise'].map((id) => exById(id)!), 2));
  assert.equal(fmtSets(4.5), '4.5');
  assert.equal(fmtSets(8), '8');
});

test('앱이 짜 준 주 3일 이상 루틴에는 큰 부위가 적다 · 많다 · 너무 길다가 나오지 않는다', () => {
  for (const env of ['gym', 'home'] as const) for (const days of [3, 4, 5, 6, 7]) for (const level of [1, 2, 3] as const) for (const seed of [1, 7, 19, 404]) {
    const c = checkPlan(buildLocalPlan(who(env, days, level), seed), level);
    const at = `${env} ${days}일 lv${level} seed${seed}`;
    assert.deepEqual(c.lacking, [], at);
    assert.deepEqual(c.high, [], at);
    assert.ok(c.word === 'even' || c.word === 'extra', `${at} ${c.word}`);
  }
  for (const r of ROUTINES.filter((x) => x.days.length >= 3)) {
    const c = checkPlan({ days: r.days.map((d) => ({ id: d.id, name: d.name, focus: '', ids: [...d.exIds] })) }, r.level as 1 | 2 | 3);
    assert.ok(c.word === 'even' || c.word === 'extra', `${r.id} ${c.word}`);
  }
});

test('집에서 쓰는 기구가 무엇이든: 할 수 없는 것을 더하라고 하지 않는다', () => {
  for (const equip of [[], ['db'], ['band'], ['bar'], ['bench'], ['db', 'band'], ['band', 'bar'], ['db', 'bench']]) for (const days of [3, 4, 5, 6, 7]) for (const level of [1, 2, 3] as const) {
    const me = { ...who('home', days, level), equip } as UserProfile;
    const p = buildLocalPlan(me, 7);
    const ctx = fitCtx(me);
    const c = checkPlan(p, level, undefined, reachOf(ctx));
    const at = `${equip.join('+') || '없음'} ${days}일 lv${level} ${c.word}`;
    const noPull = !['db', 'band', 'bar'].some((k) => equip.includes(k));
    if (noPull) { assert.equal(c.word, 'gear', at); assert.deepEqual(c.lacking, ['back'], at); continue; }
    assert.ok(['even', 'extra', 'push'].includes(c.word), at);
    assert.deepEqual(c.lacking, [], at);
  }
  // 헬스장에서 기구를 다 쓰는 사람에게는 기구 이야기를 하지 않는다
  assert.notEqual(checkPlan(plan(['bench'], ['ohp'], ['backsquat']), 2, undefined, reachOf(fitCtx(who('gym', 3, 2)))).word, 'gear');
});

test('집 주 4일(2027-01-01): 당기는 날이 생겨 밀기와 맞는다. 기구가 없으면 똑같은 상체 날이 두 번 나오지 않게 예전 구성', () => {
  for (const level of [1, 2, 3] as const) for (const seed of [undefined, 1, 7, 19, 404]) {
    const p = buildLocalPlan(who('home', 4, level), seed);
    const c = checkPlan(p, level);
    assert.deepEqual(p.days.map((d) => d.name), ['홈 상체', '홈 하체', '홈 상체 B', '홈 하체 B']);
    assert.ok(c.push <= c.pull * 1.5 && c.pull <= c.push * 1.5, `lv${level} seed${seed} ${c.push}:${c.pull}`);
    assert.ok(new Set(p.days.map((d) => d.ids.join())).size === 4);
  }
  const bare = { ...who('home', 4, 2), equip: [] } as UserProfile;
  const q = buildLocalPlan(bare);
  assert.deepEqual(q.days.map((d) => d.name), ['홈 상체', '홈 하체', '홈 푸시', '홈 하체 B']);
  assert.ok(new Set(q.days.map((d) => d.ids.join())).size === 4);
  // AI 구성에 보내는 칸도 같은 분할이다
  assert.deepEqual(templateSlots(bare).map((x) => x.name), q.days.map((d) => d.name));
  assert.equal(templateSlots(who('home', 4, 2))[2].name, '홈 상체 B');
  assert.match(read('src/services/aiService.ts'), /const slots = templateSlots\(p\);/);
});

test('결론: 먼저 볼 것 하나만 말한다', () => {
  const w = (p: Plan, lv: 1 | 2 | 3 = 2) => { const c = checkPlan(p, lv); return { word: c.word, ...checkWords(c), add: partsToAdd(c) }; };
  // 주 1 · 2일은 부위를 탓하지 않는다
  const two = w(buildLocalPlan(who('gym', 2, 2), 7));
  assert.equal(two.word, 'few');
  assert.match(two.title, /주 2일/);
  // 가슴만 없는 3일
  const noChest = w(plan(['latpull', 'bbrow', 'ohp', 'latraise'], ['backsquat', 'legpress', 'legcurl'], ['cablerow', 'dbshoulderpress', 'bbcurl']));
  assert.equal(noChest.word, 'low');
  assert.equal(noChest.title, '가슴 세트가 적어요');
  assert.equal(noChest.add[0], 'chest');
  // 미는 것만 많은 3일
  const push = w(plan(['bench', 'inclinebench', 'ohp', 'dbbench'], ['backsquat', 'legpress', 'bbrow', 'deadlift'], ['incdbpress', 'dbshoulderpress', 'chestpressmc']));
  assert.equal(push.word, 'push');
  assert.equal(push.add[0], 'back');
  // 코어만 하는 루틴에 가슴이 없다고 하지 않고, 종목도 권하지 않는다
  const core = w(plan(['crunch', 'plank', 'legraise'], ['cablecrunch', 'sideplank']));
  assert.equal(core.word, 'focus');
  assert.deepEqual(core.add, []);
  // 빈 날이 섞여 있어도 멈추지 않는다
  assert.doesNotThrow(() => checkPlan(plan([], ['bench']), 2));
  // 결론의 글은 '결핍 · 부족 · 진단' 같은 말을 쓰지 않는다
  for (const x of [two, noChest, push, core]) assert.doesNotMatch(x.title + x.sub, /결핍|부족|진단|치료|분석|측정|—/);
});

test('추천: 못 하는 종목 · 아픈 곳 · 이미 있는 종목은 권하지 않고, 넣으면 그 부위 세트가 늘어난다', () => {
  for (const env of ['gym', 'home'] as const) for (const days of [1, 2, 3, 4, 5]) for (const level of [1, 2, 3] as const) {
    const me = who(env, days, level);
    const p = buildLocalPlan(me, 7);
    const ctx = fitCtx(me);
    const c = checkPlan(p, level);
    for (const part of partsToAdd(c)) for (const x of picksFor(p, part, ctx, [])) {
      const e = exById(x.id)!;
      assert.equal(e.part, part);
      assert.ok(e.pl.includes(env) && e.lv <= level, `${env} ${e.n}`);
      assert.ok(!p.days.some((d) => d.ids.includes(x.id)), e.n);
      const after = checkPlan(addExercise(p, x.day, x.id), level);
      assert.equal(of(after, part).own, of(c, part).own + x.sets, e.n);
    }
  }
  const me = who('gym', 2, 2);
  const p = buildLocalPlan(me, 7);
  for (const x of picksFor(p, 'chest', fitCtx(me), ['shoulder'], 0, 5)) assert.ok(!hurts(x.id, ['shoulder']), x.id);
  // 이두는 등을 하는 날로
  const ppl = buildLocalPlan(who('gym', 3, 2), 7);
  const bare = { ...ppl, days: ppl.days.map((d) => ({ ...d, ids: d.ids.filter((id) => exById(id)?.part !== 'biceps') })) };
  assert.match(bare.days[dayToAdd(bare, 'biceps')].name, /풀|등/);
});

test('코치에게 적어 줄 글: 숫자가 들어 있고, 보내도 앱이 루틴 바꾸기나 끼니로 듣지 않는다', () => {
  const c = checkPlan(buildLocalPlan(who('gym', 4, 2), 7), 2);
  const a = planAsk(c);
  assert.match(a.text, /주 4일, 하루 약 \d+/);
  for (const p of PART_ORDER) assert.ok(a.text.includes(`${fmtSets(of(c, p).sets)}`));
  assert.ok(a.text.length < 400);
  assert.equal(ownWords(a.text, a), '');
  assert.equal(ownWords(`${a.text}\n어깨가 약해요`, a), '어깨가 약해요');
  assert.equal(applyAsk(a.text), null);
  assert.equal(askedRoutine(a.text), false);
});

test('화면: 누구나 점검을 보고, 추천과 코치만 구독이다. 아픈 동안에는 더 하라고 하지 않는다', () => {
  const s = read('app/routine/check.tsx');
  assert.match(s, /const reco = can\('routine_reco'\);/);
  assert.match(s, /plan && reco && !pain\.length/);
  assert.match(s, /if \(!can\('ai_coach'\)\) \{ router\.push\('\/subscribe\?f=ai_coach'\); return; \}/);
  assert.match(s, /router\.navigate\(`\/tabs\/plan\?add=\$\{p\}`\)/);
  // 점검 막대 · 밀기와 당기기 · 시간은 구독을 묻지 않는다
  assert.ok(s.indexOf('일주일 세트') < s.indexOf('{reco ?') && !/\{reco[^}]*<SectionLabel>(?:일주일 세트|밀기와 당기기|하루에 걸리는 시간)/.test(s));
  const tab = read('app/tabs/plan.tsx');
  assert.match(tab, /router\.push\('\/routine\/check'\)/);
  const src = read('src/data/sources.ts');
  for (const u of ['10.1249/MSS.0000000000003897', '27433992', 's40279-025-02344-w']) assert.ok(src.includes(u), u);
  assert.ok(src.includes(`일주일 ${ENOUGH}세트쯤이면 충분`));
  assert.equal(MAIN_PARTS.length, 4);
});
