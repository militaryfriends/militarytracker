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
  assert.match(log, /const \{ items, failed \} = await lookupTextResult\(names\);/);
  assert.match(editor, /failed \? '지금은 값을 불러오지 못했어요\. 칼로리와 단백질을 직접 넣어 주세요\.'/);
});

test('한 번에 12개까지 — 넘으면 저장 전에 알린다(13번째부터 말없이 빠졌다)', () => {
  assert.match(editor, /const MAX_ITEMS = 12;/);
  assert.match(editor, /if \(rows\.length > MAX_ITEMS\) \{\s+showAlert\(/);
  assert.match(svc, /const cleanItems = \(items: MealEntryItem\[\]\) => items\.slice\(0, 12\)/);
});

test('닫을 때: 고친 것이 있으면 묻고, 기록하지 않고 닫으면 적었던 글을 되돌린다', () => {
  assert.match(editor, /if \(plain\(items\) === opened\.current\) \{ onClose\(\); return; \}/);
  assert.match(editor, /onRequestClose=\{tryClose\}/);
  assert.equal((editor.match(/onPress=\{tryClose\}/g) ?? []).length, 2);
  assert.doesNotMatch(editor, /onPress=\{onClose\}/);
  assert.match(log, /const dismiss = \(\) => \{ if \(typed\.current && !text\.trim\(\)\) setText\(typed\.current\);/);
  assert.match(log, /<MealEditor draft=\{draft\} saving=\{saving\} onClose=\{dismiss\}/);
});

test('이름을 고치면: 표의 값이던 줄은 새 이름을 못 찾을 때 옛 칼로리를 남기지 않는다 · 숫자가 든 이름은 양까지 읽는다', () => {
  assert.match(editor, /const viaText = !before\.n\.trim\(\) \|\| \/\\d\/\.test\(name\);/);
  assert.match(editor, /: \{ \.\.\.withoutNut\(x\), n: name, kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low' \}\);/);
  assert.match(editor, /!next \|\| \(next\.kept && !before\.approx\) \? unknown\(x\)/);
});

test('어림 안내는 줄마다 되풀이하지 않는다', () => {
  assert.match(editor, /const allGuess = guessCount > 1 && guessCount === keep\.length - missCount;/);
  assert.match(editor, /isGuess\(it\) && !allGuess \?/);
  assert.match(editor, /\{allGuess \? <Text style=\{s\.totalNote\}>/);
});

test('식단 탭 입력: 예시는 그대로 쳐도 값이 나오는 것 · 끼니는 지금 시각으로 다시 맞춘다', () => {
  assert.match(log, /placeholder=\{t\('예: 김치찌개, 계란 2개'\)\}/);
  assert.doesNotMatch(log, /placeholder=\{t\('[^']*밥 1공기/);
  assert.match(log, /if \(Date\.now\(\) - pickedAt\.current > 30 \* 60_000\) setSlot\(mealOfNow\(\)\);/);
  assert.match(log, /useFocusEffect\(syncSlot\);/);
  assert.match(log, /onPress=\{\(\) => pickSlot\(m\)\}/);
});

test("골라 담기: '어디서 먹어요?' 칩은 줄바꿈으로 전부 보인다 · 찾기는 띄어 쓴 낱말을 각각 본다 · 일부만 담는 + 는 양을 적는다", () => {
  assert.match(eat, /<View style=\{s\.whereWrap\}>\s+\{tabs\.map\(/);
  assert.match(eat, /whereWrap: \{ flexDirection: 'row', flexWrap: 'wrap'/);
  // 찾는 규칙은 src/utils/foodFind.ts 로 옮겼다 — 규칙 자체는 아래 '찾기 글자 맞추기'가 진짜 함수로 본다
  assert.match(eat, /findFoods\(index, q\)/);
  assert.match(eat, /qty <= 0\.25 \? '\+ ¼' : qty <= 0\.5 \? '\+ ½' : '\+ ¾'/);
});

test('지난 날 기록: 30일 범위가 들어오게 240건을 받는다', () => {
  assert.match(diet, /syncMeals\(uid, st\.meals, 240, pendingMealMarks\(uid\)\)/);
});

test('찾기 글자 맞추기 — 띄어 쓴 낱말 · 다른 표기', () => {
  const hit = (name: string, q: string) => findFoods([{ nk: findKey(name), name: findKey(name) }], q).length === 1;
  assert.equal(hit('스타벅스 카페 아메리카노 Tall', '스타벅스 아메리카노'), true);
  assert.equal(hit('스타벅스 카페 아메리카노 Tall', '아메리카노'), true);
  assert.equal(hit('돈가스', '돈까스'), true);
  assert.equal(hit('치즈 돈가스 정식', '돈까스 정식'), true);
  // 낱말을 전부 가진 것이 있으면 일부만 가진 것은 안 나온다(없을 때만 대신 보여 준다 — foodFind1224.test.ts)
  const two = [{ nk: findKey('스타벅스 카페 라떼'), name: findKey('카페 라떼') }, { nk: findKey('스타벅스 카페 아메리카노'), name: findKey('카페 아메리카노') }];
  assert.deepEqual(findFoods(two, '스타벅스 아메리카노').map((x) => x.name), ['카페아메리카노']);
  // 한 글자 음식도 찾는다(12/25) — 치는 도중의 자음은 아니다
  assert.equal(hit('밥', '밥'), true);
  assert.equal(hit('밥', 'ㅂ'), false);
});
