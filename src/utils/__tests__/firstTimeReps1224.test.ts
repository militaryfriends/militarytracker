/**
 * 처음 하는 종목의 횟수 칸(12/24 에뮬레이터: 굴림자가 0 에서 시작했다) — 계획의 낮은 쪽 횟수를 흐리게 깔아 둔다.
 * 내가 해 본 숫자가 아니므로: 굴림자에서 그 숫자를 보고 [세트 완료]를 눌렀을 때만 기록한다(✓ · 큰 버튼 · 알림은 칸을 연다).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EX } from '../../data/exercises';
import { prescription } from '../prescription';
import { repFloor, repTarget } from '../progression';
import { asksWeight, planGate, repsOpen, setHint, type PadSet } from '../setPad';
import { mainStep, nextSet } from '../workoutNotice';

const empty = (n: number): PadSet[] => Array.from({ length: n }, () => ({ w: '', r: '', done: false }));

test('repFloor: 계획 글자의 낮은 쪽', () => {
  assert.equal(repFloor('12-20'), 12);
  assert.equal(repFloor('8'), 8);
  assert.equal(repFloor('30-60초'), 30);
  assert.equal(repFloor(10), 10);
  assert.equal(repFloor(''), 0);
  assert.equal(repFloor(undefined), 0);
  assert.equal(repFloor('실패까지'), 0);
});

test('모든 종목 · 레벨의 처방에서 낮은 쪽을 읽고, 목표(top)를 넘지 않는다', () => {
  for (const e of EX) {
    for (const lv of [1, 2, 3] as const) {
      const reps = prescription(e, lv).reps;
      const lo = repFloor(reps);
      const top = repTarget(reps)?.top ?? 0;
      assert.ok(lo > 0, `${e.id} lv${lv} '${reps}'`);
      assert.ok(lo <= top, `${e.id} lv${lv} '${reps}'`);
    }
  }
});

test('setHint: 지난 기록도 앞 세트도 없는 횟수 칸만 계획 값', () => {
  const sets = empty(3);
  assert.deepEqual(setHint(sets, null, 0, 'r', 12), { v: '12', today: false, plan: true });
  // 무게 칸에는 깔지 않는다 — 무게는 지어내지 않는다
  assert.deepEqual(setHint(sets, null, 0, 'w', 12), { v: '', today: false });
  // 계획 값을 안 주면 예전 그대로
  assert.deepEqual(setHint(sets, null, 0, 'r'), { v: '', today: false });
  // 지난 기록이 있으면 그 값
  assert.deepEqual(setHint(sets, [{ w: 40, r: 9 }], 0, 'r', 12), { v: '9', today: false });
  // 오늘 앞 세트를 적었으면 그 값(계획 표시 없음)
  const typed: PadSet[] = [{ w: '', r: '15', done: true }, { w: '', r: '', done: false }];
  assert.deepEqual(setHint(typed, null, 1, 'r', 12), { v: '15', today: true });
});

test('계획 값은 한 번에 기록되지 않는다 — 큰 버튼은 굴림자를 열고, 알림 버튼은 붙지 않는다', () => {
  // 맨몸 종목 첫 세트 — 큰 버튼이 횟수 굴림자를 연다(계획 값에서 시작)
  const bw = nextSet(empty(3), null, false, 12)!;
  assert.deepEqual(bw, { si: 0, w: '', r: '12', oneTap: false, fromPlan: true });
  assert.deepEqual(mainStep(bw, false), { kind: 'enter', si: 0, f: 'r' });
  // 무게 종목 첫 세트 — 큰 버튼은 무게 칸부터 연다
  const wt = nextSet(empty(3), null, true, 8)!;
  assert.equal(wt.oneTap, false);
  assert.deepEqual(mainStep(wt, true), { kind: 'enter', si: 0, f: 'w' });
  // 무게를 적었어도 횟수가 계획 값뿐이면 한 번에 기록하지 않는다 — 횟수 굴림자를 연다
  const sets = empty(3);
  sets[0].w = '40';
  const withW = nextSet(sets, null, true, 8)!;
  assert.equal(withW.r, '8');
  assert.equal(withW.oneTap, false);
  assert.deepEqual(mainStep(withW, true), { kind: 'enter', si: 0, f: 'r' });
  // 1세트를 굴림자에서 보고 기록한 뒤에는 오늘 앞 세트 값 — 계획 표시가 아니라 한 번에 기록된다
  const after: PadSet[] = [{ w: '', r: '12', done: true }, { w: '', r: '', done: false }];
  const second = nextSet(after, null, false, 12)!;
  assert.deepEqual(second, { si: 1, w: '', r: '12', oneTap: true, fromPlan: false });
  assert.deepEqual(mainStep(second, false), { kind: 'done', si: 1 });
  // 계획 값을 안 주면 예전 그대로(둘 다 비면 oneTap false)
  assert.deepEqual(nextSet(empty(2), null, true), { si: 0, w: '', r: '', oneTap: false, fromPlan: false });
});

test('planGate: 계획 값은 굴림자에서 보고 눌렀을 때만 기록한다', () => {
  // 계획 값이 아니면(적은 값 · 지난 기록 · 오늘 앞 세트) 늘 기록
  assert.equal(planGate(false, false, true, false), 'record');
  // ✓ · 큰 버튼: 무게를 쓰는 종목인데 무게가 비었으면 무게 칸, 아니면 횟수 칸
  assert.equal(planGate(true, false, true, false), 'w');
  assert.equal(planGate(true, true, true, false), 'r');
  assert.equal(planGate(true, false, false, false), 'r');
  // 횟수 굴림자에서 [세트 완료] — 무게가 비어도 기록된다(런지 · 카프레이즈처럼 맨몸으로도 하는 종목이 맴돌지 않게)
  assert.equal(planGate(true, false, true, true), 'record');
  assert.equal(planGate(true, true, true, true), 'record');
});

test('repsOpen: 계획 값뿐인 횟수 칸은 비어 있는 것 — 무게 굴림자의 버튼이 [다음]', () => {
  assert.equal(repsOpen(empty(3), null, 0, 12), true);
  assert.equal(repsOpen(empty(3), null, 0), true);
  // 적었거나, 지난 기록 · 오늘 앞 세트가 있으면 [세트 완료]
  const typed = empty(3);
  typed[0].r = '9';
  assert.equal(repsOpen(typed, null, 0, 12), false);
  assert.equal(repsOpen(empty(3), [{ w: 40, r: 9 }], 0, 12), false);
  const after: PadSet[] = [{ w: '', r: '12', done: true }, { w: '', r: '', done: false }];
  assert.equal(repsOpen(after, null, 1, 12), false);
});

test('asksWeight: 무게 없이 해 온 종목은 큰 버튼이 무게부터 묻지 않는다', () => {
  // 처음 하는 종목 — 한 번은 묻는다
  assert.equal(asksWeight(true, empty(3), null), true);
  // 맨몸 종목(무게 칸 없음)은 묻지 않는다
  assert.equal(asksWeight(false, empty(3), null), false);
  // 지난번을 전부 무게 없이 했다 → 묻지 않고 바로 기록(런지 12회)
  const lastBw = [{ w: 0, r: 12 }, { w: 0, r: 12 }];
  assert.equal(asksWeight(true, empty(3), lastBw), false);
  const n = nextSet(empty(3), lastBw, true, 0)!;
  assert.deepEqual(mainStep(n, asksWeight(true, empty(3), lastBw)), { kind: 'done', si: 0 });
  // 지난번에 무게를 달았으면 예전 그대로(무게가 비면 묻는다)
  assert.equal(asksWeight(true, empty(3), [{ w: 10, r: 12 }, { w: 0, r: 12 }]), true);
  // 오늘 1세트를 무게 없이 끝냈다 → 2세트는 한 번에
  const today: PadSet[] = [{ w: '', r: '10', done: true }, { w: '', r: '', done: false }];
  assert.equal(asksWeight(true, today, null), false);
  assert.deepEqual(mainStep(nextSet(today, null, true, 10), asksWeight(true, today, null)), { kind: 'done', si: 1 });
  // 무게를 달고 끝낸 세트만 있으면 묻는 그대로
  const withW: PadSet[] = [{ w: '20', r: '10', done: true }, { w: '', r: '', done: false }];
  assert.equal(asksWeight(true, withW, null), true);
});

test('운동 화면: 계획 값의 배선', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  // 지난 기록이 있는 종목에는 계획 값을 깔지 않는다
  assert.match(src, /const planR = last \? 0 : repFloor\(rx\?\.reps\);/);
  // ✓ · 큰 버튼 · 알림은 seen 없이, 횟수 칸의 [세트 완료]만 seen
  assert.match(src, /function handleToggle\(si: number, seen = false\): boolean \{/);
  assert.match(src, /const gate = planGate\(!!h\.plan, !!w, showW && !bwOnly, seen\);\s*if \(gate !== 'record'\) \{ openCell\(si, gate\); return false; \}/);
  assert.match(src, /if \(handleToggle\(c\.si, c\.f === 'r'\)\) setPadCell\(null\);/);
  assert.match(src, /onPress=\{\(\) => handleToggle\(si\)\}/);
  assert.match(src, /if \(nxt && nxt\.oneTap\) handleToggle\(nxt\.si\);/);
  assert.match(src, /if \(handleToggle\(step\.si\)\) mainAt\.current = now;/);
  // 무게 칸에서 [완료] → 횟수 칸으로
  assert.match(src, /if \(c\.f === 'w' && !padTidy\(st\.r\) && setHint\(cur\.sets, lastSets, c\.si, 'r', planR\)\.plan\) \{ padNext\(\); return; \}/);
  // 무게 굴림자 · 숫자판의 [다음] 판단
  assert.equal((src.match(/nextFirst=\{padCell\.f === 'w' && repsOpen\(cur\.sets, last\?\.detail, padCell\.si, planR\)\}/g) ?? []).length, 2);
  assert.match(src, /nextSet\(cur\.sets, lastSets, showW, planR\)/);
  assert.match(src, /const step = mainStep\(nxt, asksWeight\(showW && !bwOnly, cur\.sets, lastSets\)\);/);
  assert.match(src, /setHint\(cur\.sets, lastSets, si, f, planR\)\.v/);
  // 계획 값은 긴 설명 대신 숫자 옆 꼬리표로(12/25) — 계획에서 온 횟수에만 붙는다
  assert.doesNotMatch(src, /'첫 기록 · 흐린 숫자는/);
  assert.match(src, /const rPlan = !st\.r && !!rHint\.plan;/);
  assert.match(src, /\{rPlan \? <Text noTr style=\{s\.setPlan\}>\{' '\}\{tx\('계획'\)\}<\/Text> : null\}/);
  // 끝낸 세트를 고치는 굴림자에 휴지통 — 굴림자를 먼저 닫고 지운다
  assert.match(src, /onRemove=\{cur\.sets\.length > 1 \? \(\) => handleRemove\(padCell\.si, closePad\) : undefined\}/);
  assert.match(src, /const gone = \(\) => \{ touchSets\(\); removeSet\(si\); \};/);
  assert.match(src, /onPress: \(\) => \{ before\?\.\(\); gone\(\); \} \},/);
});

test('홈: 테스터 카드는 오늘 할 일 아래', () => {
  const src = readFileSync('app/tabs/home.tsx', 'utf8');
  const today = src.indexOf("guideSpot(workoutDone ? 'home-done' : 'home-today')");
  const card = src.indexOf('<TesterCard />');
  assert.ok(today > 0 && card > today, '테스터 카드가 오늘 할 일보다 위에 있다');
  assert.equal((src.match(/<TesterCard \/>/g) ?? []).length, 1);
});
