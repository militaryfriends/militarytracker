/**
 * 기본 예시 식단의 음식 이름(12/27) — 식단 탭의 가장 큰 버튼 '이대로 먹었어요'가 메뉴 글을 서버 음식표에서 그대로 찾는다.
 * 표에 없는 이름이 섞이면 '0kcal 음식이 1개 있어요' 창이 뜬다(저녁 첫 메뉴의 '구운 생선'이 그랬다). 서버의 진짜 찾기 코드와 음식표로 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasFoodKey } from '../../../functions/src/foodDb';
import { textMeal } from '../../../functions/src/photoMeal';
import { MEAL_SPLIT, menuInTable } from '../../data/basicMenus';
import { allergyRegex } from '../allergy';
import { splitFoods } from '../mealText';

// 서버 음식표(functions/data)는 __dirname 옆에서 읽는다 — 시험은 ESM 이라 자리를 알려 준다
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');

const menus = MEAL_SPLIT.flatMap(({ t, cv, m, g, gcv }) => [...cv, ...m, ...g, ...gcv].map((x) => ({ t, x })));
/** 표에서 못 찾은 음식 */
const lost = (foods: string[]) => textMeal(foods).filter((i) => i.miss || i.kcal <= 0).map((i) => i.n);

test('기본 메뉴는 음식마다 음식표에 값이 있다 — 0kcal 창이 안 뜬다', () => {
  assert.ok(menus.length >= 51, `메뉴 ${menus.length}개`);
  assert.ok(hasFoodKey('삼치구이'), '음식표를 못 읽었다');
  for (const { t, x } of menus) {
    const foods = splitFoods(x);
    assert.equal(textMeal(foods).length, foods.length, `${t} · ${x}: 음식 수가 달라졌다`);
    assert.deepEqual(lost(foods), [], `${t} · ${x}`);
    // 새로 권하는 메뉴에 옛 이름이 다시 들어오지 않게
    assert.deepEqual(foods.map(menuInTable), foods, `${t} · ${x}: 옛 이름`);
  }
});

test('전에 권한 이름으로 저장된 식단도 기록할 때 값을 찾는다 — 적은 양은 그대로', () => {
  for (const x of [
    '현미밥 + 닭가슴살 구이 + 샐러드', '밥 + 닭가슴살 구이 + 샐러드', '밥 + 구운 생선 + 채소', '잡곡밥 + 구운 생선 + 나물 반찬', '잡곡밥 + 닭다리살 구이 + 나물 반찬',
    '잡곡밥 + 소고기 구이 + 채소 반찬', '밥 + 닭다리살 구이 + 채소', '감자 + 소고기 구이 + 샐러드', '편의점 닭가슴살 바 + 바나나',
  ]) {
    const foods = splitFoods(x);
    assert.notDeepEqual(lost(foods), [], `${x}: 표에 생겼으면 바꿔 찾을 까닭이 없다`);
    assert.deepEqual(lost(foods.map(menuInTable)), [], x);
  }
  for (const [food, q, u] of [['닭가슴살 구이 150g', 150, 'g'], ['소고기 구이 120g', 120, 'g'], ['닭다리살구이 200g', 200, 'g']] as const) {
    const [i] = textMeal([menuInTable(food)]);
    assert.deepEqual([i.q, i.u, i.kcal > 0], [q, u, true], food);
  }
  assert.ok(textMeal([menuInTable('구운 생선 1토막')])[0].kcal > 0);
});

test('이름이 비슷할 뿐인 음식은 바꾸지 않는다', () => {
  for (const x of ['닭가슴살 바베큐', '닭가슴살 바질볶음', '소고기 구이용 등심', '구운 생선까스', '구운 연어', '고등어구이', '닭가슴살', '돼지고기 구이', '닭가슴살 샐러드 랩']) assert.equal(menuInTable(x), x);
});

test('못 먹는 음식은 새 이름도 거른다 — 어느 나라 말로 적었든', () => {
  const has = (food: string) => menus.some(({ x }) => x.includes(food));
  for (const [food, words] of [
    ['삼치구이', ['생선', '해산물', '삼치', 'fish', 'seafood', '魚', '鱼', '비건', 'vegan']],
    ['구운 닭가슴살', ['닭', '닭고기', 'chicken', '鶏', '鸡', '채식', 'vegetarian']],
    ['구운 닭다리살', ['닭', '닭고기', 'chicken', '鶏', '鸡', '채식', 'vegetarian']],
    ['닭가슴살 소시지', ['닭', 'chicken', '鶏', '鸡', '채식']],
    ['구운 소고기', ['소고기', '고기', 'beef', '牛肉', '채식', 'vegan']],
  ] as const) {
    assert.ok(has(food), `${food}: 메뉴에 없다`);
    for (const w of words) assert.match(food, allergyRegex(w)!, `${w} → ${food}`);
  }
});

test("'이대로 먹었어요'만 옛 이름을 바꿔 찾는다 — 손으로 적은 글은 적은 그대로", () => {
  const log = readFileSync('src/components/meal/MealLog.tsx', 'utf8');
  assert.match(log, /\.map\(\(n\) => \(src \? menuInTable\(n\) : n\)\);/);
  assert.match(readFileSync('src/services/aiService.ts', 'utf8'), /import \{ MEAL_SPLIT \} from '\.\.\/data\/basicMenus';/);
});
