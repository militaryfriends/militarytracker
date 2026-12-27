/**
 * 식단 탭 시안 B(12/27 대표가 고름) — 하루 네 끼가 한 목록, 고른 끼니만 펼친다. 다듬다가 약속이 풀리지 않게.
 * 화면 파일은 여기서 못 불러오므로(RN) 원문에서 약속을 확인한다. 모양과 동작은 화면 걷기로 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const log = read('src/components/meal/MealLog.tsx');
const diet = read('app/tabs/diet.tsx');
/** 닫힌 끼니 한 줄 · 펼친 끼니 칸 */
const [, shut = '', open = ''] = /if \(sl !== slot\) \{([\s\S]*?)\n {8}\}\n([\s\S]*?)\n {6}\}\)\}/.exec(log) ?? [];

test('적는 칸은 펼친 끼니 안에 하나뿐이고, 끼니 고르는 버튼이 따로 없다', () => {
  assert.ok(shut && open, '닫힌 줄과 펼친 칸을 찾지 못했다');
  assert.equal(log.match(/<TextInput\s/g)?.length, 1);
  assert.match(open, /<TextInput\s/);
  assert.doesNotMatch(log, /accessibilityRole="radio"/);
  // 적은 것은 적는 칸 아래에 — 위에 쌓으면 많이 적은 끼니에서 적는 칸이 첫 화면 밖으로 밀린다
  assert.ok(open.indexOf('<TextInput') < open.indexOf('{list.map('), '기록 줄이 적는 칸보다 위에 있다');
  // 골라 담기 · 최근 · 바코드도 펼친 끼니로 담긴다
  assert.equal(open.match(/\$\{dest\}/g)?.length, 4);
});

test('닫힌 줄은 적은 음식이거나 기록 없음 — 짜 둔 식단을 보이면 이미 적은 것으로 읽힌다', () => {
  assert.match(shut, /list\.length \? list\.flatMap\([^:]+: '기록 없음'/);
  assert.doesNotMatch(shut, /plan/i);
  // 짜 둔 식단은 펼친 칸에서, 오늘이고 아직 안 적었을 때만
  assert.match(log, /const plannedOf = \(sl: string\) => \(isToday && !bySlot\(sl\)\.length \?/);
  assert.match(open, /onPress=\{\(\) => void submitText\(planned, sl\)\}/);
});

test('적는 칸이 무엇을 적는 곳인지 끼니마다 말한다', () => {
  assert.match(open, /placeholder=\{list\.length \? t\('더 먹었다면 여기에'\) : planned \? t\('다르게 먹었다면 여기에'\) : t\('예: 김치찌개, 계란 2개'\)\}/);
  // 좁은 폰(320)에서 안내 글이 잘리지 않게 — 적는 칸에 남는 폭이 150 남짓이다
  for (const [lang, max] of [['en', 22], ['ja', 10], ['zh', 10]] as const) {
    const dict = JSON.parse(read(`src/i18n/${lang}/ui.json`)) as Record<string, string>;
    for (const k of ['더 먹었다면 여기에', '다르게 먹었다면 여기에']) assert.ok(dict[k] && [...dict[k]].length <= max, `${lang} ${k}: ${dict[k]}`);
    assert.ok(dict['내 식단 고치기'], lang);
  }
});

test('키보드가 떠도 적는 칸이 가리지 않는다 — 펼친 끼니가 아래에 있어도', () => {
  assert.match(diet, /const kb = useKeyboardInset\(\);/);
  assert.match(diet, /<KeyboardAvoidingView style=\{\{ flex: 1, paddingBottom: kb \}\}/);
  assert.match(diet, /onWrite=\{liftLog\}/);
  assert.match(log, /Keyboard\.addListener\('keyboardDidShow'[\s\S]{0,160}input\.current\?\.isFocused\(\)\) onWrite\?\.\(openY\.current\)/);
});

test('내 식단 목록은 접어 두되, 안 짠 사람에게는 보이고 적거나 채우는 동안은 펼친 채로 둔다', () => {
  assert.match(diet, /\{planOpen \|\| !hasPlan \?/);
  assert.match(diet, /onChange=\{\(p\) => \{ setPlanOpen\(true\); setDiet\(p\); \}\}/);
  assert.match(diet, /setDietFail\(null\);\n    setPlanOpen\(true\);/);
});

test('시안 고르던 스위치가 남아 있지 않다', () => {
  assert.doesNotMatch(log + diet, /mt-diet-look|DietLook/);
});
