/**
 * 상단바(알림)에서 운동 이어 가기(12/23) — 알림 글과 '버튼 한 번으로 기록되는가' 판정(src/utils/workoutNotice.ts),
 * 그리고 알림 버튼이 붙어 있는지 소스 확인. 실제 알림이 뜨는지는 실기기에서 본다(여기서는 못 본다).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clockAt, moreRest, nextSet, setLine } from '../workoutNotice';
import type { PadSet } from '../setPad';

const S = (w: string, r: string, done = false): PadSet => ({ w, r, done });

test('다음 세트 — 완료하지 않은 첫 세트, 칸에 적은 값 그대로', () => {
  const n = nextSet([S('80', '10', true), S('82.5', '8'), S('', '')], null, true);
  assert.deepEqual(n, { si: 1, w: '82.5', r: '8', oneTap: true });
});

test('다음 세트 — 빈 칸은 화면에 흐리게 보이던 값(오늘 앞 세트 → 지난 기록)으로 채운다', () => {
  // 오늘 1세트를 80×10 으로 끝냈으면 2세트는 그 값
  assert.deepEqual(nextSet([S('80', '10', true), S('', '')], null, true), { si: 1, w: '80', r: '10', oneTap: true });
  // 오늘 적은 게 없으면 지난 기록의 같은 세트
  assert.deepEqual(nextSet([S('', ''), S('', '')], [{ w: 60, r: 12 }, { w: 60, r: 10 }], true), { si: 0, w: '60', r: '12', oneTap: true });
});

test('다음 세트 — 값이 하나도 없으면 버튼 한 번으로 기록하지 않는다(화면의 ✓ 와 같은 조건)', () => {
  const n = nextSet([S('', ''), S('', '')], null, true);
  assert.equal(n?.oneTap, false);
  assert.deepEqual([n?.w, n?.r], ['', '']);
});

test('다음 세트 — 맨몸 종목(무게 칸 없음)은 지난 무게를 끌어오지 않는다', () => {
  const n = nextSet([S('', '')], [{ w: 20, r: 15 }], false);
  assert.deepEqual(n, { si: 0, w: '', r: '15', oneTap: true });
});

test('다음 세트 — 세트를 다 끝냈으면 null', () => {
  assert.equal(nextSet([S('80', '10', true), S('80', '9', true)], null, true), null);
  assert.equal(nextSet([], null, true), null);
});

test('세트 한 줄 — 무게 × 횟수, 맨몸은 횟수만, 값이 없으면 빈 글', () => {
  assert.equal(setLine('80', '10', '회'), '80kg × 10회');
  assert.equal(setLine('62.5', '8', '회'), '62.5kg × 8회');
  assert.equal(setLine('', '15', '회'), '15회');
  assert.equal(setLine('', '40', '초'), '40초');
  assert.equal(setLine('80', '', '회'), '80kg');
  assert.equal(setLine('', '', '회'), '');
});

test('휴식이 끝나는 시각 — 그 기기 시각 HH:MM:SS, 두 자리', () => {
  const t = new Date(2026, 11, 23, 9, 5, 7).getTime();
  assert.equal(clockAt(t), '09:05:07');
  assert.equal(clockAt(new Date(2026, 11, 23, 22, 41, 30).getTime()), '22:41:30');
});

test('[+30초] — 쉬는 중이면 남은 시간에 더하고, 끝났거나 쉬지 않으면 새로 잰다', () => {
  const now = 1_000_000;
  assert.deepEqual(moreRest(now + 42_000, now), { left: 42 });
  assert.equal(moreRest(now - 5_000, now), 'start');
  assert.equal(moreRest(now, now), 'start');
  assert.equal(moreRest(null, now), 'start');
  assert.equal(moreRest(undefined, now), 'start');
});

test('알림 버튼이 붙어 있다 — 휴식 끝 알림 · 운동 중 표시 · 운동 화면이 듣는다', () => {
  const rem = readFileSync('src/services/reminders.ts', 'utf8');
  // 버튼 세 개와 묶음 세 개
  for (const id of ['mt-set-done', 'mt-rest-more', 'mt-rest-skip', 'mt-set-v1', 'mt-rest-v1', 'mt-more-v1']) {
    assert.ok(rem.includes(`'${id}'`), id);
  }
  // 버튼은 앱을 앞으로 가져오지 않는다(유튜브를 보던 채로)
  assert.match(rem, /opensAppToForeground: false/);
  // 휴식 끝 알림에 묶음이 붙는다
  assert.match(rem, /categoryIdentifier: oneTap \? CAT_SET : CAT_MORE/);
  // 운동 중 표시는 휴식 끝 알림과 이름이 달라야 한다 — 같으면 예약된 휴식 끝 알림을 갈아치운다
  const ids = [...rem.matchAll(/const (REST_ID|LIVE_ID) = '([^']+)'/g)].map((m) => m[2]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  // 운동 중 표시는 조용히(소리 없음), 앱을 보고 있을 때는 띄우지 않는다
  assert.match(rem, /sound: false/);
  assert.match(rem, /tag === REST_TAG \|\| tag === LIVE_TAG/);

  const sp = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.match(sp, /onWorkoutAction\(/);
  assert.match(sp, /AppState\.addEventListener\('change'/);
  assert.match(sp, /showWorkoutNotice\(/);
  assert.match(sp, /clearWorkoutNotice\(\)/);
  // [세트 완료]는 화면의 ✓ 와 같은 길(handleToggle)로 간다 — 따로 기록하는 길을 만들지 않는다
  assert.match(sp, /if \(nxt && nxt\.oneTap\) handleToggle\(nxt\.si\)/);
});

test('3분 무응답 알림 — 휴식 끝 알림과 따로 예약하고, 제 시간에 끝난 휴식에는 남긴다', () => {
  const rem = readFileSync('src/services/reminders.ts', 'utf8');
  assert.match(rem, /export const REST_NUDGE_SEC = 180;/);
  assert.match(rem, /const NUDGE_ID = 'mt-rest-nudge';/);
  // 휴식 끝 시각 + 3분에 한 번
  assert.match(rem, /seconds: left \+ REST_NUDGE_SEC/);
  // 새 휴식을 예약할 때는 앞 휴식의 것을 지운다
  assert.match(rem, /await dropNudge\(n\);\s*const seconds = /);
  // 건너뛰기 · 운동 종료(keepNudge 없음)에는 같이 지운다
  assert.match(rem, /if \(!o\?\.keepNudge\) await dropNudge\(n\);/);
  const sp = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.match(sp, /cancelRestAlert\(\{ keepNudge: ended \}\)/);
  // 앱으로 돌아오면 필요 없다
  assert.match(sp, /void cancelRestNudge\(\)/);
});
