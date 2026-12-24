// 식사 가이드 데이터 2단계 — 1단계(브랜드 · 일반 식당) + 집밥 · 자취 · 편의점 재료(앱 서버 음식표 값) → 앱 번들 JSON
//   node gen_final.js eat_stage1.json <앱 저장소>/src/data/eatGuide.json
// 재료 값은 서버 음식표(functions/lib/foodDb · coachMeal 의 표)에서 읽는다 — 사진 기록과 같은 값이 나온다.
// 여기서 정하는 것은 "한 번에 담는 양(g)"뿐이고, 그 g 은 화면에 그대로 보인다.
const fs = require('fs');
const FN = require('path').join(__dirname, '../../../functions/lib/'); // 저장소 기준(먼저 functions 에서 npm run build)
const { findFood } = require(FN + 'foodDb');
const { lookupFoodTail } = require(FN + 'coachMeal');

const [, , IN, OUT] = process.argv;
const st = JSON.parse(fs.readFileSync(IN, 'utf8'));

/** 100g(ml) 당 kcal · 단백질 — 음식표 먼저, 없으면 코치 표(g · ml 단위 줄) */
function per100(name) {
  const d = findFood(name);
  if (d && d.exact) return { kcal: d.kcal, p: d.p, ml: !!d.ml, src: 'db:' + d.key };
  const f = lookupFoodTail(name);
  if (f && (f.unit === 'g' || f.unit === 'ml')) return { kcal: f.kcal * 100, p: f.p * 100, ml: f.unit === 'ml', src: 'table' };
  if (f && f.grams) return { kcal: (f.kcal / f.grams) * 100, p: (f.p / f.grams) * 100, ml: false, src: 'table/piece' };
  return null;
}

// [열쇠, 화면 이름, 음식표 이름, 한 번 양(g · ml), 양 표기, 묶음]
// 묶음: r 밥 · 탄수 / p 단백질 / u 국 · 찌개 / v 채소 · 반찬 / f 과일 · 유제품 · 간식 / q 간편식 / d 마실 것
const STAPLES = [
  ['rice', '쌀밥', '쌀밥', 210, '1공기', 'r'],
  ['brown', '현미밥', '현미밥', 210, '1공기', 'r'],
  ['multi', '잡곡밥', '잡곡밥', 210, '1공기', 'r'],
  ['instant', '즉석밥', '즉석밥', 210, '1개', 'r'],
  ['spotato', '고구마', '고구마', 150, '150g', 'r'],
  ['potato', '감자', '감자', 150, '150g', 'r'],
  ['bread', '식빵', '식빵', 70, '2장', 'r'],
  ['oat', '오트밀', '오트밀', 40, '40g', 'r'],
  ['cereal', '시리얼', '시리얼', 40, '40g', 'r'],
  ['chicken', '닭가슴살', '닭가슴살', 100, '100g', 'p'],
  ['egg', '삶은 계란', '삶은 계란', 100, '2개', 'p'],
  ['fried', '계란후라이', '계란후라이', 92, '2개', 'p'],
  ['roll', '계란말이', '계란말이', 100, '100g', 'p'],
  ['smoked', '훈제란', '훈제란', 100, '2개', 'p'],
  ['tofu', '두부', '두부', 150, '150g', 'p'],
  ['mackerel', '고등어구이', '고등어구이', 100, '100g', 'p'],
  ['salmon', '연어구이', '연어구이', 100, '100g', 'p'],
  ['bulgogi', '불고기', '불고기', 150, '150g', 'p'],
  ['jeyuk', '제육볶음', '제육볶음', 150, '150g', 'p'],
  ['dak', '닭볶음탕', '닭볶음탕', 250, '250g', 'p'],
  ['tuna', '참치캔', '참치캔', 100, '100g', 'p'],
  ['thigh', '닭다리살', '닭다리살', 100, '100g', 'p'],
  ['shrimp', '새우', '새우', 100, '100g', 'p'],
  ['sausage', '닭가슴살 소시지', '닭가슴살 소시지', 70, '70g', 'p'],
  ['doenjang', '된장국', '된장국', 250, '1그릇', 'u'],
  ['miyeok', '미역국', '미역국', 250, '1그릇', 'u'],
  ['kimchijj', '김치찌개', '김치찌개', 200, '200g', 'u'],
  ['doenjj', '된장찌개', '된장찌개', 200, '200g', 'u'],
  ['sundubu', '순두부찌개', '순두부찌개', 200, '200g', 'u'],
  ['kimchi', '배추김치', '배추김치', 40, '40g', 'v'],
  ['spinach', '시금치나물', '시금치나물', 50, '50g', 'v'],
  ['sprout', '콩나물무침', '콩나물무침', 50, '50g', 'v'],
  ['broccoli', '브로콜리', '브로콜리', 70, '70g', 'v'],
  ['salad', '양상추 샐러드', '양상추 샐러드', 100, '100g', 'v'],
  ['tomato', '방울토마토', '방울토마토', 100, '100g', 'v'],
  ['gim', '조미김', '조미김', 5, '5g', 'v'],
  ['banana', '바나나', '바나나', 118, '1개', 'f'],
  ['apple', '사과', '사과', 180, '1개', 'f'],
  ['tangerine', '귤', '귤', 100, '100g', 'f'],
  ['greek', '그릭요거트', '그릭요거트', 100, '100g', 'f'],
  ['almond', '아몬드', '아몬드', 25, '25g', 'f'],
  ['nuts', '견과류', '견과류', 25, '25g', 'f'],
  ['bar', '단백질바', '단백질바', 50, '50g', 'f'],
  ['milk', '우유', '우유', 200, '200ml', 'd'],
  ['lowmilk', '저지방우유', '저지방우유', 200, '200ml', 'd'],
  ['soy', '두유', '두유', 190, '190ml', 'd'],
  ['americano', '아메리카노', '아메리카노', 355, '355ml', 'd'],
  ['zero', '제로콜라', '제로콜라', 355, '355ml', 'd'],
  ['cola', '콜라', '콜라', 355, '355ml', 'd'],
  ['ramen', '라면', '라면', 500, '1개(끓인 것)', 'q'],
  ['cup', '컵라면', '컵라면', 65, '1개', 'q'],
  ['mandu', '만두', '만두', 150, '5개', 'q'],
  ['kimchibap', '김치볶음밥', '김치볶음밥', 300, '300g', 'q'],
  ['samgak', '삼각김밥', '삼각김밥', 110, '1개', 'q'],
  ['samgaktuna', '참치마요 삼각김밥', '참치마요 삼각김밥', 100, '1개', 'q'],
  ['gimbap', '김밥', '김밥', 230, '1줄', 'q'],
  ['sandwich', '샌드위치', '샌드위치', 200, '1개', 'q'],
  ['roastsp', '군고구마', '군고구마', 150, '150g', 'q'],
  // 식당 · 술
  ['friedchk', '후라이드치킨', '후라이드치킨', 100, '100g', 'x'],
  ['yangnyeom', '양념치킨', '양념치킨', 100, '100g', 'x'],
  ['pizza', '피자', '피자', 120, '1조각', 'x'],
  ['soju', '소주', '소주', 360, '1병(360ml)', 'a'],
  ['sojuglass', '소주', '소주', 50, '1잔(50ml)', 'a'],
  ['beer', '맥주', '맥주', 500, '500ml', 'a'],
  ['makgeolli', '막걸리', '막걸리', 750, '1병(750ml)', 'a'],
];

const staples = {};
const miss = [];
for (const [key, name, dbName, g, label, grp] of STAPLES) {
  const v = per100(dbName);
  if (!v) { miss.push(dbName); continue; }
  staples[key] = [name, Math.round(v.kcal * g / 100), Math.round(v.p * g / 10) / 10, g, label, grp, v.ml ? 'l' : ''];
  console.log(`${key}\t${name} ${label}\t${staples[key][1]}kcal\t${staples[key][2]}g\t(100당 ${Math.round(v.kcal)}/${Math.round(v.p * 10) / 10} · ${v.src})`);
}
if (miss.length) console.log('!! 표에 없음(뺌):', miss.join(', '));

// 조합 — [제목 열쇠, 끼니(m 밥 끼니 · l 가벼운 끼니/간식), [[재료, 배수, 늘이고 줄일 재료인가]]]
const has = (k) => !!staples[k];
const SETS = {
  home: [
    ['생선구이 한 상', 'm', [['rice', 1, 1], ['mackerel', 1], ['doenjang', 1], ['spinach', 1], ['kimchi', 1]]],
    ['제육볶음 한 상', 'm', [['rice', 1, 1], ['jeyuk', 1], ['miyeok', 1], ['sprout', 1], ['kimchi', 1]]],
    ['닭가슴살 현미밥', 'm', [['brown', 1, 1], ['chicken', 1], ['broccoli', 1], ['sprout', 1], ['miyeok', 1]]],
    ['계란말이와 김치찌개', 'm', [['rice', 1, 1], ['roll', 1], ['kimchijj', 1], ['gim', 1]]],
    ['불고기 한 상', 'm', [['multi', 1, 1], ['bulgogi', 1], ['doenjang', 1], ['spinach', 1], ['kimchi', 1]]],
    ['두부와 된장찌개', 'm', [['multi', 1, 1], ['tofu', 1], ['doenjj', 1], ['spinach', 1], ['kimchi', 1]]],
    ['닭볶음탕 한 상', 'm', [['rice', 1, 1], ['dak', 1], ['sprout', 1], ['kimchi', 1]]],
    ['연어구이 한 상', 'm', [['brown', 1, 1], ['salmon', 1], ['miyeok', 1], ['salad', 1]]],
    ['삶은 계란과 바나나', 'l', [['egg', 1], ['banana', 1]]],
    ['삶은 계란과 방울토마토', 'l', [['egg', 1], ['tomato', 1]]],
    ['두부와 김치', 'l', [['tofu', 1], ['kimchi', 1]]],
    ['고구마와 우유', 'l', [['spotato', 1, 1], ['milk', 1]]],
  ],
  solo: [
    ['참치 계란밥', 'm', [['instant', 1, 3], ['tuna', 1], ['fried', 1], ['gim', 1]]],
    ['닭가슴살 즉석밥', 'm', [['instant', 1, 3], ['chicken', 1], ['kimchi', 1], ['gim', 1]]],
    ['라면에 계란 두 개', 'm', [['ramen', 1], ['egg', 1]]],
    ['만두와 두부', 'm', [['mandu', 1, 1], ['tofu', 1], ['kimchi', 1]]],
    ['김치볶음밥에 계란', 'm', [['kimchibap', 1, 1], ['fried', 1]]],
    ['고구마와 닭가슴살', 'm', [['spotato', 1, 1], ['chicken', 1], ['tomato', 1]]],
    ['토스트와 계란', 'l', [['bread', 1, 3], ['fried', 1], ['milk', 1]]],
    ['오트밀 한 그릇', 'l', [['oat', 1, 1], ['milk', 1], ['banana', 1]]],
    ['시리얼과 삶은 계란', 'l', [['cereal', 1, 1], ['milk', 1], ['egg', 1]]],
    ['요거트 한 컵', 'l', [['greek', 1], ['banana', 1], ['nuts', 1]]],
    ['삶은 계란과 방울토마토', 'l', [['egg', 1], ['tomato', 1]]],
  ],
  cvs: [
    ['삼각김밥과 훈제란', 'm', [['samgak', 1, 2], ['smoked', 1], ['soy', 1]]],
    ['닭가슴살과 삼각김밥', 'm', [['chicken', 1], ['samgaktuna', 1, 2], ['tomato', 1]]],
    ['김밥 한 줄과 계란', 'm', [['gimbap', 1], ['egg', 1]]],
    ['샌드위치와 우유', 'm', [['sandwich', 1], ['lowmilk', 1]]],
    ['군고구마와 닭가슴살', 'm', [['roastsp', 1, 1], ['chicken', 1], ['lowmilk', 1]]],
    ['컵라면에 훈제란', 'm', [['cup', 1], ['smoked', 1]]],
    ['요거트와 바나나', 'l', [['greek', 1], ['banana', 1], ['nuts', 1]]],
    ['단백질바와 두유', 'l', [['bar', 1], ['soy', 1]]],
    ['훈제란과 바나나', 'l', [['smoked', 1], ['banana', 1]]],
    ['훈제란과 두유', 'l', [['smoked', 1], ['soy', 1]]],
  ],
};
const sets = {};
for (const [k, list] of Object.entries(SETS)) {
  sets[k] = list.filter(([, , its]) => its.every(([s]) => has(s)));
  if (sets[k].length !== list.length) console.log('!! 재료가 없어 뺀 조합', k, list.length - sets[k].length);
}

// 식당 목록에 치킨 · 피자 · 술을 보탠다(서버 음식표 값)
const dishes = st.generic.slice();
for (const key of ['friedchk', 'yangnyeom']) if (staples[key]) dishes.push([staples[key][0], staples[key][1], staples[key][2], 100, 'chicken', 'h']);
if (staples.pizza) dishes.push(['피자 1조각', staples.pizza[1], staples.pizza[2], 120, 'west', '']);
if (staples.soju) dishes.push(['소주 1병', staples.soju[1], staples.soju[2], 360, 'drink', 'l']);
if (staples.sojuglass) dishes.push(['소주 1잔', staples.sojuglass[1], staples.sojuglass[2], 50, 'drink', 'l']);
if (staples.beer) dishes.push(['맥주 500ml', staples.beer[1], staples.beer[2], 500, 'drink', 'l']);
if (staples.makgeolli) dishes.push(['막걸리 1병', staples.makgeolli[1], staples.makgeolli[2], 750, 'drink', 'l']);
for (const k of ['friedchk', 'yangnyeom', 'pizza', 'soju', 'sojuglass', 'beer', 'makgeolli']) delete staples[k];

const out = {
  v: '2026-12-21',
  brands: st.places.map((p) => ({ n: p.n, c: p.c, s: p.s, ...(p.r ? { r: p.r } : {}), i: p.i.map((it) => (it[5] ? it : it.slice(0, 5))) })),
  dishes: dishes.map((it) => (it[5] ? it : it.slice(0, 5))),
  staples,
  sets,
};
fs.mkdirSync(require('path').dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
console.log('brands', out.brands.length, 'items', out.brands.reduce((a, b) => a + b.i.length, 0), 'dishes', out.dishes.length,
  'staples', Object.keys(staples).length, 'bytes', fs.statSync(OUT).size);
