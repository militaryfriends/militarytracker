import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heardOf, heardText } from '../../../functions/src/coach/heard';
import { applyAsk, hearMove, type MoveCtx } from '../coachHearPlan';
import { hearMeals } from '../coachHear';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import type { Plan } from '../../types';

test('서버 — 옛 앱에는 아무 말도, 새 앱에는 넣었다고 말하지 말라고', () => {
  assert.equal(heardOf(undefined), null);
  assert.deepEqual(heardText(null, 'ko', true), []);
  assert.deepEqual(heardOf(['meal', 'x', 3, 'move']), ['meal', 'move']);
  assert.deepEqual(heardText([], 'ko', false), []);
  assert.match(heardText(['meal'], 'ko', false)[0], /식단에 담기.*아직 들어가지 않았다/);
  assert.equal(heardText([], 'en', true).length, 1);
});
test('서버가 말하는 버튼 이름 = 앱의 버튼 이름', () => {
  const src = readFileSync('functions/src/coach/heard.ts', 'utf8');
  for (const ko of ['식단에 담기', '루틴에 반영하기', '오늘 체중에 적기', '못 먹는 음식에 넣기', '가진 기구 고치기']) for (const D of [EN, JA, ZH]) assert.ok(src.includes(D[ko]), `${ko} ${D[ko]}`);
});
test('안내에 적은 예문은 정말 알아듣는다 — 네 언어', () => {
  const plan = { planSrc: 'local', days: [{ name: '가슴', focus: '', ids: ['bench', 'incdbpress'] }] } as unknown as Plan;
  const say = '아직 반영할 것이 없어요. "점심에 김치찌개랑 밥 먹었어"나 "푸시업 오늘 루틴에 추가해줘"처럼 말씀해 주세요.';
  const at = new Date('2026-12-29T13:00:00').getTime();
  for (const [l, D] of [['ko', null], ['en', EN], ['ja', JA], ['zh', ZH]] as const) {
    const [meal, move] = [...(D ? D[say] : say).matchAll(/["「“]([^"」”]+)["」”]/g)].map((m) => m[1]);
    assert.equal(hearMeals(meal, at)[0]?.foods.length, 2, `${l} ${meal}`);
    const c: MoveCtx = { plan, today: 0, ids: plan.days[0].ids, place: 'gym', pain: [], show: (x) => D?.[x] ?? x };
    assert.deepEqual(hearMove(move, c)?.add, ['pushup'], `${l} ${move}`);
  }
  for (const q of ['add the meals I told you about to my diet', 'log what I ate today', '今まで話した食事を食事タブに追加して', '把我刚才说的饮食加到饮食页']) assert.equal(applyAsk(q), 'diet', q);
});
