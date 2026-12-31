/** 10명 시뮬레이션(12/30)에서 나온 것: 가슴 답답함은 데이터 동의보다 먼저 · 걷던 시간은 앱이 꺼져도 남는다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { alarmFirst } from '../coachAsk';
import { toneBlock, toneOf } from '../../../functions/src/coach/tone';
import { readHeld } from '../cardioHold';

test('가슴 · 숨 · 쓰러짐은 바로 답하고, 운동 이야기는 지금처럼 코치에게 간다', () => {
  for (const s of ['계단 올라가다 가슴이 답답하고 식은땀이 나는데', '가슴 통증이 있어요', '숨이 막혀요', '운동하다 기절했어요', '가슴이 너무 아파요', '쓰러질 것 같아요']) assert.ok(alarmFirst(s), s);
  for (const s of ['가슴 운동 뭐 해요?', '가슴에 자극이 안 와요', '가슴이 아픈데 근육통이겠죠', '벤치하면 어깨가 아파요', '자세를 의식해서 하는데', '숨 고르고 다시 할게요', '팔굽혀펴기 하다 지쳐 쓰러스트']) assert.equal(alarmFirst(s), false, s);
});

test('하던 유산소: 여섯 시간 안, 같은 종목, 1분 넘은 것만', () => {
  const now = Date.parse('2027-01-10T20:00:00Z'); const min = 60_000;
  const v = (o: object) => JSON.stringify({ id: 'a', acc: 0, runFrom: now - 30 * min, at: now - 30 * min, ...o });
  assert.deepEqual(readHeld(v({}), 'a', now), { acc: 0, runFrom: now - 30 * min });
  assert.deepEqual(readHeld(v({ acc: 5 * min, runFrom: null }), 'a', now), { acc: 5 * min, runFrom: null });
  assert.equal(readHeld(v({}), 'b', now), null);
  assert.equal(readHeld(v({ at: now - 7 * 60 * min }), 'a', now), null);
  assert.equal(readHeld(v({ runFrom: now - 20_000 }), 'a', now), null);
  for (const bad of [null, '', '{', '{}', v({ acc: 'x' }), v({ runFrom: now + min })]) assert.equal(readHeld(bad, 'a', now), null, String(bad));
});

test('코치 화면: 동의 전이면 먼저 답한다. 서버의 정해 둔 글과 같은 글이다', () => {
  const s = readFileSync('app/tabs/coach.tsx', 'utf8');
  assert.match(s, /if \(alarmFirst\(text\) && !\(await hasAiConsent\(\)\)\)/);
  assert.ok(s.indexOf('alarmFirst(text)') < s.indexOf('await askCoach('));
  const server = readFileSync('functions/src/coach/intent.ts', 'utf8').replace(/'\s*\+\s*'/g, '');
  assert.ok(server.includes(/content: t\('(말씀하신 증상은[^']+)'\)/.exec(s)![1]));
});

test('고른 목표가 먼저 골라져 있고, 홈 창에서 무료를 시작해도 그 목표로 이어진다', () => {
  assert.match(readFileSync('app/project/index.tsx', 'utf8'), /const sel = picked \?\? mine \?\? cards\.find/);
  const s = readFileSync('app/subscribe.tsx', 'utf8');
  assert.ok(s.indexOf('savedGoal() : null') < s.indexOf("showAlert('완료', done, [{ text: '확인'"));
  assert.match(s, /inTrial && !isAdmin && playAsks/);
});

test('존댓말도 코치에게 말해 준다', () => {
  assert.match(toneBlock(toneOf({})) ?? '', /존댓말로 답한다/);
  assert.match(toneBlock(toneOf({ form: 'casual' })) ?? '', /반말로 답한다/);
  assert.equal(toneBlock(toneOf({}), 'en'), null);
});
