/* i18n-skip-file */
/** 작은 헬스장(2027-01-02 대표): 스쿼트랙을 묻고, 고른 기구에 맞게 루틴을 짠다 — 정석 · 자동 재구성 · AI 모두 */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLocalPlan, conformToTemplates, planFromAI, templateSlots } from '../planner';
import { exById, setAutoVideos } from '../../data/exercises';
import { canDo, gearFor, gymGear, GYM_KIT, GYM_PIECES, hasRack, isBare, isSmallGym, kitOf, kitSummary, NO_RACK, sameKit, withRack } from '../../data/equipment';
import { equipWith, kitSwaps } from '../coachKit';
import { hearKit } from '../coachHearPlan';
import { kitLine } from '../../../functions/src/coach/signals';
import type { Plan, UserProfile } from '../../types';

const read = (f: string) => readFileSync(f, 'utf8');
const prof = (equip: string[] | undefined, over: Partial<UserProfile> = {}): UserProfile =>
  ({ sex: 'male', age: '30', height: '175', weight: '70', goal: 'muscle', env: 'gym', days: 4, level: 2, food: 'self', allergy: '', ...(equip ? { equip } : {}), ...over }) as UserProfile;
const SQUATS = ['backsquat', 'frontsquat', 'ohp', 'goodmorning', 'rackpull'];
const KITS: string[][] = [
  ['db'], ['bb', 'db'], ['bb', 'db', NO_RACK], ['db', 'sm'], ['sm'], ['bb'], ['mc'], ['cb'], ['db', 'cb.lat'], ['db', 'cb.free'], ['db', 'cb.lat', 'mc.legpress'],
  ['db', 'mc.chest', 'mc.fly'], ['db', 'mc.legext', 'mc.legcurl'], ['db', 'mc.etc'], ['bb', 'db', 'sm', 'cb.lat', 'cb.row'], ['bb', 'db', 'mc.chest', 'mc.legpress', 'mc.fly'],
  ['bb', 'db', 'mc', 'cb'], ['bb', 'db', 'mc', 'cb', 'sm', NO_RACK],
];
/** AI 가 칸마다 pick 번째 후보를 골랐을 때 */
const asAi = (p: UserProfile, pick: (c: string[], i: number) => string): Plan =>
  conformToTemplates(planFromAI({ days: templateSlots(p, () => 0.5).map((d, i) => ({ id: `d${i}`, name: d.name, focus: d.focus, ids: d.slots.map(pick) })), reason: 'x' }, p)!, p);
afterEach(() => setAutoVideos(() => false));

test('스쿼트랙이 없으면 바벨 스쿼트 · 오버헤드 프레스는 못 하고, 벤치프레스 · 로우 · 데드리프트는 그대로 한다', () => {
  const no = kitOf(prof(['bb', 'db', NO_RACK])), yes = kitOf(prof(['bb', 'db']));
  for (const id of SQUATS) { assert.ok(canDo(id, yes), id); assert.ok(!canDo(id, no), id); }
  for (const id of ['bench', 'inclinebench', 'bbrow', 'deadlift', 'bbcurl', 'goblet']) assert.ok(canDo(id, no), id);
  // 그 전에 기구를 고른 사람(랙 이야기가 없는 목록) · 안 고른 사람 · 일반 헬스장은 예전 그대로 다 된다
  for (const e of [['bb', 'db', 'mc'], [...GYM_KIT], undefined]) for (const id of SQUATS) assert.ok(canDo(id, kitOf(prof(e))), id);
});

test('켜고 끄기 — 랙을 켜면 바벨도 켜지고, 바벨이 없으면 랙 이야기를 하지 않는다', () => {
  assert.deepEqual(withRack(['bb', 'db'], false), ['bb', 'db', NO_RACK]);
  assert.deepEqual(withRack(['bb', 'db', NO_RACK], true), ['bb', 'db']);
  assert.deepEqual(withRack(['db', NO_RACK], true), ['bb', 'db']);
  assert.ok(!hasRack(['db']) && hasRack(['bb']));
  assert.equal(kitSummary(prof([...GYM_KIT, NO_RACK])), '스쿼트랙 없음');
  assert.equal(kitSummary(prof(['db', 'mc', 'cb', 'sm', NO_RACK])), '바벨 없음');
  assert.ok(isSmallGym(prof([...GYM_KIT, NO_RACK])) && !isSmallGym(prof([...GYM_KIT])) && !isSmallGym(prof(undefined)));
  assert.ok(!sameKit(prof(['bb', 'db']), prof(['bb', 'db', NO_RACK])));
});

test('고른 기구는 한 주에 한 번은 나온다 — 정석 · 재구성 · AI, 주 3~6일. 없는 기구 · 모자란 날 · 입문자의 풀업은 없다', () => {
  for (const videos of [false, true]) {
    setAutoVideos(() => videos);
    for (const equip of KITS) for (const days of [3, 4, 5, 6] as const) for (const level of [1, 2, 3] as const) {
      const p = prof(equip, { days, level });
      const kit = kitOf(p);
      for (const s of templateSlots(p).flatMap((d) => d.slots)) { assert.ok(s.length && s.length <= 6); for (const id of s) assert.ok(canDo(id, kit), `${equip} 후보 ${id}`); }
      for (const [who, plan] of [['정석', buildLocalPlan(p)], ['재구성', buildLocalPlan(p, 7)], ['AI 첫 후보', asAi(p, (c) => c[0])], ['AI 끝 후보', asAi(p, (c) => c[c.length - 1])]] as const) {
        const tag = `${who} [${equip}] 주${days} 경력${level}`;
        const ids = plan.days.flatMap((d) => d.ids);
        assert.equal(plan.days.length, days, tag);
        for (const d of plan.days) { assert.ok(d.ids.length >= 4 && d.ids.length <= 6, `${tag} ${d.name} ${d.ids}`); assert.equal(new Set(d.ids).size, d.ids.length, tag); }
        for (const id of ids) assert.ok(canDo(id, kit), `${tag} ${id}`);
        if (level === 1) assert.ok(!ids.includes('pullup') && !ids.includes('chinup'), tag);
        for (const g of gymGear(p)) {
          // 입문자는 다른 다리 기구가 있으면 바벨 스쿼트부터 하지 않는다
          if (level === 1 && g.unit === 'rack' && ['sm', 'mc.legpress', 'mc.etc'].some((k) => kit.has(k))) continue;
          assert.ok(ids.some((id) => !canDo(id, g.without)), `${tag} 안 쓰인 기구 ${g.unit}: ${plan.days.map((d) => d.ids.join()).join(' | ')}`);
        }
      }
    }
  }
});

test('대신할 종목은 비슷한 움직임 · 있는 기구로. 헬스장 칸을 집에서 하는 맨몸 종목으로 메우지 않는다', () => {
  setAutoVideos(() => true);
  const day = (equip: string[], name: string, over: Partial<UserProfile> = {}) => buildLocalPlan(prof(equip, { days: 3, ...over })).days.find((d) => d.name === name)!.ids;
  assert.equal(day(['bb', 'db'], '레그데이')[0], 'backsquat');
  assert.equal(day(['bb', 'db', NO_RACK], '레그데이')[0], 'goblet');
  // 예전에는 케이블만 있는 곳의 스쿼트 자리에 카프레이즈가 왔다
  assert.equal(exById(day(['cb'], '레그데이')[0])!.g, '대퇴사두·둔근');
  // 벤치프레스는 그대로 두고 체스트프레스 · 펙덱을 쓴다
  const push = day(['bb', 'db', 'mc.chest', 'mc.fly'], '푸시데이');
  assert.ok(push[0] === 'bench' && push.includes('chestpressmc') && push.includes('pecdeck'), push.join());
  for (const equip of KITS) for (const level of [1, 2, 3] as const) { const p = prof(equip, { level, days: 3 }); for (const d of buildLocalPlan(p).days) for (const id of d.ids) assert.ok(!['squatpulse', 'pronelegraise', 'kneediamondpushup', 'doorrow'].includes(id), `${equip} ${id}`); }
  // 덤벨 · 머신이 있으면 맨몸(복근 빼고)은 열에 하나쯤
  for (const equip of [['db', 'cb.lat', 'mc.legpress'], ['bb', 'db'], ['mc']]) {
    const ids = [3, 4, 5, 6].flatMap((days) => { const p = prof(equip, { days: days as 3 }); return buildLocalPlan(p).days.flatMap((d) => d.ids).map((id) => isBare(id, kitOf(p)) && exById(id)!.part !== 'abs'); });
    assert.ok(ids.filter(Boolean).length / ids.length < 0.12, `${equip} ${ids.filter(Boolean).length}/${ids.length}`);
  }
});

test('일반 헬스장 · 홈트는 이 규칙을 타지 않는다', () => {
  assert.deepEqual(gymGear(prof([...GYM_KIT])), []);
  assert.deepEqual(gymGear(prof(undefined)), []);
  assert.deepEqual(gymGear(prof(['db'], { env: 'home' })), []);
  assert.equal(buildLocalPlan(prof([...GYM_KIT])).planReason, buildLocalPlan(prof(undefined)).planReason);
  assert.match(buildLocalPlan(prof(['bb', 'db', NO_RACK, 'cb.lat'])).planReason!, /머신 · 스미스 · 스쿼트랙 없음, 케이블 일부/);
});

test('AI 에게 — 보내는 후보는 모두 목록에도 있고(없으면 서버가 지운다), 있는 기구를 같이 보낸다', () => {
  const src = read('src/services/aiService.ts');
  assert.match(src, /catalog: buildCatalog\(slots\),\s*slots,/);
  assert.match(src, /\.\.\.\(gear \? \{ gear \} : \{\}\)/);
  assert.equal(gearFor(prof([...GYM_KIT])), undefined);
  assert.deepEqual(gearFor(prof(['db', 'cb.lat', 'bb'])), ['rack', 'cb.lat', 'bb', 'db']);
  assert.deepEqual(gearFor(prof([], { env: 'home' })), []);
  // 서버가 아는 이름
  const fn = read('functions/src/index.ts');
  const label = fn.slice(fn.indexOf('const GEAR_LABEL'), fn.indexOf('function gearLine'));
  for (const k of ['bb', 'rack', 'db', 'sm', 'cb', 'mc', 'band', 'bar', 'bench']) assert.match(label, new RegExp(`\\b${k}: '`), k);
  for (const k of [...GYM_PIECES.cb, ...GYM_PIECES.mc]) assert.ok(label.includes(`'${k}': '`), k);
  // 첫 후보(정석)는 가진 기구로 짠 기본 구성이다
  const p = prof(['bb', 'db', 'mc.chest', 'mc.fly'], { days: 3 });
  const first = templateSlots(p)[0].slots.map((c) => c[0]);
  assert.ok(first.includes('chestpressmc') && first.includes('pecdeck'), first.join());
});

test('코치 — "스쿼트랙이 없어요"를 알아듣고, 못 하는 종목만 바꾼다. 서버는 있는 머신을 없다고 하지 않는다', () => {
  const p = prof(['bb', 'db', 'mc']);
  const n = hearKit('우리 헬스장에는 스쿼트랙이 없어요', 'gym', kitOf(p));
  assert.deepEqual(n, { add: [], drop: ['rack'] });
  assert.deepEqual(equipWith(p, n!), ['bb', 'db', 'mc', NO_RACK]);
  const plan = { days: [{ id: 'a', name: '하체', focus: '', ids: ['backsquat', 'legpress', 'bbrow'] }] } as unknown as Plan;
  const sw = kitSwaps(plan, p, n!, []);
  assert.deepEqual(sw.map((x) => x.from), ['backsquat']);
  assert.ok(sw[0].to && canDo(sw[0].to, kitOf({ ...p, equip: equipWith(p, n!) })));
  // 기구를 안 고른 사람도 — 저장되는 목록에 화면에만 쓰는 이름(rack)이 섞이지 않는다
  assert.ok(!equipWith(prof(undefined), { add: [], drop: ['rack'] }).includes('rack'));
  assert.match(kitLine({ env: 'gym', equip: ['bb', NO_RACK, 'db', 'cb.lat', 'mc.legpress', 'mc.chest'] })!, /스미스(?:머신)? · 스쿼트랙 없음, 케이블은 랫풀다운만 있음, 머신은 레그프레스 · 체스트프레스만 있음/);
  assert.equal(kitLine({ env: 'gym', equip: [...GYM_KIT] }), null);
  assert.match(kitLine({ env: 'gym', equip: ['bb', 'db', 'mc', 'cb'] })!, /스미스(머신)? 없음/);
});
