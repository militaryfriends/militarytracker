/** "우리 헬스장엔 스미스머신 없어" → 못 하는 종목만 같이 바꾼다(12/29) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDo, GYM_KIT, HOME_KIT, kitOf, type Kit } from '../../data/equipment';
import { exById } from '../../data/exercises';
import { hurtsWhere, JOINTS } from '../../data/joints';
import type { Plan, UserProfile } from '../../types';
import { applyKit, equipWith, kitSwaps, undoKit } from '../coachKit';
import { normBook, NO_BOOK, type KitNote } from '../coachBook';
import { buildLocalPlan } from '../planner';
import { hasSimilar } from '../planAddons';

const gym = { env: 'gym', level: 2, sex: 'male', height: 175, weight: 73, days: 4, goal: 'muscle' } as unknown as UserProfile;
const drop = (...k: Kit[]) => ({ add: [] as Kit[], drop: k });
const plan = {
  planSrc: 'local',
  days: [
    { id: 'a', name: '가슴', focus: '', ids: ['smithbench', 'dbfly', 'pushdown'], addons: [{ rid: 'r', name: '붙임', ids: ['smithbench'] }] },
    { id: 'b', name: '하체', focus: '', ids: ['squat', 'legcurl'] },
  ],
} as unknown as Plan;

test('스미스머신이 없으면 그 기구로만 하던 종목만 바뀐다. 다른 날 · 다른 종목은 그대로', () => {
  assert.ok(exById('smithbench') && !canDo('smithbench', kitOf({ ...gym, equip: equipWith(gym, drop('sm')) })));
  const list = kitSwaps(plan, gym, drop('sm'), []);
  assert.deepEqual(list.map((x) => [x.day, x.from]), [[0, 'smithbench']]);
  const to = list[0].to!;
  assert.equal(exById(to)?.part, 'chest');
  const r = applyKit(plan, list);
  assert.deepEqual(r.plan.days[0].ids, [to, 'dbfly', 'pushdown']);
  assert.deepEqual(r.plan.days[0].addons?.[0].ids, [to], '붙인 묶음의 이름도 같이');
  assert.equal(r.plan.days[1], plan.days[1]);
  // 두 번 해도 한 번 한 것과 같다
  assert.deepEqual(applyKit(r.plan, list), { plan: r.plan, days: [] });
});
test('해당 종목이 없거나 기구를 더하는 말이면 바꿀 것이 없다', () => {
  assert.deepEqual(kitSwaps(plan, gym, { add: ['sm'], drop: [] }, []), []);
  assert.deepEqual(kitSwaps({ ...plan, days: [plan.days[1]] }, gym, drop('sm'), []), []);
  assert.deepEqual(kitSwaps(null, gym, drop('sm'), []), []);
});
test('되돌리기 — 그대로인 날만. 손으로 고친 날은 덮지 않고 이름을 알려 준다', () => {
  const two = { ...plan, days: [plan.days[0], { ...plan.days[1], ids: ['smithsquat', 'legcurl'] }] } as Plan;
  const { plan: after, days } = applyKit(two, kitSwaps(two, gym, drop('sm'), []));
  assert.equal(days.length, 2);
  const all = undoKit(after, days);
  assert.deepEqual([all.plan.days.map((d) => d.ids), all.kept], [two.days.map((d) => d.ids), []]);
  assert.deepEqual(all.plan.days[0].addons, two.days[0].addons);
  const hand = { ...after, days: [{ ...after.days[0], ids: [...after.days[0].ids, 'pushup'] }, after.days[1]] };
  const part = undoKit(hand, days);
  assert.deepEqual(part.plan.days[0], hand.days[0]);
  assert.deepEqual(part.plan.days[1].ids, two.days[1].ids);
  assert.deepEqual(part.kept, ['가슴']);
  // 날이 줄었어도 멈추지 않는다
  assert.deepEqual(undoKit({ ...after, days: [after.days[1]] }, days).kept, ['하체']);
});
test('자동 루틴 전부 × 기구 하나씩 — 넣는 종목은 늘 할 수 있고, 같은 부위이고, 겹치지 않고, 아픈 곳을 쓰지 않는다', () => {
  let n = 0, none = 0;
  for (const env of ['gym', 'home'] as const) for (const level of [1, 2, 3]) for (const days of [2, 3, 4, 5, 6]) for (const sex of ['male', 'female']) {
    const p = { ...gym, env, level, days, sex } as unknown as UserProfile;
    const pl = buildLocalPlan(p, days);
    for (const k of env === 'gym' ? GYM_KIT : HOME_KIT) for (const pain of [[], [JOINTS[0]], [JOINTS[JOINTS.length - 1]]] as (typeof JOINTS)[number][][]) {
      const list = kitSwaps(pl, p, drop(k), pain);
      const kit = kitOf({ ...p, equip: equipWith(p, drop(k)) });
      for (const x of list) {
        n++;
        if (!x.to) { none++; continue; }
        assert.ok(canDo(x.to, kit), `${k} 없는데 ${x.to}`);
        assert.equal(exById(x.to)!.part, exById(x.from)!.part);
        assert.ok(exById(x.to)!.pl.includes(env) && exById(x.to)!.lv <= level);
        assert.deepEqual(hurtsWhere(x.to, pain), []);
      }
      const after = applyKit(pl, list).plan;
      after.days.forEach((d, i) => {
        assert.equal(new Set(d.ids).size, d.ids.length);
        for (const x of list.filter((y) => y.day === i && y.to)) assert.ok(!hasSimilar(d.ids.filter((id) => id !== x.to && !list.some((y) => y.day === i && !y.to && y.from === id)), x.to!), `${x.to} 가 겹친다`);
      });
    }
  }
  assert.ok(n > 300, `${n}`);
  assert.ok(none < n / 2, `${none}/${n}`);
});
test('저장본 — 옛 모양의 기구 말도 그대로 읽고, 깨진 것은 버린다', () => {
  const note: KitNote = { id: '1:kit', at: 1, state: 'done', kind: 'kit', env: 'gym', add: [], drop: ['sm'], was: null };
  assert.equal(normBook({ ...NO_BOOK, notes: [note] }).notes.length, 1);
  assert.equal(normBook({ ...NO_BOOK, notes: [{ ...note, days: 'x' }] }).notes.length, 0);
});
