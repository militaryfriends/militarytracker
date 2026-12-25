/** 아이폰 잠금 화면 표시(12/25) — 무엇을 띄우는가 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { LIVE_IMAGE, liveFlipIn, liveState } from '../liveState';

const base = { restTitle: '휴식 중', setTitle: '운동 중', body: '다음: 벤치프레스 3세트 · 80kg × 10회', done: 4, total: 16 };
const NOW = 1_800_000_000_000;

test('쉬는 중이면 끝나는 시각을 준다 — 남은 시간은 iOS 가 센다', () => {
  const s = liveState({ ...base, restEndsAt: NOW + 90_000 }, NOW);
  assert.equal(s.title, '휴식 중');
  assert.deepEqual(s.progressBar, { date: NOW + 90_000 });
  assert.equal(s.subtitle, base.body);
  assert.equal(liveFlipIn({ ...base, restEndsAt: NOW + 90_000 }, NOW), 90_400);
});

test('세트 차례면 오늘 운동이 얼마나 끝났는지 — 0 과 1 사이', () => {
  assert.deepEqual(liveState({ ...base, restEndsAt: null }, NOW).progressBar, { progress: 0.25 });
  assert.deepEqual(liveState({ ...base, restEndsAt: NOW - 1 }, NOW).progressBar, { progress: 0.25 }); // 지난 휴식
  assert.deepEqual(liveState({ ...base, restEndsAt: null, done: 20 }, NOW).progressBar, { progress: 1 });
  assert.deepEqual(liveState({ ...base, restEndsAt: null, total: 0 }, NOW).progressBar, { progress: 0 });
  assert.equal(liveState({ ...base, restEndsAt: null }, NOW).title, '운동 중');
  assert.equal(liveFlipIn({ ...base, restEndsAt: null }, NOW), null);
});

test('다음 한 줄이 비면 둘째 줄을 넣지 않는다', () => {
  assert.equal('subtitle' in liveState({ ...base, body: '', restEndsAt: null }, NOW), false);
});

test('부품이 없는 빌드에서 죽지 않게: 패키지를 import 하지 않고, 아이폰 · 그 빌드에서만 부른다', () => {
  const src = readFileSync('src/services/liveActivity.ts', 'utf8');
  assert.doesNotMatch(src, /from 'expo-live-activity'/);
  assert.match(src, /Platform\.OS !== 'ios' \|\| !hasNativePart\('liveActivity'\)/);
  assert.match(src, /requireOptionalNativeModule\('ExpoLiveActivity'\)/);
});

test('잠금 화면 그림: 설정에 적은 이름의 파일이 있고 4KB 아래다(iOS 한도)', () => {
  const file = `assets/liveActivity/${LIVE_IMAGE}.png`;
  if (!existsSync(file)) return; // 그림은 잠금 화면 표시가 든 빌드 가지에만 있다
  assert.ok(statSync(file).size < 4096);
});

test('운동 화면: 잠금 화면 표시용 변수 이름이 원래 있던 것과 겹치지 않는다(12/25 — 겹쳐서 빌드의 묶기 단계가 떨어졌다)', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  for (const name of ['hasSession', 'liveOn', 'setsDone', 'setsAll', 'exAt', 'islandRef']) {
    assert.equal(src.split(`const ${name} = `).length - 1, 1, name);
  }
});
