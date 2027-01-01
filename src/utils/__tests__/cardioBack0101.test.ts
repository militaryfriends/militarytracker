/** 유산소 타이머가 앱 다시 켜기에 끊기지 않게(2027-01-01 대표 "30분 25분에 끊겨 있네") · 기구를 잘못 고른 회원 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { heldKey, heldNow, readHeld } from '../cardioHold';
import { deferOtaOn } from '../otaDefer';
import { cardioById } from '../../data/cardio';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const MIN = 60_000;
const now = Date.parse('2027-01-01T07:20:00Z');
const ID = 'cardio_incline30';
const held = (o: object) => JSON.stringify({ id: ID, acc: 0, runFrom: now - 25 * MIN, at: now - 25 * MIN, ...o });

test('유산소 화면에 있는 동안에는 필수 코드푸시도 미루고, 벗어나면 적용한다', () => {
  assert.equal(deferOtaOn(`/routine/cardio/${ID}`), true);
  for (const p of ['/tabs/home', '/routine', '/routine/ppl', '/routine/check', '/routine/new']) assert.equal(deferOtaOn(p), false, p);
});

test('오늘 탭: 25분 걷다 다시 켜졌으면 25분, 30분이 지났으면 다 채운 것으로', () => {
  assert.ok(cardioById(ID));
  assert.deepEqual(heldNow(held({}), now), { id: ID, min: 25, full: false });
  assert.deepEqual(heldNow(held({}), now + 20 * MIN), { id: ID, min: 30, full: true });
  // 일시 정지한 것은 그 시간 그대로
  assert.deepEqual(heldNow(held({ acc: 10 * MIN, runFrom: null }), now), { id: ID, min: 10, full: false });
  // 시작할 때 20분으로 바꿔 둔 사람
  assert.deepEqual(heldNow(held({ steps: [{ min: 20, inc: 8, kmh: 4.5 }] }), now), { id: ID, min: 20, full: true });
  for (const bad of [null, '', '{', '[]', 'null', '3', held({ id: '없는것' }), held({ at: now - 7 * 60 * MIN }), held({ runFrom: now - 20_000 })]) assert.equal(heldNow(bad, now), null, String(bad));
  assert.equal(heldKey('a'), 'mt-cardio:a');
  assert.equal(heldKey(null), 'mt-cardio:guest');
});

test('다시 열면 시작할 때의 값으로 이어 간다. 이상한 값은 버린다', () => {
  const h = readHeld(held({ steps: [{ min: 40, inc: 9, kmh: 5 }] }), ID, now)!;
  assert.deepEqual(h.steps?.map(({ min, inc, kmh }) => ({ min, inc, kmh })), [{ min: 40, inc: 9, kmh: 5 }]);
  assert.ok(h.steps![0].set.length > 0);
  assert.equal(readHeld(held({ steps: 'x' }), ID, now)!.steps, undefined);
  const s = read('app/routine/cardio/[cardioId].tsx');
  assert.match(s, /done\?\.steps \?\? kept \?\? fit\?\.steps/);
  assert.match(s, /if \(go\) \{ resume\(\); return; \}/);
  assert.match(read('app/tabs/home.tsx'), /<CardioBack \/>/);
  assert.match(read('src/components/CardioBack.tsx'), /\?go=1/);
});

test('기구를 잘못 골랐으면 운동 탭에서 바로 고치러 간다', () => {
  assert.match(read('app/tabs/plan.tsx'), /router\.push\('\/profile\/edit\?at=equip'\)/);
  assert.match(read('app/profile/edit.tsx'), /toY=\{at === 'equip' \? equipY : null\}/);
  assert.match(read('src/components/onboard/questionSteps.tsx'), /나중에 운동 탭에서 바꿀 수 있어요\./);
});
