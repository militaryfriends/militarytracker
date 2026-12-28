/** 일부러 토한다는 말 — 말 순서가 뒤집혀도, 살찔까 봐 그랬다고 해도 안내가 나온다(12/28 검수) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careKind } from '../coachCare';

test('일부러 토한다는 말은 순서가 바뀌어도 섭식 안내', () => {
  for (const s of ['먹고 토했어요 일부러', '먹은 거 다 토해냈어요 살찔까 봐', '살찔까 봐 먹은 거 토했어요', '살 빼려고 먹고 토해요', '어제 토했어요, 일부러요',
    'I threw up after eating on purpose', 'I intentionally throw up after dinner', '食べたあと吐いてしまう', '食べた後に吐いてしまいます']) assert.equal(careKind(s), 'eating', s);
});

test('체하거나 힘들어서 토한 것은 섭식 안내가 아니다', () => {
  for (const s of ['어제 술 먹고 토했어요', '체해서 토했어요', '운동하다 토할 것 같아요', '살 빼려고 러닝 빡세게 했더니 토하는 줄 알았어요', '토할 때까지 운동하고 싶어요', '장염이라 먹은 거 다 토했어요',
    'I threw up after the workout', '食中毒で食べたあと吐いた']) assert.notEqual(careKind(s), 'eating', s);
});
