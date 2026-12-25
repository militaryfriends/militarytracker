/**
 * 상단바(알림)에서 운동 이어 가기(12/23) — 알림 글과 '버튼 한 번으로 기록되는가' 판정(src/utils/workoutNotice.ts),
 * 그리고 알림 버튼이 붙어 있는지 소스 확인. 실제 알림이 뜨는지는 실기기에서 본다(여기서는 못 본다).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clockAt, mainStep, moreRest, nextSet, setLine, tooSoon, restRingFits } from '../workoutNotice';
import type { PadSet } from '../setPad';

const S = (w: string, r: string, done = false): PadSet => ({ w, r, done });

test('다음 세트 — 완료하지 않은 첫 세트, 칸에 적은 값 그대로', () => {
  const n = nextSet([S('80', '10', true), S('82.5', '8'), S('', '')], null, true);
  assert.deepEqual(n, { si: 1, w: '82.5', r: '8', oneTap: true, fromPlan: false });
});

test('다음 세트 — 빈 칸은 화면에 흐리게 보이던 값(오늘 앞 세트 → 지난 기록)으로 채운다', () => {
  // 오늘 1세트를 80×10 으로 끝냈으면 2세트는 그 값
  assert.deepEqual(nextSet([S('80', '10', true), S('', '')], null, true), { si: 1, w: '80', r: '10', oneTap: true, fromPlan: false });
  // 오늘 적은 게 없으면 지난 기록의 같은 세트
  assert.deepEqual(nextSet([S('', ''), S('', '')], [{ w: 60, r: 12 }, { w: 60, r: 10 }], true), { si: 0, w: '60', r: '12', oneTap: true, fromPlan: false });
});

test('다음 세트 — 값이 하나도 없으면 버튼 한 번으로 기록하지 않는다(화면의 ✓ 와 같은 조건)', () => {
  const n = nextSet([S('', ''), S('', '')], null, true);
  assert.equal(n?.oneTap, false);
  assert.deepEqual([n?.w, n?.r], ['', '']);
});

test('다음 세트 — 맨몸 종목(무게 칸 없음)은 지난 무게를 끌어오지 않는다', () => {
  const n = nextSet([S('', '')], [{ w: 20, r: 15 }], false);
  assert.deepEqual(n, { si: 0, w: '', r: '15', oneTap: true, fromPlan: false });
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

test('휴식이 끝나는 시각 — 12시간 표기 + 오전/오후(자정 뒤 "00:10:08"이 타이머처럼 읽히던 것, 12/25)', () => {
  const at = (h: number, m: number, sec: number) => clockAt(new Date(2026, 11, 23, h, m, sec).getTime());
  assert.deepEqual(at(9, 5, 7), { pm: false, t: '9:05:07' });
  assert.deepEqual(at(22, 41, 30), { pm: true, t: '10:41:30' });
  assert.deepEqual(at(0, 10, 8), { pm: false, t: '12:10:08' });
  assert.deepEqual(at(12, 0, 0), { pm: true, t: '12:00:00' });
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
  // 안드로이드는 버튼이 앱을 열면서 기록한다(12/26, notifOpen1226.test), 아이폰은 앱을 열지 않는다
  assert.match(rem, /opensAppToForeground: BUTTON_OPENS_APP/);
  assert.match(rem, /export const BUTTON_OPENS_APP = Platform\.OS === 'android';/);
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

// ── 12/24 운동 화면 아래 큰 버튼(실제 운동 순서로 화면을 걸어 보고 고친 것) ──
test('큰 버튼 — 값이 있으면 한 번에 기록, 비었으면 그 칸부터 넣게 한다', () => {
  // 지난 기록이 있는 종목: 흐리게 보이던 값 그대로 기록
  const ref = [{ w: 60, r: 10 }, { w: 60, r: 10 }];
  assert.deepEqual(mainStep(nextSet([S('', ''), S('', '')], ref, true), true), { kind: 'done', si: 0 });
  // 처음 하는 종목: 무게부터
  assert.deepEqual(mainStep(nextSet([S('', ''), S('', '')], null, true), true), { kind: 'enter', si: 0, f: 'w' });
  // 무게만 넣고 닫았으면 횟수 칸 — 횟수 없는 세트가 큰 버튼 한 번으로 기록되지 않는다
  assert.deepEqual(mainStep(nextSet([S('14', ''), S('', '')], null, true), true), { kind: 'enter', si: 0, f: 'r' });
  // 1세트를 끝내면 오늘 값이 2세트로 이어져 한 번에 기록
  assert.deepEqual(mainStep(nextSet([S('14', '10', true), S('', '')], null, true), true), { kind: 'done', si: 1 });
});

test('큰 버튼 — 맨몸 종목은 무게가 없어도 기록, 세트를 다 끝내면 다음으로', () => {
  // 맨몸(무게 칸 없음): 횟수만
  assert.deepEqual(mainStep(nextSet([S('', '')], [{ w: 0, r: 15 }], false), false), { kind: 'done', si: 0 });
  assert.deepEqual(mainStep(nextSet([S('', '')], null, false), false), { kind: 'enter', si: 0, f: 'r' });
  // 맨몸 종목에 중량 칸을 열어 둔 경우(needW 아님): 무게가 비어도 횟수가 있으면 기록
  assert.deepEqual(mainStep(nextSet([S('', '12')], null, true), false), { kind: 'done', si: 0 });
  assert.deepEqual(mainStep(nextSet([S('60', '10', true)], null, true), true), { kind: 'next' });
  assert.deepEqual(mainStep(null, true), { kind: 'next' });
});

test('큰 버튼 — 연달아 눌려 다음 세트까지 기록되지 않는다', () => {
  assert.equal(tooSoon(10_000, 10_300), true);
  assert.equal(tooSoon(10_000, 10_999), true);
  assert.equal(tooSoon(10_000, 11_000), false);
  assert.equal(tooSoon(0, 5_000), false);
  const sp = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  // 기록에 성공했을 때만 시각을 남긴다 — 굴림자를 여는 누름은 막지 않는다
  assert.match(sp, /if \(handleToggle\(step\.si\)\) mainAt\.current = now;/);
  // 세트를 끝내면 다음에 할 줄로 스크롤한다
  assert.match(sp, /const n = cur\.sets\.findIndex\(\(x, i\) => i !== si && !x\.done\);\s*if \(n >= 0\) showRow\(n\);/);
  // 쉬는 동안의 '다음 …' 은 남은 세트가 없으면 다음 종목
  assert.match(sp, /nxt \? tx\('다음 \{v\}세트', \{ v: nxt\.si \+ 1 \}\) : isLast \? tx\('마지막 종목 끝'\) : tx\('다음 종목'\)/);
});

test('휴식 칸 — 좁은 폰에서는 고리를 빼서 버튼이 칸 밖으로 안 나간다(12/24 대표 폰 360dp)', () => {
  assert.equal(restRingFits(360), false);       // 갤럭시 기본 폭 — '건너뛰기'가 칸 밖으로 나갔다
  assert.equal(restRingFits(344), false);       // 폴드 커버 화면
  assert.equal(restRingFits(320), false);
  assert.equal(restRingFits(384), true);
  assert.equal(restRingFits(390), true);
  assert.equal(restRingFits(412), true);
  assert.equal(restRingFits(412, 1.15), false); // 글자 크게
  assert.equal(restRingFits(673), true);        // 폴드 펼친 화면
  assert.equal(restRingFits(390, 0), true);     // 글자 배율을 못 읽으면 1 로 본다
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.match(src, /const ring = restRingFits\(winW, PixelRatio\.getFontScale\(\)\);/);
  // 버튼 셋은 줄어들 수 있고(minWidth 0) 글자가 먼저 작아진다
  assert.match(src, /skipBtn: \{[^}]*flexShrink: 1, minWidth: 0,\s*\}/);
  assert.equal((src.match(/adjustsFontSizeToFit minimumFontScale=\{0\.8\} maxFontSizeMultiplier=\{1\.15\}/g) ?? []).length, 3);
  assert.match(src, /restBtns: \{ flexDirection: 'row', gap: 5, flex: 1, minWidth: 0, justifyContent: 'flex-end' \}/);
});

test('12/24 독립 검수가 잡은 것 — 굴림자의 빨간 버튼, 종목이 바뀔 때 목록 위치', () => {
  const wheel = readFileSync('src/components/session/SetWheel.tsx', 'utf8');
  // 횟수가 비었으면 빨간 버튼은 '다음' 하나다(세트 완료가 주인공이 아니다)
  assert.match(wheel, /\{nextFirst && !lastCell && !setDone \? \(/);
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  // 횟수가 비었는지는 repsOpen 이 본다 — 계획에서 깔아 둔 값뿐이면 비어 있는 것(src/utils/setPad.ts)
  assert.match(src, /nextFirst=\{padCell\.f === 'w' && repsOpen\(cur\.sets, last\?\.detail, padCell\.si, planR\)\}/);
  // 영상이 작으면 '종목 교체'는 영상 오른쪽 위로(제목이 잘리지 않게)
  assert.match(src, /const metaTight = mediaSize < 220;/);
  assert.match(src, /\{!kb && metaTight \? \(\s*<Animated\.View style=\{\[s\.swapTop, metaAnim\]\}/);
  // 숫자판도 같다
  assert.match(readFileSync('src/components/session/SetPad.tsx', 'utf8'), /\{nextFirst && !lastCell && !setDone \? \(/);
  assert.equal((src.match(/nextFirst=\{padCell\.f === 'w'/g) ?? []).length, 2);
  // 종목이 바뀌면 그 종목의 다음에 할 줄로
  assert.match(src, /const n = ex \? ex\.sets\.findIndex\(\(x\) => !x\.done\) : 0;[\s\S]{0,260}\}, \[curExId\]\);/);
  // 아주 좁은 폭에서는 휴식 버튼 여백을 줄인다
  assert.match(src, /const skipBtn = winW < 350 \? \[s\.skipBtn, s\.skipBtnTight\] : s\.skipBtn;/);
  assert.equal((src.match(/<PressableScale style=\{skipBtn\}/g) ?? []).length, 3);
});
