/**
 * 식단 '기록 고치기'(12/24 테스터: "단백질 추가 어케함 · 칼로리만 입력이 되잖아 · 그램수도 입력해서 넣을 수 있게") —
 * 단백질과 양을 직접 적는다. 칼로리 칸과 같은 규칙(그 값이 기준, 단위 1 당 값도 다시 잡는다).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { MealEntryItem } from '../../types';

// 서비스 파일은 Firebase 를 불러와 여기서 못 읽는다 — 양을 바꿀 때의 셈(withQty)은 글자로 확인하고 같은 식으로 계산한다
const svc = readFileSync('src/services/mealService.ts', 'utf8');
const withQty = (i: MealEntryItem, q: number): MealEntryItem => ({ ...i, q, kcal: Math.round(q * i.k1), p: Math.round(q * i.p1) });
const src = readFileSync('src/components/meal/MealEditor.tsx', 'utf8');

test('단백질 칸: 직접 적은 값이 기준이 되고, 그 뒤 양을 바꾸면 같이 움직인다', () => {
  assert.match(src, /function setProtein\(i: number, text: string\) \{/);
  assert.match(src, /j === i && v !== x\.p \? \{ \.\.\.withoutNut\(x\), p: v, p1: x\.q > 0 \? v \/ x\.q : 0, approx: true \} : x/);
  assert.match(src, /onEndEditing=\{\(e\) => setProtein\(i, e\.nativeEvent\.text\)\}/);
  // 화면 코드와 같은 계산 — 195g 에 단백질 20g 을 적고 양을 390g 으로 늘리면 40g
  const it: MealEntryItem = { n: '토스트', q: 195, u: 'g', kcal: 418, p: 0, k1: 418 / 195, p1: 0, approx: true };
  const edited = { ...it, p: 20, p1: 20 / it.q };
  assert.equal(withQty(edited, 390).p, 40);
  assert.equal(withQty(edited, 390).kcal, 836);
  assert.match(svc, /return \{ \.\.\.i, q, kcal: Math\.round\(q \* i\.k1\), p: Math\.round\(q \* i\.p1\) \};/);
});

test('양 칸: 직접 적는다 — ± 는 그대로, 비우거나 0 이면 원래 값으로', () => {
  assert.match(src, /function setQtyText\(i: number, text: string\) \{/);
  assert.match(src, /if \(!Number\.isFinite\(v\) \|\| v <= 0\) \{ setItems\(\(xs\) => xs\.map\(\(x, j\) => \(j === i \? \{ \.\.\.x, _k: \+\+seq \} : x\)\)\); return; \}/);
  assert.match(src, /setQty\(i, Math\.min\(9999, v\)\);/);
  assert.match(src, /defaultValue=\{fmtQ\(it\.q\)\}/);
  assert.match(src, /accessibilityLabel=\{t\('양 줄이기'\)\}/);
  assert.match(src, /accessibilityLabel=\{t\('양 늘리기'\)\}/);
  // 그램 · ml 은 숫자판, 개 · 인분 같은 단위는 소수점 숫자판
  assert.match(src, /keyboardType=\{isMass\(it\.u\) \? 'number-pad' : 'decimal-pad'\}/);
});

test('칼로리 칸은 그대로, 안내 글과 사전', () => {
  assert.match(src, /onEndEditing=\{\(e\) => setKcal\(i, e\.nativeEvent\.text\)\}/);
  assert.match(src, /식품표에 없는 음식이에요\. 칼로리와 단백질을 직접 넣어 주세요\./);
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    for (const k of ['양', '단백질', '식품표에 없는 음식이에요. 칼로리와 단백질을 직접 넣어 주세요.', '양은 어림한 기본값이에요. 먹은 만큼 고쳐 주세요.']) {
      assert.ok(d[k], `${lang}: ${k}`);
    }
  }
});

test('적던 숫자가 빠지지 않는다 — 키보드가 내려가면 칸을 놓고, 저장은 적던 칸을 놓은 다음에(12/24 에뮬레이터)', () => {
  const src = readFileSync('src/components/meal/MealEditor.tsx', 'utf8');
  assert.match(src, /Keyboard\.addListener\('keyboardDidHide'/);
  assert.match(src, /if \(!Keyboard\.isVisible\(\)\) Keyboard\.dismiss\(\)/);
  // 저장은 trySave 가 맡는다 — 적던 칸을 놓은 다음(commitThen) 최신 줄(keepRef)로
  assert.match(src, /function trySave\(\) \{\s+commitThen\(\(\) => \{\s+const rows = keepRef\.current;/);
  assert.match(src, /const go = \(\) => onSave\(slotRef\.current, rows\.map/);
  assert.match(src, /onPress=\{trySave\}/);
});
