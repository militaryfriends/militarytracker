/**
 * '약 N분' 한 곳에서 세기(12/22) — 홈 '오늘 할 일' · 운동 탭은 '세트 × 2.4분', 루틴 카드는 '세트 × (40초 + 휴식)',
 * 루틴 하루 화면은 같은 식인데 5분 단위가 아니어서 같은 운동이 화면마다 다른 분으로 보였다.
 * 이제 전부 sessionMinutes — 운동 화면 휴식 타이머가 세는 휴식(내가 맞춰 둔 값 → 없으면 권장값)으로 센다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prescription, roundMinutes, sessionMinutes, sessionSeconds, SET_WORK_SEC } from '../prescription';
import { restFor, withRest, prefsOf, REST_FALLBACK } from '../restPref';
import { recRest } from '../restRule';
import { exById, exByIds } from '../../data/exercises';
import { ROUTINES, routineById } from '../../data/routines';

const SHORT = ['goblet', 'pushup', 'dbrow', 'plank'];

// 12/23 권장 휴식을 올린 뒤(restRule.ts): 1,335초(22.3분, 약 20분) → 1,470초(24.5분, 약 25분).
// 루틴 이름('짧게 20분')과 어긋난다 — 이름을 바꿀지 이 루틴만 짧게 쉴지는 대표 결정 대기
test("'짧게 20분' — 중급 12세트는 1,470초(24.5분) → 약 25분(예전 홈 · 운동 탭 식이면 30분)", () => {
  const exs = exByIds(SHORT);
  assert.equal(exs.length, 4);
  assert.equal(sessionSeconds(exs, 2), 1470);
  assert.equal(sessionMinutes(exs, 2), 25);
  // 예전 식(세트 × 2.4분) — 같은 12세트가 30분이었다
  const sets = exs.reduce((a, e) => a + prescription(e, 2).sets, 0);
  assert.equal(Math.max(10, Math.round((sets * 2.4) / 5) * 5), 30);
});

test('식 — 세트마다 수행 40초 + 그 종목 휴식, 세트 수는 레벨별 처방', () => {
  for (const lv of [1, 2, 3] as const) {
    const exs = exByIds(SHORT);
    const want = exs.reduce((a, e) => a + prescription(e, lv).sets * (recRest(e, lv) + SET_WORK_SEC), 0);
    assert.equal(sessionSeconds(exs, lv), want);
  }
});

test('내가 맞춰 둔 휴식이 있으면 그 값으로 센다 — 운동 화면 휴식 타이머와 같은 값', () => {
  const exs = exByIds(SHORT);
  const base = sessionSeconds(exs, 2);
  // 고블릿 휴식을 권장 90 → 150초로 늘려 둠
  const all = withRest({}, 'u1', 'goblet', 150, recRest(exById('goblet')!));
  const prefs = prefsOf(all, 'u1');
  const gobletSets = prescription(exById('goblet')!, 2).sets;
  assert.equal(sessionSeconds(exs, 2, prefs), base + gobletSets * (150 - recRest(exById('goblet')!)));
  // 타이머가 쓰는 값(restFor)과 정확히 같다
  for (const e of exs) {
    const ex = exById(e.id);
    const timer = restFor(prefs, e.id, ex ? recRest(ex) : REST_FALLBACK);
    assert.equal(restFor(prefs, e.id, prescription(e, 2).rest), timer);
  }
  // 다른 계정 · 로그인 전 · 깨진 저장본은 권장값
  assert.equal(sessionSeconds(exs, 2, prefsOf(all, 'u2')), base);
  assert.equal(sessionSeconds(exs, 2, undefined), base);
  assert.equal(sessionSeconds(exs, 2, 'broken'), base);
  assert.equal(sessionSeconds(exs, 2, { goblet: 99999 }), base);
});

test('5분 단위 · 최소 10분 · 빈 날', () => {
  assert.equal(roundMinutes(0), 10);
  assert.equal(roundMinutes(7 * 60), 10);
  assert.equal(roundMinutes(22.4 * 60), 20);
  assert.equal(roundMinutes(22.6 * 60), 25);
  assert.equal(roundMinutes(61 * 60), 60);
  assert.equal(sessionMinutes([], 2), 10);
});

test('붙인 묶음(부위 집중)은 그날 ids 안에 있어 그만큼만 늘어난다 — 따로 두 번 세지 않는다', () => {
  const day = ['bench', 'inclinebench'];
  const addon = ['dbfly', 'pecdeck'];
  assert.equal(exByIds([...day, ...addon]).length, 4);
  const both = sessionSeconds(exByIds([...day, ...addon]), 2);
  assert.equal(both, sessionSeconds(exByIds(day), 2) + sessionSeconds(exByIds(addon), 2));
});

test('모든 루틴 — 카드(첫 날) · 하루 화면 · 홈/운동 탭이 같은 함수라 같은 분', () => {
  for (const r of ROUTINES) {
    for (const d of r.days) {
      const exs = exByIds(d.exIds);
      for (const lv of [1, 2, 3] as const) {
        const m = sessionMinutes(exs, lv);
        assert.ok(m >= 10 && m % 5 === 0, `${r.id}/${d.id} lv${lv}: ${m}`);
        // 하루 화면이 쓰던 식(5분 단위 전)과 반올림 차이(±2.5분) 안
        const raw = exs.reduce((a, e) => a + prescription(e, lv).sets * (recRest(e, lv) + 40), 0) / 60;
        if (raw >= 10) assert.ok(Math.abs(m - raw) <= 2.5, `${r.id}/${d.id} lv${lv}: ${m} vs ${raw}`);
      }
    }
  }
  const short = routineById('f-short')!;
  // 12/23 권장 휴식을 올린 뒤 20 → 25(위 '짧게 20분' 시험의 설명)
  assert.equal(sessionMinutes(exByIds(short.days[0].exIds), 2), 25);
});
