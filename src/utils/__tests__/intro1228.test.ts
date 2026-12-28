// 첫 실행 인트로 시간표 — 폰이 바빠 늦어도 성별 고르기까지는 꼭 간다(12/28: 단추가 보이는데 안 눌리던 것), 소리는 늦은 만큼 건너뛰어 낸다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAPTICS, REST, SOUNDS, T, cues, lateSkip } from '../../components/intro/timeline';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('영상이 어디에 있든 고르기로 넘어가는 일은 늘 걸린다', () => {
  for (let from = 0; from <= 12; from += 0.05) {
    const c = cues(from);
    assert.ok(Number.isFinite(c.ready) && c.ready >= 0, `${from}`);
    assert.ok(near(c.ready, Math.max(0, T.ready - from)), `${from}`);
    assert.ok(c.videoLeft > 0, `끝 사진으로 꼭 덮는다 ${from}`); // 0 이면 toChoose 가 안 덮는다
    assert.ok(c.skipOn <= c.ready, '건너뛰기는 고르기보다 먼저');
  }
});

test('제때 시작하면 소리 둘과 진동 둘이 제 시각에', () => {
  const c = cues(0);
  assert.deepEqual(c.sounds, SOUNDS.map(([n, sec]) => ({ n, wait: sec, skip: 0 })));
  assert.deepEqual(c.haptics.map((h) => h.wait), HAPTICS.map(([sec]) => sec));
  assert.ok(near(c.videoLeft, T.end + 0.1 - T.ready));
});

test('늦게 시작하면 앞 소리를 버리지 않고 늦은 만큼 건너뛰어 지금 낸다', () => {
  const c = cues(0.9);
  assert.deepEqual(c.sounds[0], { n: 'beats', wait: 0, skip: 0.9 });
  assert.equal(c.sounds[1].n, 'step');
  assert.ok(near(c.sounds[1].wait, 1.73 - 0.9) && c.sounds[1].skip === 0);
  assert.deepEqual(cues(2.4).sounds.map((x) => x.n), ['step'], '들을 것이 없는 앞 소리는 내지 않는다');
  assert.deepEqual(cues(3.9).sounds, []);
});

test('지난 진동은 하지 않는다', () => {
  assert.equal(cues(1).haptics.length, 1);
  assert.equal(cues(3).haptics.length, 0);
});

test('영상이 멈칫해도 단추는 보이는 때에 눌린다 — 글자 시계로 센다(12/28 검수: 다 보이는데 1.6초 안 눌렸다)', () => {
  for (const from of [0, 0.15, 0.6, 1.1, 2, 3.2]) for (const shown of [from, from + 0.3, from + 1, from + 2]) {
    const c = cues(from, shown);
    // 글자 시계는 shown 에서 REST 까지, 영상이 REST 에 닿는 때까지 고르게 간다
    const at = (wait: number) => shown + (wait / (REST - from)) * (REST - shown);
    assert.ok(shown >= T.ready ? c.ready === 0 : near(at(c.ready), T.ready), `${from} ${shown}`);
    assert.ok(c.videoLeft > 0 && c.skipOn <= c.ready);
  }
});

test('걸어 둔 소리가 늦게 불리면 늦은 만큼 건너뛰어 낸다', () => {
  assert.equal(lateSkip('step', 0, 0.01), 0);
  assert.ok(near(lateSkip('step', 0, 1.17)!, 1.17));
  assert.ok(near(lateSkip('beats', 0.9, 0.5)!, 1.4));
  assert.equal(lateSkip('step', 0, 2), null);
});
