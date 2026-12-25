/**
 * 글로 적기의 1인분(12/25 엣지 점검) — 양을 안 적으면 '골라 담기'의 같은 메뉴와 비슷한 열량이 나온다.
 * 전에는 육개장 38 · 카레라이스 162 · 쫄면 194kcal 처럼 골라 담기 값의 1/5 로 적혔다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVE } from '../../../functions/src/mealQty';
import { normFood } from '../../../functions/src/foodDb';
import { textItems } from '../../../functions/src/photoMeal';

(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const data = JSON.parse(readFileSync('src/data/eatGuide.json', 'utf8')) as { dishes: [string, number, number, number, string][] };
const kcal = (s: string) => textItems(s).reduce((a, i) => a + i.kcal, 0);
const one = (s: string) => textItems(s).map((i) => `${i.n} ${i.q}${i.u}${i.miss ? ' miss' : ''}`).join(' | ');

test('SERVE 표의 메뉴는 앱 표(골라 담기)와 35% 안에서 같다', () => {
  const dish = new Map(data.dishes.map((d) => [normFood(d[0]), d]));
  let n = 0;
  for (const [k, q] of Object.entries(SERVE)) {
    const d = dish.get(k);
    assert.ok(d, `${k}: 앱 표에 없는 메뉴`);
    const got = kcal(d[0]);
    assert.ok(Math.abs(got - d[1]) <= d[1] * 0.35, `${d[0]}: 글 ${got} · 앱 표 ${d[1]}`);
    assert.ok(q >= d[3] * 0.55 && q <= d[3] * 1.3, `${k}: ${q}g · 앱 표 ${d[3]}g`);
    n += 1;
  }
  assert.ok(n >= 70, String(n));
});

test('조금 먹는 음식은 조금으로 · 밥과 국은 그대로', () => {
  assert.deepEqual(['오트밀', '시리얼', '멸치볶음', '깍두기', '닭가슴살', '참치캔', '스팸', '꿀', '와인', '올리브유', '초콜릿'].map(one),
    ['오트밀 40g', '시리얼 40g', '멸치볶음 30g', '깍두기 50g', '닭가슴살 100g', '참치캔 100g', '스팸 60g', '꿀 15g', '와인 150ml', '올리브유 15g', '초콜릿 40g']);
  assert.deepEqual(['밥', '김치찌개', '돈까스', '카레라이스'].map(one), ['밥 210g', '김치찌개 400g', '돈까스 210g', '카레라이스 600g']);
  // 적은 양은 언제나 그대로
  assert.deepEqual(['오트밀 80g', '육개장 300g', '짬뽕 2그릇'].map(one), ['오트밀 80g', '육개장 300g', '짬뽕 2320g']);
});

test('엉뚱한 줄에 걸리던 이름', () => {
  assert.ok(kcal('채소') < 60 && kcal('야채') < 60);
  assert.equal(one('케밥'), '케밥 1개'); // '밥'이 아니다 — 12/25 2차부터 추정치로 있다
  assert.equal(one('쌀밥 국 김치 제육'), '쌀밥 210g | 국 300g | 김치 50g | 제육 270g');
  assert.equal(one('편의점 단백질 음료'), '단백질 음료 1개');
  assert.equal(one('사과 반쪽'), '사과 0.5개');
  assert.equal(one('편의점 도시락(닭 · 제육)'), '편의점 도시락 350g');
});

test('쉼표 없이 길게 적어도 뒤가 잘리지 않는다', () => {
  const s = '아침에 밥이랑 김치찌개랑 계란후라이 2개 먹고 점심에는 제육볶음이랑 밥 한 공기 먹고 간식으로 바나나 1개랑 우유 한 잔 마시고 저녁에 닭가슴살 200g이랑 고구마 1개';
  assert.ok(s.length > 80);
  const names = textItems(s).map((i) => i.n);
  assert.ok(names.includes('고구마') && names.includes('닭가슴살'), names.join(','));
});
