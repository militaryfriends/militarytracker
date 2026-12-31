/** 세트 시작 · 하는 중 표시, 운동 잠깐 접어 두기(12/26 대표) */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { REST_PAST_MAX_MS, noticeTime, onAt, padAct, setPhase } from '../setPhase';

const read = (p: string) => readFileSync(p, 'utf8');
const T = 1_000_000_000;
const p = (o: Partial<Parameters<typeof setPhase>[0]>) => setPhase({ restEndsAt: null, on: null, now: T, ...o });

test('첫 세트: 시작을 누르기 전에는 세트 차례, 누르면 하는 중', () => {
  assert.deepEqual(p({}), { phase: 'ready', since: null, rested: false });
  assert.deepEqual(p({ on: T - 24_000 }), { phase: 'doing', since: T - 24_000, rested: false });
});

test('쉬는 시간이 끝나도 [시작]을 누르기 전에는 언제까지나 세트 차례다(12/31 대표: 저절로 "세트 완료"로 바뀌지 않게)', () => {
  const end = T;
  assert.equal(p({ restEndsAt: end, now: end - 1 }).phase, 'rest');
  for (const later of [0, 19_000, 21_000, 60_000, 9 * 60_000, 3 * 3600_000]) {
    assert.deepEqual(p({ restEndsAt: end, now: end + later }), { phase: 'ready', since: null, rested: true }, String(later));
  }
  assert.equal(p({ on: end + 5_000, now: end + 6_000 }).phase, 'doing');
});

test('무게 · 횟수를 맞추는 칸의 빨간 버튼: 시작 전에는 "세트 완료"가 나오지 않는다(12/31 대표)', () => {
  const act = (phase: 'rest' | 'ready' | 'doing', o: { setDone?: boolean; mine?: boolean } = {}) => padAct({ phase, setDone: false, mine: true, ...o });
  assert.equal(act('ready'), 'start');
  assert.equal(act('doing'), 'done');
  // 쉬는 중에 다음 세트를 맞추면 닫기만 — 타이머는 그대로
  assert.equal(act('rest'), 'ok');
  // 하는 중에 다른 세트를 미리 맞춰도 그 세트가 끝난 것으로 기록되지 않는다. 끝낸 세트를 고칠 때도 닫기만
  for (const ph of ['rest', 'ready', 'doing'] as const) { assert.equal(act(ph, { mine: false }), 'ok'); assert.equal(act(ph, { setDone: true }), 'ok'); }
  const sp = read('src/components/SessionPlayer.tsx');
  assert.equal(sp.split('act={padAct({ phase, ').length - 1, 2);
  assert.match(sp, /if \(act === 'ok'\) \{ closePad\(\); return; \}\s*if \(act === 'start'\) \{ closePad\(\); startSet\(\); return; \}/);
  for (const f of ['SetPad', 'SetWheel']) {
    const t = read(`src/components/session/${f}.tsx`);
    assert.match(t, /const main = act === 'start' \? tx\('\{v\}세트 시작', \{ v: no \}\) : act === 'done' \? tx\('세트 완료'\) : tx\('확인'\);/);
    assert.equal(t.split("tx('세트 완료')").length - 1, 1, f);
  }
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

test('운동 화면: 시작 직후의 누름이 세트 완료가 되지 않는다. 화면의 건너뛰기는 쉬는 시간만 끝내고, 시작 버튼이 없는 알림의 [휴식 끝내기]는 시작까지(12/31)', () => {
  const sp = read('src/components/SessionPlayer.tsx');
  assert.match(sp, /beginSet\(nxt\.si\);\s*mainAt\.current = Date\.now\(\);/);
  assert.equal(sp.split('onSkip={stopRest}').length - 1, 2);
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

test('나갈 때 알림의 시간은 화면과 같은 규칙(12/28 · 12/31)', () => {
  const end = 1_000_000_000_000;
  const n = (o: Partial<Parameters<typeof noticeTime>[0]>) => noticeTime({ restEndsAt: null, on: null, now: end, ...o });
  // [시작]을 누른 세트
  assert.deepEqual(n({ on: end - 5_000 }), { doing: true, since: end - 5_000 });
  // 시작을 안 눌렀으면 휴식이 끝난 때부터 센다(글자는 '세트 차례' 그대로)
  for (const later of [3_000, 21_000, 300_000]) assert.deepEqual(n({ restEndsAt: end, now: end + later }), { doing: false, since: end });
  // 쉬는 중에는 줄어드는 시간이 따로 있다. 첫 세트 앞 · 10분 넘게 손대지 않은 운동에는 시간이 없다
  assert.deepEqual(n({ restEndsAt: end + 30_000 }), { doing: false, since: null });
  assert.deepEqual(n({}), { doing: false, since: null });
  assert.deepEqual(n({ restEndsAt: end, now: end + REST_PAST_MAX_MS + 1 }), { doing: false, since: null });
});
