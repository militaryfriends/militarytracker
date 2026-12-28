/** 세트 시작 · 하는 중 표시, 운동 잠깐 접어 두기(12/26 대표) */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { AUTO_SET_MAX_MS, AUTO_SET_MS, onAt, setPhase, noticeTime } from '../setPhase';

const read = (p: string) => readFileSync(p, 'utf8');
const T = 1_000_000_000;
const p = (o: Partial<Parameters<typeof setPhase>[0]>) => setPhase({ restEndsAt: null, on: null, now: T, ...o });

test('첫 세트: 시작을 누르기 전에는 세트 차례, 누르면 하는 중', () => {
  assert.deepEqual(p({}), { phase: 'ready', since: null, rested: false, flipAt: null });
  assert.deepEqual(p({ on: T - 24_000 }), { phase: 'doing', since: T - 24_000, rested: false, flipAt: null });
});

test('쉬는 중 → 끝나면 세트 차례 → 안 눌러도 20초 뒤에는 하는 중(버튼을 두 번 누르지 않게)', () => {
  const end = T;
  assert.equal(p({ restEndsAt: end, now: end - 1 }).phase, 'rest');
  assert.deepEqual(p({ restEndsAt: end, now: end }), { phase: 'ready', since: null, rested: true, flipAt: end + AUTO_SET_MS });
  assert.equal(p({ restEndsAt: end, now: end + AUTO_SET_MS - 1 }).phase, 'ready');
  // 시간은 쉬는 시간이 끝난 때부터 센다
  assert.deepEqual(p({ restEndsAt: end, now: end + AUTO_SET_MS }), { phase: 'doing', since: end, rested: false, flipAt: end + AUTO_SET_MAX_MS });
  // 오래 손대지 않았으면 다시 세트 차례
  assert.equal(p({ restEndsAt: end, now: end + AUTO_SET_MAX_MS }).phase, 'ready');
});

test('접어 둔 동안에는 세트를 하고 있다고 보지 않고, 돌아오면 그때부터 20초를 센다', () => {
  const end = T;
  assert.deepEqual(p({ restEndsAt: end, now: end + 300_000, away: true }), { phase: 'ready', since: null, rested: true, flipAt: null });
  const back = end + 300_000;
  assert.equal(p({ restEndsAt: end, now: back + 5_000, backAt: back }).phase, 'ready');
  assert.deepEqual(p({ restEndsAt: end, now: back + AUTO_SET_MS, backAt: back }).since, back);
  // 쉬는 중에 돌아왔으면 쉬는 시간이 끝난 때부터
  assert.equal(p({ restEndsAt: end, now: end + 1_000, backAt: end - 30_000 }).flipAt, end + AUTO_SET_MS);
});

test('시작을 누른 것은 그 세트에만 — 다른 세트 · 다른 종목 · 깨진 저장본이면 없던 일', () => {
  const on = { ex: 'bench', si: 1, at: T };
  assert.equal(onAt(on, 'bench', 1), T);
  assert.equal(onAt(on, 'bench', 2), null);
  assert.equal(onAt(on, 'squat', 1), null);
  assert.equal(onAt(on, 'bench', -1), null);
  for (const bad of [null, undefined, {}, 'x', { ...on, at: 'a' }, { ...on, at: NaN }, { ...on, at: 0 }]) assert.equal(onAt(bad, 'bench', 1), null);
});

test('저장소: 시작하면 쉬는 시간이 끝나고, 세트를 완료하거나 종목을 옮기면 하는 중 표시가 내려간다', () => {
  const s = read('src/stores/appStore.ts');
  assert.match(s, /set\(\{ session: \{ \.\.\.s, restEndsAt: null, lastActiveAt: now, setOn: \{ ex: ex\.id, si, at: now \} \} \}\);/);
  assert.match(s, /setOn: null,\s*\},\s*\}\);\s*\},\s*addSet/);
  assert.match(s, /idx !== s\.exIdx && s\.setOn \? \{ setOn: null \} : \{\}/);
});

test('운동 화면: 시작 직후의 누름이 세트 완료가 되지 않고, 건너뛰기도 시작과 같은 길', () => {
  const sp = read('src/components/SessionPlayer.tsx');
  assert.match(sp, /beginSet\(nxt\.si\);\s*mainAt\.current = Date\.now\(\);/);
  assert.equal(sp.split('onSkip={skipRest}').length - 1, 2);
  assert.match(sp, /if \(nxt\) startSet\(\);\s*else stopRest\(\);/);
});

test('접어 두기: 묻지 않고 접고, 화면은 지우지 않는다(타이머 · 알림이 돈다). 저장 안 하고 나가기는 끝내기 창에 있고 한 번 더 묻는다', () => {
  const sp = read('src/components/SessionPlayer.tsx');
  assert.match(sp, /function hide\(\) \{\s*closePad\(\);\s*setPicker\(null\);\s*dockSession\(\);\s*\}/);
  assert.match(sp, /pointerEvents=\{docked \? 'none' : 'auto'\}/);
  assert.match(sp, /if \(!onTabs\.current \|\| dockedRef\.current\) return false;/);
  assert.match(sp, /\{ text: '저장하지 않고 나가기', style: 'destructive', onPress: \(\) => askDiscard\(n\) \}/);
  const layout = read('app/tabs/_layout.tsx');
  assert.match(layout, /const overlay = \(!!session && !docked\) \|\| !!summary;/);
  assert.match(layout, /\{session && <SessionPlayer \/>\}/);
  // 탭 화면의 아래 여백이 '운동 중' 한 줄만큼 늘어난다
  assert.match(read('src/components/TabBar.tsx'), /\(docked \? MINI_H \+ MINI_GAP : 0\)/);
});

test('나갈 때 알림의 시간은 화면과 같은 규칙 — [시작]을 안 눌러도 센다(12/28)', () => {
  const end = 1_000_000_000_000;
  const n = (o: Partial<Parameters<typeof noticeTime>[0]>) => noticeTime({ restEndsAt: null, on: null, now: end, ...o });
  // [시작]을 누른 세트
  assert.deepEqual(n({ on: end - 5_000 }), { doing: true, since: end - 5_000 });
  // 쉬는 시간이 끝나고 20초가 지나 화면이 저절로 '하는 중' — 예전에는 알림에 시간이 없었다
  assert.deepEqual(n({ restEndsAt: end, now: end + AUTO_SET_MS + 1_000 }), { doing: true, since: end });
  // 휴식이 막 끝났을 때 나가면 끝난 때부터 센다(글자는 '세트 차례' 그대로)
  assert.deepEqual(n({ restEndsAt: end, now: end + 3_000 }), { doing: false, since: end });
  // 쉬는 중에는 줄어드는 시간이 따로 있다. 첫 세트 앞 · 10분 넘게 손대지 않은 운동에는 시간이 없다
  assert.deepEqual(n({ restEndsAt: end + 30_000 }), { doing: false, since: null });
  assert.deepEqual(n({}), { doing: false, since: null });
  assert.deepEqual(n({ restEndsAt: end, now: end + AUTO_SET_MAX_MS + 1 }), { doing: false, since: null });
  // 접어 두고 다른 탭을 보던 중이면 세트를 하고 있다고 하지 않는다. 휴식이 끝난 지 얼마인지만
  assert.deepEqual(n({ restEndsAt: end, now: end + 60_000, away: true }), { doing: false, since: end });
});
