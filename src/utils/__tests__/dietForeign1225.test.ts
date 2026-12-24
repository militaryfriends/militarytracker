/** 글로 적기 — 영어 · 일본어 · 중국어 이름과 양(12/25 엣지 점검). 전에는 "2 eggs" · "卵2個"가 계란 1개로 적혔다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { FOREIGN } from '../../../functions/src/mealForeign';
import { relookupItem, textItems } from '../../../functions/src/photoMeal';
import { splitFoods } from '../mealText';

(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const one = (s: string) => textItems(s).map((i) => `${i.n} ${i.q}${i.u}${i.miss ? ' miss' : ''}`).join(' | ');

test('사전의 음식은 모두 표에 있다 · 외국어로 적어도 한국어로 적은 것과 같은 값', () => {
  for (const [ko, en, ja, zh] of FOREIGN) {
    const base = textItems(ko);
    assert.ok(base.length === 1 && !base[0].miss, `${ko}: 표에 없음`);
    for (const w of [en, ja, zh].map((l) => l.split('|')[0]).filter(Boolean)) {
      const got = textItems(w);
      assert.ok(got.length === 1 && !got[0].miss, `${w} → ${one(w)}`);
    }
    const w = en.split('|')[0];
    assert.equal(textItems(w)[0].kcal, base[0].kcal, `${w} ≠ ${ko}`);
  }
});

test('영어 — 앞뒤 수량 · 단위 · oz · and', () => {
  const T: [string, string][] = [
    ['2 eggs', 'eggs 2개'], ['two eggs', 'eggs 2개'], ['eggs x2', 'eggs 2개'], ['a banana', 'banana 1개'], ['1 bowl of rice', 'rice 210g'], ['2 cups rice', 'rice 420g'],
    ['8 oz steak', 'steak 227g'], ['chicken breast 200g', 'chicken breast 200g'], ['glass of milk', 'milk 200ml'], ['2 slices of bread', 'bread 2장'], ['2 slices of pizza', 'pizza 2조각'],
    ['half an avocado', 'avocado 75g'], ['rice and chicken', 'rice 210g | chicken 100g'], ['bacon and 2 eggs', 'bacon 60g | eggs 2개'], ['I had 2 eggs for breakfast', 'eggs 2개'],
    ['Big Mac', '빅맥 1개'], ['apple pie', 'apple pie 100g miss'],
  ];
  for (const [s, want] of T) assert.equal(one(s), want, s);
});

test('일본어 · 중국어 — 세는 말 · 한자 숫자 · 半 · と / 和', () => {
  const T: [string, string][] = [
    ['卵2個', '卵 2개'], ['卵を2個食べた', '卵 2개'], ['ご飯1杯', 'ご飯 210g'], ['ご飯 半分', 'ご飯 105g'], ['牛乳1杯', '牛乳 200ml'], ['食パン2枚', '食パン 2장'], ['ピザ2切れ', 'ピザ 2조각'], ['ご飯と味噌汁', 'ご飯 210g | 味噌汁 300g'],
    ['两个鸡蛋', '鸡蛋 2개'], ['半碗米饭', '米饭 105g'], ['一杯牛奶', '牛奶 200ml'], ['200克鸡胸肉', '鸡胸肉 200g'], ['半斤牛肉', '牛肉 250g'], ['十个饺子', '饺子 10개'], ['吃了一碗米饭', '米饭 210g'], ['米饭和鸡蛋', '米饭 210g | 鸡蛋 1개'],
  ];
  for (const [s, want] of T) assert.equal(one(s), want, s);
});

test('확인 시트에서 이름을 고쳐도 같은 길 · 입력 칸의 예시는 그대로 적으면 값이 나온다', () => {
  assert.equal(relookupItem({ n: 'eggs', q: 100, u: 'g', k1: 0, p1: 0, sure: 'low' })!.u, '개');
  assert.equal(relookupItem({ n: '鶏むね肉', q: 150, u: 'g', k1: 1, p1: 1 })!.q, 150);
  for (const lang of ['en', 'ja', 'zh']) {
    const ph = (JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>)['예: 김치찌개, 계란 2개'].replace(/^(?:e\.g\.\s*|[^:：]*[:：]\s*)/, '');
    const items = splitFoods(ph).flatMap(textItems);
    assert.ok(items.length === 2 && items.every((i) => !i.miss) && items[1].q === 2, `${lang}: ${ph} → ${JSON.stringify(items.map((i) => [i.n, i.q, i.miss]))}`);
  }
});

test('만두 · 초밥은 1인분 개수로, 수를 적으면 그 수', () => {
  assert.deepEqual(['만두', '초밥', '만두 3개', '만두 3', '계란', '김밥'].map(one), ['만두 5개', '초밥 10개', '만두 3개', '만두 3개', '계란 1개', '김밥 1줄']);
});
