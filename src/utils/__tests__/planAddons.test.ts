import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addExercise, attachAddon, attachedDay, detachAddon, partsOf, removeExercise, suggestDay, MAX_DAY_EX } from '../planAddons';
import type { Plan } from '../../types';

const plan: Plan = {
  routineId: 'ppl',
  planSrc: 'PRESET',
  planReason: '',
  days: [
    { id: 'push', name: '푸시데이', focus: '가슴 · 어깨 · 삼두', ids: ['bench', 'incdbpress', 'pushdown'] },
    { id: 'pull', name: '풀데이', focus: '등 · 이두', ids: ['pullup', 'bbrow'] },
    { id: 'legs', name: '레그데이', focus: '하체 · 코어', ids: ['backsquat', 'legpress', 'calfraise', 'plank'] },
  ],
};
const tri = { rid: 'f-tri', name: '삼두 집중', ids: ['ohropeext', 'pushdown', 'skullcrusher'], attach: ['삼두'] };
const calf = { rid: 'f-calf', name: '종아리', ids: ['calfraise', 'seatedcalf'], attach: ['하체'] };

test('붙이기: 요일 이름 · 종목 이름에서 부위를 읽는다', () => {
  assert.deepEqual(partsOf('레그데이 스쿼트 · 레그프레스 · 힌지'), ['하체']);
  assert.deepEqual(partsOf('풀데이 로우 · 랫풀다운 · 케이블'), ['등', '이두']);
  assert.deepEqual(partsOf('푸시데이 벤치 · 인클라인 · 플라이'), ['가슴', '삼두']);
  assert.deepEqual(partsOf('대퇴사두 중심'), ['하체']);
  assert.deepEqual(partsOf('홈 풀'), ['등', '이두', '맨몸']);
  assert.deepEqual(partsOf('풀바디'), ['전신']);
  assert.deepEqual(partsOf('팔굽혀펴기'), ['맨몸']);
  assert.deepEqual(partsOf(undefined), []);
});

test('붙이기: 맞는 요일을 고른다(삼두 → 푸시데이, 종아리 → 레그데이, 승모 → 풀데이)', () => {
  assert.equal(suggestDay(plan, tri), 0);
  assert.equal(suggestDay(plan, calf), 2);
  assert.equal(suggestDay(plan, { attach: ['등'] }), 1);
  // 맞는 요일이 없으면 종목이 가장 적은 요일
  assert.equal(suggestDay(plan, { attach: ['전완'] }), 1);
});

test('붙이기: 그날 끝에 더하고, 이미 있는 종목은 다시 넣지 않고, 플랜의 다른 요일 · 요일 수는 그대로', () => {
  const p = attachAddon(plan, 0, tri);
  assert.deepEqual(p.days[0].ids, ['bench', 'incdbpress', 'pushdown', 'ohropeext', 'skullcrusher']);
  assert.deepEqual(p.days[0].addons, [{ rid: 'f-tri', name: '삼두 집중', ids: ['ohropeext', 'skullcrusher'] }]);
  // 같은 동작(케이블 푸시다운 ↔ 로프 푸시다운)은 붙이지 않는다
  const rope = attachAddon(plan, 0, { ...tri, rid: 'f-rope', ids: ['ropepushdown', 'kickback'] });
  assert.deepEqual(rope.days[0].addons?.[0].ids, ['kickback']);
  // 화면이 정한 거르기(예: 집에서 못 하는 종목)
  const homeOnly = attachAddon(plan, 0, tri, (id) => id === 'skullcrusher');
  assert.deepEqual(homeOnly.days[0].addons?.[0].ids, ['ohropeext']);
  assert.equal(p.days.length, 3);
  assert.deepEqual(p.days[1], plan.days[1]);
  assert.equal(attachedDay(p, 'f-tri'), 0);
  // 같은 묶음을 두 번 붙이면 그대로
  assert.equal(attachAddon(p, 0, tri), p);
  // 원래 플랜은 바뀌지 않는다
  assert.equal(plan.days[0].ids.length, 3);
});

test('떼기: 그 묶음이 더한 종목만 빠지고 원래 종목(pushdown)은 남는다', () => {
  const p = detachAddon(attachAddon(plan, 0, tri), 0, 'f-tri');
  assert.deepEqual(p.days[0].ids, ['bench', 'incdbpress', 'pushdown']);
  assert.equal(p.days[0].addons, undefined);
  assert.equal(attachedDay(p, 'f-tri'), -1);
  // 다 이미 있는 종목뿐이면 붙일 게 없다
  const only = attachAddon(plan, 2, { ...calf, ids: ['calfraise'] });
  assert.equal(only, plan);
});

test('옮기기: 재구성 · 분할 교체 뒤에도 붙인 묶음이 새 플랜의 맞는 요일로 간다', async () => {
  const { carryAddons } = await import('../planAddons');
  const withTri = attachAddon(plan, 0, tri);
  const upperLower: Plan = {
    planSrc: 'LOCAL', planReason: '', routineId: null,
    days: [
      { id: 'up', name: '상체', focus: '가슴 · 등 · 어깨 · 팔', ids: ['bench', 'bbrow'] },
      { id: 'low', name: '하체', focus: '하체 · 코어', ids: ['backsquat'] },
    ],
  };
  const sources = (rid: string) => (rid === tri.rid ? tri : undefined);
  const r = carryAddons(withTri, upperLower, sources);
  assert.deepEqual(r.moved, ['삼두 집중']);
  assert.equal(attachedDay(r.plan, 'f-tri'), 0);
  assert.deepEqual(r.plan.days[0].ids, ['bench', 'bbrow', 'ohropeext', 'pushdown', 'skullcrusher']);
  // 붙인 게 없으면 그대로
  assert.equal(carryAddons(plan, upperLower, sources).plan, upperLower);
});

test('옮기기: 묶음에서 사용자가 뺀 종목은 새 플랜에서 되살리지 않는다(12/21 검수 7)', async () => {
  const { carryAddons } = await import('../planAddons');
  const withTri = attachAddon(plan, 0, tri);
  const at = withTri.days[0].ids.indexOf('skullcrusher');
  const edited = removeExercise(withTri, 0, at);
  const upperLower: Plan = {
    planSrc: 'LOCAL', planReason: '', routineId: null,
    days: [
      { id: 'up', name: '상체', focus: '가슴 · 등 · 어깨 · 팔', ids: ['bench', 'bbrow'] },
      { id: 'low', name: '하체', focus: '하체 · 코어', ids: ['backsquat'] },
    ],
  };
  const r = carryAddons(edited, upperLower, (rid) => (rid === tri.rid ? tri : undefined));
  // pushdown 은 원래 그날에 있어 건너뛴 것이라 새 플랜엔 들어오고, 뺀 skullcrusher 는 안 들어온다
  assert.deepEqual(r.plan.days[0].ids, ['bench', 'bbrow', 'ohropeext', 'pushdown']);
});

test('하루 상한: 30종목이면 더하기 · 붙이기가 멈춘다(서버 기록 규칙 30종목)', () => {
  const ids = Array.from({ length: MAX_DAY_EX }, (_, i) => `x${i}`);
  const full: Plan = { ...plan, days: [{ id: 'd', name: '가슴', focus: '가슴', ids }] };
  assert.equal(addExercise(full, 0, 'bench'), full);
  assert.equal(attachAddon(full, 0, tri), full);
  const near: Plan = { ...plan, days: [{ id: 'd', name: '가슴', focus: '가슴', ids: ids.slice(0, MAX_DAY_EX - 1) }] };
  assert.equal(attachAddon(near, 0, tri).days[0].ids.length, MAX_DAY_EX);
});
