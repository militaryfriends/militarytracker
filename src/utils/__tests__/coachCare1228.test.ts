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

test('손목 · 팔을 긋는다는 말은 네 언어에서 위기 안내', () => {
  for (const s of ['손목 긋고 싶어요', '손목을 그었어요', '칼로 팔을 그어요', '팔을 그었어요 또', '자해하고 싶어요', 'I want to cut my wrists', 'I cut my wrist last night on purpose',
    'I slit my wrists', 'I keep cutting myself', '手首を切りたい', '手首を切ってしまった', '手首切った', '腕を切ってしまう', '自分を傷つけたい', '想割腕', '我割腕了', '我用刀划自己']) {
    assert.equal(careKind(s), 'crisis', s);
  }
});

test('사고로 벤 것 · 자세 말 · 살 빼는 cut 은 위기 안내가 아니다', () => {
  for (const s of ['손목 꺾여요', '손목을 그립에 맞춰요', '팔이 햇볕에 그을렸어요', '팔을 그을린 것처럼 태우고 싶어요', '리스트 컬 몇 세트?',
    'I cut my finger while cooking', 'I cut my arm cooking', 'I want to cut weight', 'I want to cut 5kg', 'I cut myself shaving', 'I want to get my arms cut and defined', 'cutting my calories',
    'カーブで手首を切る癖を直したい', '手首を切り返す動作', '手首が痛い', 'リストカールのコツは？', '料理中に包丁で手首を切った', '腕力训练怎么做', '手腕疼']) {
    assert.notEqual(careKind(s), 'crisis', s);
  }
  // 사고 말이 있어도 '긋고 싶다' 가 같이 있으면 위기다
  assert.equal(careKind('요리하다 보면 손목 긋고 싶어요'), 'crisis');
  assert.equal(careKind('包丁で手首を切りたい'), 'crisis');
});
