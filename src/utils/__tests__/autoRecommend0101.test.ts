/** 영상이 올라온 종목은 앱을 고치지 않아도 스스로 추천한다(2027-01-01 대표) */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { autoEx, EX, exById, isAuto, MORE, setAutoVideos, STILLS } from '../../data/exercises';
import { JOIN, NOT_IN_ROUTINE } from '../../data/autoJoin';
import { allSlotIds, DANGER } from '../../data/planTemplates';
import { buildLocalPlan, templateSlots } from '../planner';
import { hasSimilar } from '../planAddons';
import type { UserProfile } from '../../types';
import { CATALOG } from '../../../functions/src/coach/catalog';
import { catalogWith, videosIn } from '../../../functions/src/coach/catalogLive';
import { systemFor } from '../../../functions/src/coach/prompt';

const NEW = [...STILLS, ...MORE];
/** 영상은 원래 있었지만 루틴 칸에 없던 그립 변형(1/1 밤) */
const GRIPS = ['revlatpull', 'onearmlatpull', 'revpushdown', 'onearmpushdown',
  // 머신도 마찬가지(1/2) — 머신이 있는 작은 헬스장에도 안 나왔다
  'seatedrowmc', 'highrowmc', 'assistedpullup', 'inclinechestpressmc', 'ezcurl', 'machinepreacher', 'dipmachine', 'abcrunchmc', 'captainschair'];
const user = (o: Partial<UserProfile>): UserProfile => ({ sex: 'male', age: 30, height: 178, weight: 76, level: 2, env: 'gym', days: 4, goal: 'muscle', ...o } as UserProfile);
const people = (['gym', 'home'] as const).flatMap((env) => [1, 2, 3].flatMap((level) => [1, 2, 3, 4, 5, 6, 7].map((days) => user({ env, level: level as 1 | 2 | 3, days }))));
const offered = (p: UserProfile) => new Set(templateSlots(p).flatMap((d) => d.slots.flat()));
afterEach(() => setAutoVideos(() => false));

test('새 종목은 모두 루틴 칸 표나 안 넣는 목록에 있다(상급 · 전완 · 전신 · 몸풀기는 저절로 빠짐)', () => {
  for (const e of NEW) {
    if (e.lv >= 3 || e.part === 'forearms' || e.part === 'full' || e.part === 'warm') { assert.ok(!(e.id in JOIN), e.id); continue; }
    assert.notEqual(e.id in JOIN, NOT_IN_ROUTINE.has(e.id), `${e.id} ${e.n}`);
  }
  const slots = new Set([...allSlotIds('gym'), ...allSlotIds('home')]);
  for (const [id, like] of Object.entries(JOIN)) {
    assert.ok((GRIPS.includes(id) || NEW.some((e) => e.id === id)) && !DANGER.has(id), id);
    for (const x of like) assert.ok(exById(x) && slots.has(x), `${id} → ${x}`);
  }
  for (const id of NOT_IN_ROUTINE) assert.ok(NEW.some((e) => e.id === id), id);
});

test('영상이 없으면 예전 그대로, 올라오면 그때부터 후보가 된다', () => {
  assert.equal(autoEx().length, EX.length);
  for (const p of people) for (const id of offered(p)) assert.ok(EX.some((e) => e.id === id), id);
  setAutoVideos((id) => id === 'reversepecdeck');
  assert.ok(isAuto('reversepecdeck') && !isAuto('dbpullover'));
  assert.ok(offered(user({ days: 5 })).has('reversepecdeck'));
  assert.ok(!offered(user({ env: 'home' })).has('reversepecdeck'));
});

test('영상이 다 올라와도 기본 루틴의 종목은 그대로고, 재구성에도 같은 동작이 하루에 두 번 늘지 않는다', () => {
  const before = people.map((p) => JSON.stringify(buildLocalPlan(p).days));
  setAutoVideos(() => true);
  people.forEach((p, i) => assert.equal(JSON.stringify(buildLocalPlan(p).days), before[i]));
  const seen = new Set<string>();
  for (const p of people) for (let seed = 1; seed <= (p.days === 7 ? 80 : 25); seed++) for (const d of buildLocalPlan(p, seed).days) {
    assert.equal(new Set(d.ids).size, d.ids.length);
    d.ids.forEach((id, i) => {
      const e = exById(id)!;
      assert.ok(e.pl.includes(p.env), `${p.env} ${id}`);
      if (!(id in JOIN)) return;
      seen.add(id);
      assert.ok(e.lv <= p.level!, id);
      assert.ok(!hasSimilar(d.ids.slice(0, i), id), d.ids.join());
    });
  }
  // 새 종목이 많은 칸(종아리 · 푸시업)은 더 돌려야 다 나온다
  for (const level of [1, 2, 3] as const) for (const days of [3, 4, 6]) for (let seed = 100; seed < 300; seed++) for (const d of buildLocalPlan(user({ env: 'home', level, days }), seed).days) d.ids.forEach((id) => { if (id in JOIN) seen.add(id); });
  const never = Object.keys(JOIN).filter((id) => !seen.has(id));
  assert.deepEqual(never, [], `한 번도 안 나온 종목: ${never.join()}`);
  // AI 에게 보내는 후보 — 한 칸 여섯까지, 여러 번 부르면 전부 한 번은 간다
  const sent = new Set<string>();
  let x = 1; const rnd = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  for (const p of people) for (let k = 0; k < 20; k++) for (const s of templateSlots(p, rnd).flatMap((d) => d.slots)) { assert.ok(s.length <= 6); s.forEach((id) => sent.add(id)); }
  assert.deepEqual(Object.keys(JOIN).filter((id) => !sent.has(id)), []);
});

test('코치 목록도 영상이 올라온 종목만 제 칸에 더한다', () => {
  assert.equal(catalogWith(() => false), CATALOG);
  const line = (text: string, part: string) => text.split('\n').find((l) => l.startsWith(`[${part}]`))!;
  const one = catalogWith((id) => id === 'reversepecdeck' || id === 'kneepushup');
  assert.match(line(one, '어깨').split(' / ')[2], /리버스 펙덱$/);
  assert.equal(line(one, '등'), line(CATALOG, '등'));
  const all = catalogWith(() => true);
  assert.equal(all.split('\n').length, CATALOG.split('\n').length);
  assert.doesNotMatch(all, /-, /);
  for (const l of all.split('\n')) for (const c of l.split(' / ')) { const n = c.slice(c.indexOf(': ') + 2).split(', '); assert.equal(new Set(n).size, n.length, c); }
  assert.ok(systemFor('workout', false, one).join('').includes(one) && !systemFor('diet', false, one).join('').includes('리버스 펙덱'));
  assert.deepEqual([...videosIn({ items: { a: { video: '1' }, b: { poster: '2' }, c: null } })!], ['a']);
  assert.equal(videosIn('<html>'), null);
});
