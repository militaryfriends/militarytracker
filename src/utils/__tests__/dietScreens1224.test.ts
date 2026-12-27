/**
 * 식단 화면 쪽 수정(12/24 저녁) — 식단 입력 점검(33,702줄 + 에뮬레이터)에서 나온 화면 문제를 다시 놓치지 않게.
 * 화면 파일은 여기서 못 불러오므로(RN) 원문에서 약속을 확인한다. 동작은 에뮬레이터에서 본다.
 */
import { findFoods, findKey } from '../foodFind';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const editor = readFileSync('src/components/meal/MealEditor.tsx', 'utf8');
const log = readFileSync('src/components/meal/MealLog.tsx', 'utf8');
const eat = readFileSync('app/eat.tsx', 'utf8');
const svc = readFileSync('src/services/mealService.ts', 'utf8');
const diet = readFileSync('app/tabs/diet.tsx', 'utf8');

test('0kcal 로 남은 줄은 눈에 띄게, 그대로 기록하기 전에 한 번 묻는다', () => {
  // 못 찾은 줄: 새 서버의 miss, 옛 서버는 어림 + 0kcal. 표에 있는 진짜 0kcal 음식(제로콜라)은 approx 가 없어 안 걸린다
  assert.match(editor, /const isMiss = \(x: MealEntryItem\) => !!x\.n\.trim\(\) && x\.kcal === 0 && \(x\.miss === true \|\| \(x\.miss === undefined && x\.approx === true\)\);/);
  assert.match(editor, /s\.kcalBox, isMiss\(it\) && s\.kcalBoxMiss/);
  assert.match(editor, /const zero = rows\.filter\(isMiss\)\.length;\s+if \(!zero\) \{ go\(\); return; \}\s+showAlert\(t\('0kcal 음식이 \{n\}개 있어요'/);
  assert.match(editor, /text: '그대로 기록', onPress: go/);
  // 전에는 kcal 이 0 이면 무조건 '식품표에 없는 음식'이라고 했다
  assert.doesNotMatch(editor, /it\.kcal === 0 && it\.n \?/);
});

test('값을 못 불러온 것과 표에 없는 것을 가려 알린다', () => {
  assert.match(svc, /export async function lookupTextResult\(names: string\[\]\): Promise<\{ items: MealEntryItem\[\]; failed: boolean \}>/);
  assert.match(svc, /catch \{\s+return \{ items: list\.map\(blank\), failed: true \};/);
  assert.match(log, /const \{ items: looked, failed \} = rest\.length \? await lookupTextResult\(rest\)/);
  assert.match(editor, /it\._f \? '지금은 값을 불러오지 못했어요\. 칼로리와 단백질을 직접 넣어 주세요\.'/);
});

test('한 번에 12개까지 — 넘으면 저장 전에 알린다(13번째부터 말없이 빠졌다)', () => {
  assert.match(readFileSync('src/utils/mealText.ts', 'utf8'), /MEAL_ITEMS_MAX = 12;/);
  assert.match(editor, /if \(rows\.length > MEAL_ITEMS_MAX\) \{\s+showAlert\(/);
  assert.match(svc, /const cleanItems = \(items: MealEntryItem\[\]\) => items\.slice\(0, 12\)/);
});

test('닫을 때: 고친 것이 있으면 묻고, 기록하지 않고 닫으면 적었던 글을 되돌린다', () => {
  assert.match(editor, /if \(plain\(rowsRef\.current\) === opened\.current && !slotMoved && !inflight\.current\.size\) \{ onClose\(\); return; \}/);
  assert.match(editor, /onRequestClose=\{tryClose\}/);
  assert.equal((editor.match(/onPress=\{tryClose\}/g) ?? []).length, 2);
  assert.doesNotMatch(editor, /onPress=\{onClose\}/);
  assert.match(log, /const dismiss = \(\) => \{ if \(typed\.current && !text\.trim\(\)\) setText\(typed\.current\);/);
  assert.match(log, /<MealEditor draft=\{draft\} saving=\{saving\} onClose=\{dismiss\}/);
});

test('이름을 고치면: 표의 값이던 줄은 새 이름을 못 찾을 때 옛 칼로리를 남기지 않는다 · 숫자가 든 이름은 양까지 읽는다', () => {
  assert.match(editor, /const viaText = !before\.n\.trim\(\) \|\| \/\\d\/\.test\(name\);/);
  assert.match(editor, /: \{ \.\.\.withoutNut\(x\), n: name, kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', miss: undefined, _d: undefined, _f: failed \}\);/);
  assert.match(editor, /if \(next && !\(next\.kept && !before\.approx\)\) got = \[next\];/);
});

test('어림 안내는 줄마다 되풀이하지 않는다', () => {
  assert.match(editor, /const allGuess = guessCount > 1 && guessCount === keep\.length - missCount;/);
  assert.match(editor, /isGuess\(it\) && !allGuess \?/);
  assert.match(editor, /\{allGuess \? <Text style=\{s\.totalNote\}>/);
});

test('식단 탭 입력: 예시는 그대로 쳐도 값이 나오는 것 · 끼니는 지금 시각으로 다시 맞춘다', () => {
  assert.match(log, /: t\('예: 김치찌개, 계란 2개'\)\}/);
  assert.doesNotMatch(log, /t\('예: [^']*밥 1공기/);
  assert.match(log, /if \(Date\.now\(\) - pickedAt\.current > 30 \* 60_000\) setSlot\(mealOfNow\(\)\);/);
  assert.match(log, /useFocusEffect\(syncSlot\);/);
  assert.match(log, /function openSlot\(sl: string\) \{\s+pickSlot\(sl\);/);
  assert.match(log, /onPress=\{\(\) => openSlot\(sl\)\}/);
});

test('골라 담기(12/25 개편): 검색 칸 하나가 늘 위에 있고, 담은 줄은 그 자리에서 양을 고친다', () => {
  // 분류를 먼저 고르게 하지 않는다 — 탭 7개 · 브랜드 분류 칩이 다시 생기지 않게
  assert.doesNotMatch(eat, /const WHERE:|const CATS:|const DISH_GROUPS:/);
  // 찾는 규칙은 src/utils/eatSearch.ts — 규칙 자체는 eatSearch.test.ts 가 진짜 함수로 본다
  assert.match(eat, /searchEat\(index, bKeys, late, FOUND_LIMIT\)/);
  assert.match(eat, /<View style=\{s\.searchWrap\}>/);
  // 찾은 줄 · 담은 목록이 같은 − 양 + 를 쓴다
  assert.equal(eat.match(/<QtyCtl /g)?.length, 2);
  // 적는 대로 바로 맞춘다 — 키보드를 닫지 않고 기록을 눌러도 숫자가 빠지지 않게
  assert.match(eat, /onChangeText=\{\(v\) => \{ const x = [^\n]*if \(n != null\) onSet\(n\); \}\}/);
  // 칩은 줄바꿈으로 전부 보인다 · 일부만 담는 + 는 양을 적는다
  assert.match(eat, /chipsWrap: \{ flexDirection: 'row', flexWrap: 'wrap'/);
  assert.match(eat, /first <= 0\.25 \? '\+ ¼' : first <= 0\.5 \? '\+ ½' : '\+ ¾'/);
});

test('지난 날 기록: 30일 범위가 들어오게 240건을 받는다', () => {
  assert.match(diet, /syncMeals\(uid, \(\) => localMeals\(uid\)\)/);
  assert.match(readFileSync('src/utils/mealMerge.ts', 'utf8'), /MEAL_READ_MAX = 240/);
});

test('찾기 글자 맞추기 — 띄어 쓴 낱말 · 다른 표기', () => {
  const hit = (name: string, q: string) => findFoods([{ nk: findKey(name), name: findKey(name) }], q).length === 1;
  assert.equal(hit('스타벅스 카페 아메리카노 Tall', '스타벅스 아메리카노'), true);
  assert.equal(hit('스타벅스 카페 아메리카노 Tall', '아메리카노'), true);
  assert.equal(hit('돈가스', '돈까스'), true);
  assert.equal(hit('치즈 돈가스 정식', '돈까스 정식'), true);
  assert.equal(hit('스타벅스 카페 라떼', '스타벅스 아메리카노'), false);
  assert.equal(hit('밥', '밥'), false);
});
