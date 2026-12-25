// 단위 바꾸기 · 치킨 반 마리 · 음식표에 없는 음식(12/25 대표 답 3 · 4) — 서버(functions/lib)와 앱 쪽 함수를 같이 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MORE_FOODS, moreFind, moreUnits, moreWhy } from '../moreFoods';
import { moreEntry, moreRows, whyText } from '../moreItem';
import { cleanUnits, fmtQty, showUnit, stepped, switchUnit, unitChoices } from '../mealUnit';
import { guideItem, saysBrand } from '../guideText';
import { findKey } from '../foodFind';
import { toMealItems, wholeBird, type EatData } from '../eatGuide';
import { searchEat } from '../eatSearch';
import { toReused } from '../mealReuse';
import { recipePer } from '../myFoods';
import type { MealEntryItem } from '../../types';

(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');
const { textMeal, relookupItem, normalizePhoto } = await import('../../../functions/src/photoMeal');
const { hasFoodKey } = await import('../../../functions/src/foodDb');
const { ALIAS } = await import('../../../functions/src/mealQty');
const guide = JSON.parse(readFileSync('src/data/eatGuide.json', 'utf8')) as EatData;

type Srv = ReturnType<typeof textMeal>[number];
const seen = (i: Srv) => { const s = showUnit(i as MealEntryItem & { ud?: string }); return `${s.n} ${fmtQty(s.q)}${s.u}`; };
const say = (t: string) => textMeal([t]).map(seen).join(' + ');
const kcal = (t: string) => textMeal([t]).reduce((a, i) => a + i.kcal, 0);

test('치킨을 이름만 적으면 반 마리 — 옛 앱이 받는 값(g)과 새 앱이 보이는 값(마리)이 같은 열량이다', () => {
  for (const n of ['치킨', '후라이드치킨', '양념치킨', '순살치킨', 'BBQ 황금올리브', '교촌 허니콤보', '치킨 반마리', '치킨 1인분', '치킨 반']) assert.match(say(n), / 0\.5마리$/, n);
  const [i] = textMeal(['치킨']);
  assert.equal(i.u, 'g'); assert.equal(i.q, 440);
  assert.equal(showUnit(i as never).kcal, i.kcal);
  assert.equal(say('치킨 1마리'), '치킨 1마리');
  assert.equal(say('치킨 3조각'), '치킨 3조각');
  assert.equal(say('치킨 300g'), '치킨 300g');
  // 한 마리로 안 파는 치킨 · 치킨이 든 다른 음식은 그대로
  for (const n of ['탄두리치킨', '치킨너겟', '치킨버거', 'BBQ 치즈볼', '교촌 웨지감자', '치킨마요덮밥', '치킨샐러드']) assert.doesNotMatch(say(n), /마리/, n);
});

test('적은 말 그대로의 단위로 보인다', () => {
  for (const [t, want] of [
    ['밥 2공기', '밥 2공기'], ['밥', '밥 1공기'], ['김치찌개', '김치찌개 1인분'], ['김치찌개 한 그릇', '김치찌개 1그릇'], ['소주 2병', '소주 2병'], ['소주 3잔', '소주 3잔'],
    ['피자', '피자 2조각'], ['피자 1판', '피자 1판'], ['아메리카노 2잔', '아메리카노 2잔'], ['콜라 한캔', '콜라 1캔'], ['계란 3개', '계란 3개'], ['참치김밥 2줄', '참치김밥 2줄'],
    ['밥 150g', '밥 150g'], ['닭가슴살', '닭가슴살 100g'], ['두부 반모', '두부 0.5모'], ['참치캔', '참치캔 1캔'],
  ] as const) assert.equal(say(t), want);
  // '밥'으로 끝나는 요리에 공기를 붙이지 않는다 · 마른 면 상품은 g 로 바꾸지 않는다
  assert.equal(textMeal(['김밥'])[0].us?.['공기'], undefined);
  assert.equal(textMeal(['신라면'])[0].us, undefined);
});

test('개수로 적은 음식은 개수대로 — 붕어빵 3개가 80g, 마늘 5쪽이 150g 이 되지 않는다', () => {
  for (const [t, g, want] of [
    ['붕어빵 3개', 270, '붕어빵 3개'], ['마늘 5쪽', 25, '마늘 5쪽'], ['상추 10장', 80, '상추 10장'], ['키위 2개', 180, '키위 2개'], ['새우 10마리', 150, '새우 10마리'], ['전복 3개', 105, '전복 3개'],
    ['호두 5알', 25, '호두 5알'], ['딸기 10개', 170, '딸기 10개'], ['포도 1송이', 300, '포도 1송이'], ['어묵 2꼬치', 100, '어묵 2꼬치'], ['연어초밥 5개', 150, '연어초밥 5개'], ['메추리알 5개', 50, '메추리알 5개'],
    ['고등어 1토막', 70, '고등어 1토막'], ['요구르트 5개', 325, '요구르트 5개'], ['순두부 1봉지', 350, '순두부 1봉지'], ['간짜장', 650, '간짜장 1인분'], ['컵밥', 300, '컵밥 1개'],
  ] as const) {
    const [i] = textMeal([t]);
    assert.equal(i.q, g, t);
    assert.equal(seen(i), want);
  }
  assert.equal(say('비타민 2정'), '비타민 2알'); assert.equal(say('믹스커피 2스틱'), '믹스커피 2봉지');
  for (const n of ['사케', '보드카', '무알콜 맥주', '이슬톡톡', '자몽에이슬', '깻잎', '홍삼스틱 1포']) assert.ok(kcal(n) > 0, n);
});

test('단위 바꾸기 — 열량은 그대로, 갔다 오면 처음 양으로', () => {
  // 나머지 성분(곁표)은 시험 환경에서 읽히지 않아 넣어 준다
  const c = showUnit({ ...textMeal(['치킨'])[0], x: { c: 0.1421, na: 4.3 } } as never) as MealEntryItem;
  assert.deepEqual(unitChoices(c), ['조각', '마리', 'g']);
  const piece = switchUnit(c, '조각');
  assert.equal(fmtQty(piece.q), '4.9');
  assert.equal(piece.kcal, c.kcal);
  assert.ok(Math.abs(piece.q * piece.k1 - c.kcal) < 1);
  const g = switchUnit(piece, 'g');
  assert.equal(g.q, 440);
  assert.ok(Math.abs(g.q * g.k1 - c.kcal) < 1);
  // 나머지 성분도 같이 움직인다(합계가 같다)
  for (const k of ['c', 'na']) assert.ok(Math.abs((g.x![k]! * g.q) / (c.x![k]! * c.q) - 1) < 0.01, k);
  assert.deepEqual(switchUnit(c, '판'), c);
  // 눈금 — 4.9조각에서 + 는 5, − 는 4.5
  assert.equal(stepped(piece, 1), 5); assert.equal(stepped(piece, -1), 4.5);
  assert.equal(stepped({ q: 0.5, u: '마리' }, -1), 0.5); assert.equal(stepped({ q: 1, u: '마리' }, 1), 1.5);
  assert.equal(stepped({ q: 210, u: 'g' }, 1), 230); assert.equal(stepped({ q: 5, u: 'g' }, -1), 5); assert.equal(stepped({ q: 3, u: 'g' }, -1), 3);
  // 무게가 같은 말은 하나만
  assert.deepEqual(unitChoices(textMeal(['닭가슴살'])[0] as never), ['팩', 'g']);
});

test('단위 표가 없거나 이상하면 단위는 고정이다(옛 서버 · 옛 기록 · 손댄 값)', () => {
  const base: MealEntryItem = { n: '밥', q: 1, u: '공기', kcal: 300, p: 6, k1: 300, p1: 6 };
  for (const us of [undefined, null, [], 'x', {}, { 공기: 210 }, { g: 1, 개: 3 }, { 공기: 0, g: 1 }, { 공기: NaN, g: 1 }, { 공기: 210, g: Infinity }]) {
    assert.deepEqual(unitChoices({ ...base, us: us as never }), []);
    assert.equal(switchUnit({ ...base, us: us as never }, 'g').u, '공기');
  }
  assert.equal(Object.keys(cleanUnits(Object.fromEntries([['공기', 210], ...Array.from({ length: 30 }, (_, i) => [`u${i}`, i + 1])]), '공기')!).length, 8);
  assert.deepEqual(showUnit({ ...base, ud: 3 } as never), base);
});

test('바꾼 단위로 저장한 줄의 이름을 고치면 — 같은 단위 또는 그 음식의 양으로(1g 이 되지 않는다)', () => {
  const r = (n: string, q: number, u: string, k1 = 2000) => relookupItem({ n, q, u, k1, p1: 1, sure: 'low' })!;
  assert.deepEqual([r('양념치킨', 0.5, '마리').q, r('양념치킨', 0.5, '마리').u], [0.5, '마리']);
  assert.ok(r('양념치킨', 0.5, '마리').kcal > 900);
  assert.ok(r('김밥', 1, '마리').kcal > 200);
  assert.ok(r('김치찌개', 1, '공기').kcal > 100);
  assert.deepEqual([r('현미밥', 2, '공기').q, r('현미밥', 2, '공기').u], [2, '공기']);
  const lost = r('없는음식이름', 0.5, '마리');
  assert.deepEqual([lost.kept, lost.q, lost.u, lost.kcal], [true, 0.5, '마리', 1000]);
});

test('음식표에 없던 음식 — 0kcal 로 적히지 않고, 추정치에는 까닭이 있다', () => {
  for (const [t, want, lo, hi] of [
    ['믹스커피', '믹스커피 1봉지', 48, 54], ['믹스커피 2잔', '믹스커피 2잔', 98, 106], ['박카스', '박카스 1병', 38, 45], ['박카스F', '박카스F 1병', 46, 52],
    ['하이볼', '하이볼 1잔', 150, 220], ['레몬 하이볼 2잔', '레몬 하이볼 2잔', 300, 440], ['군대리아', '군대리아 1인분', 760, 790], ['빵식', '빵식 1인분', 760, 790],
    ['전투식량', '전투식량 1개', 1100, 1370], ['전투식량 1형', '전투식량 1형 1개', 1300, 1300], ['전투식량 2형', '전투식량 2형 1개', 1101, 1101], ['전투식량 김치밥', '전투식량 김치밥 1개', 1100, 1370],
    ['맛스타', '맛스타 1캔', 80, 90], ['맛스타 사과맛', '맛스타 사과맛 1캔', 80, 90], ['짬밥', '짬밥 1인분', 1000, 1150], ['항정살 200g', '항정살 200g', 600, 625], ['양꼬치 10꼬치', '양꼬치 10꼬치', 380, 420],
  ] as const) {
    assert.equal(say(t), want);
    const k = kcal(t);
    assert.ok(k >= lo && k <= hi, `${t} ${k}`);
  }
  // 대표가 짚은 여섯 — 공식 값(믹스커피)은 그냥, 나머지는 추정치와 까닭
  assert.equal(moreWhy('믹스커피'), null);
  assert.equal(textMeal(['믹스커피'])[0].approx, undefined);
  for (const n of ['박카스', '하이볼', '군대리아', '전투식량', '맛스타']) {
    assert.ok(moreWhy(n), n);
    const [i] = textMeal([n]);
    assert.equal(i.approx, true, n);
    assert.ok(i.xe?.length, n);
    assert.ok(whyText(i as MealEntryItem), n);
  }
  // 칼로리를 직접 고친 줄(성분이 떼어진 것)에는 까닭을 붙이지 않는다
  assert.equal(whyText({ n: '하이볼', q: 1, u: '잔', kcal: 100, p: 0, k1: 100, p1: 0, approx: true }), undefined);
});

test('여러 음식과 섞어 적어도 읽힌다 · 값이 달라지는 말은 이 표로 읽지 않는다', () => {
  assert.equal(say('치킨 하이볼'), '치킨 0.5마리 + 하이볼 1잔');
  assert.equal(say('삼겹살이랑 소맥 3잔'), '삼겹살 1인분 + 소맥 3잔');
  assert.equal(say('전투식량 맛스타'), '전투식량 1개 + 맛스타 1캔');
  assert.equal(say('떡볶이 순대 간').split(' + ').length, 3);
  assert.ok(kcal('무알콜 하이볼') < 200);
  assert.equal(moreFind('제로 하이볼'), undefined);
  assert.equal(moreFind('박카스 젤리'), undefined);
  assert.equal(moreFind('항정살덮밥'), undefined);
  // 사진에서 온 줄 — ml 로 어림한 믹스커피는 1봉지, 무게를 모르는 전투식량은 1개
  const ph = normalizePhoto({ food: true, items: [
    { n: '믹스커피', q: 120, u: 'ml', g: 120, sure: 'high', kcal100: 40, p100: 1 }, { n: '전투식량', q: 500, u: 'g', g: 500, sure: 'mid', kcal100: 200, p100: 8 },
  ] });
  assert.deepEqual(ph.items.map((i) => `${i.q}${i.u}`), ['1봉지', '1개']);
});

test('표의 숫자 — 열량이 탄단지와 맞고(술 · 식이섬유 제외), 이름이 겹치지 않으며, 까닭이 세 언어에 다 있다', () => {
  const dict = ['en', 'ja', 'zh'].map((l) => JSON.parse(readFileSync(`src/i18n/${l}/ui.json`, 'utf8')) as Record<string, string>);
  const names = new Map<string, string>();
  for (const f of MORE_FOODS) {
    const { kcal: k, p, c = 0, f: fat = 0, sf = 0, su = 0 } = f.v;
    const calc = p * 4 + c * 4 + fat * 9;
    if (!/(주|술|하이볼|소맥|토닉|모히또|톡톡)$/.test(f.n) && k > 30) assert.ok(Math.abs(calc / k - 1) < 0.32, `${f.n} ${k} / ${Math.round(calc)}`);
    assert.ok(sf <= fat + 0.01 && su <= c + 0.01, f.n);
    assert.ok(f.g > 0 && moreUnits(f)[f.u] > 0, f.n);
    for (const key of [f.n, ...(f.a ?? '').split('|').filter(Boolean)]) {
      const nk = key.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
      assert.ok(!names.has(nk), `${key}: ${names.get(nk)} · ${f.n}`);
      names.set(nk, f.n);
      assert.equal(moreFind(key)?.food.n, f.n);
    }
    for (const d of dict) { assert.ok(d[f.n], `사전에 없음: ${f.n}`); if (f.why) assert.ok(d[f.why], `사전에 없음: ${f.why}`); }
    const e = moreEntry(f);
    assert.ok(Math.abs(e.kcal - e.q * e.k1) <= 1, f.n);
    // 서버와 골라 담기의 값이 같다
    const srv = textMeal([f.n])[0];
    assert.deepEqual([srv.q, srv.u, srv.kcal, srv.p, !!srv.approx], [e.q, e.u, e.kcal, e.p, !!e.approx], f.n);
  }
  for (const d of dict) for (const u of ['마리', '판', '공기', '인분', '조각', '줄', '장', '개', '잔', '캔', '병', '큰술', '스쿱', '줌', '팩', '모', '봉지', '접시', '그릇', '컵', '알', '꼬치', '덩이', '단위', '추정치']) assert.ok(d[u], u);
  // 다른 이름으로 이은 음식은 전부 표에 있다
  for (const [k, [to]] of Object.entries(ALIAS)) assert.ok(hasFoodKey(to) || textMeal([to])[0]?.kcal > 0 || /물$|water/.test(k), `${k} → ${to}`);
});

test('골라 담기 — 표에 없던 음식이 다른 이름으로도 나오고, 단위째 담긴다', () => {
  const rows = moreRows(new Set([findKey('닭꼬치')]));
  assert.ok(!rows.some((r) => r.it.n === '닭꼬치'));
  const mix = rows.find((r) => r.alt?.split('|').includes(findKey('맥심')))!;
  assert.equal(mix.it.n, '믹스커피'); assert.equal(mix.it.ke, undefined); assert.equal(mix.it.more, true);
  // 다른 이름은 통째로 같을 때 먼저, 일부만 맞으면 맨 뒤
  const look = (q: string) => searchEat(rows, [], q).foods.map((r) => r.it.n);
  assert.equal(look('맥심')[0], '믹스커피'); assert.equal(look('짬밥')[0], '병영식'); assert.equal(look('군대')[0], '군대리아');
  const withBird = [{ prefix: '', it: { n: '양념치킨' } as never, nk: findKey('양념치킨'), name: findKey('양념치킨') }, ...rows];
  assert.equal(searchEat(withBird, [], '치킨').foods[0].it.n, '양념치킨');
  assert.ok(wholeBird({ n: '양념치킨', k: 'm' })); assert.ok(!wholeBird({ n: '콜팝치킨', k: 'm' }, true)); assert.ok(!wholeBird({ n: '감자튀김', k: 's' }, true));
  const hi = rows.find((r) => r.it.n === '하이볼')!;
  assert.equal(hi.it.ke, true);
  const [saved] = toMealItems([{ it: hi.it, q: 2 }]);
  assert.deepEqual([saved.q, saved.u, saved.approx, saved.us?.['잔']], [2, '잔', true, 245]);
  // 단위를 바꿔 담아도 열량이 같다
  const c = toReused(showUnit(textMeal(['치킨'])[0] as never) as MealEntryItem);
  const sw = { ...c, ...toReused(switchUnit(c.rec, '조각')) };
  const a = toMealItems([{ it: c, q: 1 }])[0], b = toMealItems([{ it: sw, q: 1 }])[0];
  assert.equal(a.kcal, b.kcal); assert.equal(b.u, '조각');
  // 세는 단위의 무게를 알면 레시피의 무게도 안다
  assert.equal(recipePer([a], 1).g, 440);
});

test('서버 표에 없는 브랜드 메뉴는 앱의 브랜드 표에서', () => {
  const menu = (b: string) => guide.brands.find((x) => x.n === b)!.i;
  const bhc = menu('BHC').find((r) => r[0] === '콜팝치킨')!;
  assert.equal(guideItem(guide, `BHC ${bhc[0]}`)?.n, 'BHC 콜팝치킨');
  const fried = menu('네네치킨').find((r) => r[0] === '후라이드')!;
  assert.equal(guideItem(guide, '네네치킨 후라이드')!.kcal, Math.round(fried[1] / 2));
  assert.equal(guideItem(guide, '네네치킨 후라이드 1마리')!.kcal, Math.round(fried[1]));
  assert.equal(guideItem(guide, '없는 브랜드 메뉴'), null);
  assert.equal(guideItem(guide, 'BHC'), null);
  // 샌드위치 길이 — 표의 값이 15cm 하나라 30cm 는 두 개(12/26, 전에는 길이를 붙이면 못 찾았다)
  const egg = guideItem(guide, '서브웨이 에그마요')!;
  assert.ok(egg.kcal > 0);
  assert.equal(guideItem(guide, '서브웨이 에그마요 15cm')!.kcal, egg.kcal);
  assert.equal(guideItem(guide, '서브웨이 에그마요 30cm')!.kcal, egg.kcal * 2);
  assert.equal(guideItem(guide, ''), null);
  // 컵으로 파는 메뉴는 반 마리가 아니다 · 100g당 값뿐인 치킨은 마리로
  assert.ok(guideItem(guide, 'BHC 콜팝치킨')!.kcal < 700);
  const gold = guideItem(guide, '굽네치킨 고추바사삭 치킨')!;
  assert.deepEqual([gold.q, gold.u], [0.5, '마리']); assert.ok(gold.kcal > 900 && gold.kcal < 1200);
  assert.deepEqual([guideItem(guide, '굽네치킨 고추바사삭 치킨 3조각')!.q, guideItem(guide, '굽네치킨 고추바사삭 치킨 300g')!.u], [3, 'g']);
  assert.equal(saysBrand('BHC 콜팝치킨'), true); assert.equal(saysBrand('치킨'), false); assert.equal(saysBrand('맥도날드'), false);
  // 편의점 · 닭가슴살(12/25) — 별명으로 적어도 그 상품, 큰 봉지(100g당)는 이름만 적으면 한 팩 100g
  const cu = menu('CU').find((r) => /삼각김밥/.test(r[0]))!;
  assert.equal(guideItem(guide, `씨유 ${cu[0]}`)?.n, `CU ${cu[0]}`);
  const bag = menu('하림').find((r) => r[4] === 'm' && r[5].includes('h'))!;
  assert.equal(guideItem(guide, `하림 ${bag[0]}`)!.kcal, Math.round(bag[1]));
  assert.equal(guideItem(guide, '하림 닭가슴살'), null); // 어느 상품인지 모르면 비슷한 것으로 바꿔 적지 않는다
  let ok = 0, all = 0;
  for (const b of guide.brands) for (const r of b.i.slice(0, 20)) { all++; if (guideItem(guide, `${b.n} ${r[0]}`)) ok++; }
  assert.ok(ok / all > 0.97, `${ok}/${all}`);
});

test('화면 — 단위 고르기 · 추정 까닭이 두 화면에 있다', () => {
  const ed = readFileSync('src/components/meal/MealEditor.tsx', 'utf8');
  assert.match(ed, /unitChoices\(it\)\.map/); assert.match(ed, /switchUnit\(x, u\)/); assert.match(ed, /whyText\(it\) \?/);
  const eat = readFileSync('app/eat.tsx', 'utf8');
  assert.match(eat, /moreRows\(/); assert.match(eat, /setUnitOf\(r\.id, u\)/); assert.match(eat, /whyText\(r\.it\.rec\)/);
  assert.match(readFileSync('src/services/mealService.ts', 'utf8'), /unitFields\(\{ us, u \}\)/);
});
