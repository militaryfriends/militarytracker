/** 랫풀다운 · 시티드로우 그립별 종목과 타깃 한 줄(2027-01-01 대표 "그립별로 타깃부위가 조금은 다르잖아") */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_EX, exById, MORE, setAutoVideos } from '../../data/exercises';
import { GRIP_NOTE } from '../../data/gripNote';
import { exFind } from '../exSearch';
import { buildLocalPlan } from '../planner';
import { hasSimilar } from '../planAddons';
import type { UserProfile } from '../../types';

const NEW = ['neutrallatpull', 'vbarlatpull', 'widecablerow', 'revcablerow', 'neutralcablerow'];
/** 삼두 그립(1/2 대표 "삼두도 그립 다양하고 알지?") */
const TRI = ['onearmrevpushdown', 'ohbarext'];
const TRI_OLD = ['pushdown', 'ropepushdown', 'vbarpushdown', 'ezpushdown', 'revpushdown', 'onearmpushdown', 'ohropeext'];
const OLD_JOIN = ['revlatpull', 'onearmlatpull', 'vbarpushdown', 'ezpushdown', 'revpushdown', 'onearmpushdown', ...TRI];
const ids = (q: string) => exFind(q, ALL_EX, (s) => s).map((e) => e.id);
afterEach(() => setAutoVideos(() => false));

test('새 그립 다섯 — 이름 · 흔한 별명을 치면 제 종목이 먼저, 옛 이름은 옛 종목 그대로', () => {
  assert.deepEqual(MORE.slice(-7).map((e) => e.id), [...NEW, ...TRI]);
  const first: [string, string][] = [
    ...[...NEW, ...TRI].map((id): [string, string] => [exById(id)!.n, id]),
    ['브이바 랫풀다운', 'vbarlatpull'], ['맥그립 랫풀다운', 'neutrallatpull'], ['와이드 롱풀', 'widecablerow'], ['언더그립 롱풀', 'revcablerow'], ['패러럴 롱풀', 'neutralcablerow'],
    ['푸시다운', 'pushdown'], ['로프 푸시다운', 'ropepushdown'], ['리버스그립 푸시다운', 'revpushdown'], ['원암 푸시다운', 'onearmpushdown'], ['오버헤드 로프 익스텐션', 'ohropeext'], ['랫풀다운', 'latpull'], ['클로즈그립 랫풀다운', 'closelatpull'], ['롱풀', 'cablerow'], ['시티드로우', 'cablerow'], ['시티드 케이블로우', 'cablerow'],
  ];
  assert.deepEqual(first.filter(([q, id]) => ids(q)[0] !== id).map(([q, id]) => `${q} → ${ids(q).slice(0, 3)} (바란 것 ${id})`), []);
});

test('영상이 아직 없는 그립을 쳐도 가까운 옛 종목이 나온다', () => {
  for (const [q, old] of [['V바 랫풀다운', 'closelatpull'], ['뉴트럴그립 랫풀다운', 'closelatpull'], ['와이드그립 시티드로우', 'cablerow']]) assert.ok(ids(q).includes(old), `${q} ${ids(q).slice(0, 4)}`);
});

test('타깃 한 줄 — 랫풀다운 · 시티드로우 모두 있고, 만이라고 단정하지 않는다', () => {
  for (const id of ['latpull', 'widelatpull', 'closelatpull', 'revlatpull', 'onearmlatpull', 'cablerow', 'onearmcablerow', ...NEW, ...TRI, ...TRI_OLD]) assert.ok(GRIP_NOTE[id], id);
  for (const [id, s] of Object.entries(GRIP_NOTE)) { assert.ok(exById(id), id); assert.match(s, /위주|고르게/); assert.ok(s.length <= 60, `${id} ${s.length}`); }
  assert.equal(new Set(Object.values(GRIP_NOTE)).size, Object.keys(GRIP_NOTE).length);
});

test('그립 변형이 루틴에 나오되, 하루에 그립만 다른 것이 새로 겹치지 않는다', () => {
  setAutoVideos(() => true);
  const seen = new Set<string>();
  for (const days of [3, 5, 6]) for (let s = 1; s < 120; s++) for (const d of buildLocalPlan({ sex: 'male', age: 30, height: 178, weight: 76, level: 2, env: 'gym', days, goal: 'muscle' } as UserProfile, s).days)
    d.ids.forEach((id, i) => { if (![...NEW, ...OLD_JOIN].includes(id)) return; seen.add(id); assert.ok(!hasSimilar(d.ids.slice(0, i), id), d.ids.join()); });
  assert.deepEqual([...NEW, ...OLD_JOIN].filter((id) => !seen.has(id)), []);
});
