import { test } from 'node:test';
import assert from 'node:assert/strict';
import raw from '../../data/eatGuide.json';
import {
  density, dishRow, fitSet, goalOf, guideBrand, guideSets, mealBudget, rankDishes, rankMains, searchItems, shareOf, sumParts,
  toItem, toMealItems, toStaple, SLOT_SHARE, eatTabOf, EAT_TABS,
  type EatData, type EatItem, type Budget, type Combo, isBrandEstimate
} from '../eatGuide';

const data = raw as unknown as EatData;
const brand = (n: string) => {
  const b = data.brands.find((x) => x.n === n);
  assert.ok(b, `${n} 이 데이터에 있어야 한다`);
  return { n: b.n, c: b.c, items: b.i.map(toItem) };
};
const show = process.env.EAT_PREVIEW === '1';
const line = (c: Combo) => `${c.parts.map((x) => `${x.it.n}${x.q !== 1 ? `×${x.q}` : ''}`).join(' + ')} = ${c.kcal}kcal · ${c.p ?? '?'}g${c.over ? ` (+${c.over})` : ''} [${c.tag}]`;

test('끼니 몫의 합은 1', () => {
  assert.equal(Math.round(Object.values(SLOT_SHARE).reduce((a, n) => a + n, 0) * 100), 100);
});

test('방향 — 목표 kcal 과 유지 kcal 로 가른다', () => {
  assert.equal(goalOf(1800, 2300), 'cut');
  assert.equal(goalOf(2600, 2300), 'gain');
  assert.equal(goalOf(2300, 2330), 'keep');
  assert.equal(goalOf(0, 0), 'keep');
});

test('이번 끼니 기준 — 남은 양이 적으면 줄이고, 증량은 줄이지 않는다', () => {
  assert.deepEqual(mealBudget(2000, 140, '점심'), { slot: '점심', kcal: 700, p: 49, capped: false, full: false });
  const capped = mealBudget(2000, 140, '저녁', 1600, 'cut');
  assert.equal(capped.kcal, 400);
  assert.equal(capped.capped, true);
  const full = mealBudget(2000, 140, '저녁', 2100, 'cut');
  assert.equal(full.full, true);
  assert.equal(full.kcal, 300);
  assert.equal(mealBudget(3000, 180, '저녁', 2800, 'gain').kcal, 900);
  // 남은 양이 아주 적어도 끼니 몫의 절반 밑으로는 내리지 않는다(추천이 비지 않게)
  assert.equal(mealBudget(2000, 140, '점심', 1900, 'cut').kcal, 350);
});

test('데이터 — 값이 말이 되는 범위', () => {
  assert.ok(data.brands.length >= 100);
  for (const b of data.brands) {
    // 12/24: 12개 → 5개. 치킨 브랜드(BHC · 멕시카나 …)는 식약처 표에 5~10개뿐이지만 찾는 사람이 많다(대표: 브랜드를 넓힌다)
    assert.ok(b.i.length >= 5, `${b.n} 메뉴 수`);
    for (const r of b.i) {
      const n = r[6];
      if (!n) continue;
      // 여섯 칸 — 추정 단백질이 붙은 줄(여섯째 값 2, 12/25)만 일곱 칸이고, 그 줄은 공식 단백질 칸이 비어 있다
      assert.ok(n.length === 6 || (n.length === 7 && (n[5] === 2 || n[5] === 3) && r[2] === null && typeof n[6] === 'number'), `${b.n} ${r[0]} 성분 칸 수`);
      assert.ok([0, 1, 2, 3].includes(n[5]), `${b.n} ${r[0]} 어림 표시`);
      // 열량까지 추정(3)은 영양성분을 공개하지 않는 브랜드(s = 'e')에만, 그 브랜드는 전부 추정이다
      assert.equal(n[5] === 3, b.s === 'e', `${b.n} ${r[0]} 추정 브랜드 표시`);
      for (const v of n.slice(0, 5)) assert.ok(v === null || (typeof v === 'number' && v >= 0), `${b.n} ${r[0]} 성분 값`);
      if (n[0] != null && n[2] != null) assert.ok(n[2] <= n[0] + 0.11, `${b.n} ${r[0]} 당류가 탄수화물보다 많다`);
      if (n[1] != null && n[3] != null) assert.ok(n[3] <= n[1] + 0.11, `${b.n} ${r[0]} 포화지방이 지방보다 많다`);
    }
    if (b.s === 'e') assert.ok(b.i.every((r) => r[6]?.[5] === 3), `${b.n} 추정 표시가 없는 줄`);
    for (const r of b.i) {
      assert.ok(typeof r[0] === 'string' && r[0].length > 0);
      assert.ok(r[1] >= 0 && r[1] < 8000, `${b.n} ${r[0]} kcal ${r[1]}`);
      assert.ok(r[2] === null || (r[2] >= 0 && r[2] < 700), `${b.n} ${r[0]} 단백질 ${r[2]}`);
      // 단백질 4kcal/g — 단백질 열량이 전체 열량보다 크게 넘으면 표가 틀린 것(반올림 여유 30%)
      if (r[2] != null && r[1] > 50) assert.ok(r[2] * 4 <= r[1] * 1.3, `${b.n} ${r[0]} 단백질 ${r[2]}g 이 ${r[1]}kcal 에 비해 많다`);
    }
  }
  for (const k of Object.keys(data.staples)) assert.ok(data.staples[k][1] >= 0);
  for (const kind of ['home', 'solo', 'cvs'] as const) {
    for (const s of data.sets[kind]) for (const [key] of s[2]) assert.ok(data.staples[key], `${kind} 조합의 재료 ${key}`);
  }
});

test('롯데리아 감량 — 기준 안에서 단백질 많은 버거가 먼저, 세트로 더하면 얼마인지 계산된다', () => {
  const b = brand('롯데리아');
  const bud = mealBudget(1900, 150, '점심', 0, 'cut');
  const g = guideBrand(b, bud, 'cut');
  if (show) { console.log('롯데리아 감량', bud.kcal); g.picks.forEach((c) => console.log('  ', line(c))); console.log('  가벼운', g.light.map((x) => `${x.n} ${x.kcal}`).join(' / '), '| 무거운', g.heavy.map((x) => `${x.n} ${x.kcal}`).join(' / ')); console.log('  addOn', g.addOn && `${g.addOn.side.n}+${g.addOn.drink?.n} +${g.addOn.kcal}`, 'zero', g.zeroSwap && g.zeroSwap.save); }
  assert.ok(g.picks.length >= 2);
  assert.ok(g.picks[0].kcal <= bud.kcal, '첫 추천은 기준 안');
  const ranked = rankMains(b.items, bud, 'cut');
  assert.ok(density(ranked[0]) >= density(ranked[1]) || ranked[1].kcal > bud.kcal);
  assert.equal(g.heavy[0].kcal >= g.heavy[1].kcal, true);
});

test('맥도날드 — 감자튀김 + 콜라 더하기 · 제로로 바꾸기가 표 값으로 나온다', () => {
  const b = brand('맥도날드');
  const bud = mealBudget(2000, 150, '점심', 0, 'cut');
  const g = guideBrand(b, bud, 'cut');
  if (show) { console.log('맥도날드 감량', bud.kcal); g.picks.forEach((c) => console.log('  ', line(c))); console.log('  addOn', g.addOn && `${g.addOn.side.n}+${g.addOn.drink?.n} +${g.addOn.kcal}`, 'zero', g.zeroSwap && `${g.zeroSwap.from.n}→${g.zeroSwap.to.n} -${g.zeroSwap.save}`); }
  assert.ok(g.addOn && g.addOn.drink, '감자튀김 + 콜라');
  assert.equal(g.addOn!.kcal, g.addOn!.side.kcal + g.addOn!.drink!.kcal);
  assert.ok(g.picks.every((c) => !/모닝|머핀/.test(c.parts[0].it.n)), '점심에 아침 메뉴를 권하지 않는다');
  assert.ok(g.zeroSwap && g.zeroSwap.save > 0);
  assert.ok(g.picks[0].parts.some((x) => x.it.k === 'd' && x.it.kcal <= 5), '추천 조합의 음료는 0kcal');
});

test('서브웨이 감량 — 메인 + 가벼운 소스, 빵 차이 · 무거운 소스가 표로 나온다', () => {
  const b = brand('서브웨이');
  const bud = mealBudget(1800, 140, '점심', 0, 'cut');
  const g = guideBrand(b, bud, 'cut');
  if (show) { console.log('서브웨이 감량', bud.kcal); g.picks.forEach((c) => console.log('  ', line(c))); console.log('  소스 가벼운', g.sauceLight.map((x) => `${x.n} ${x.kcal}`).join(' / '), '| 무거운', g.sauceHeavy.map((x) => `${x.n} ${x.kcal}`).join(' / ')); console.log('  빵', g.breads.map((x) => `${x.it.n} ${x.delta >= 0 ? '+' : ''}${x.delta}`).join(' / ')); }
  assert.ok(g.picks[0].kcal <= bud.kcal);
  assert.ok(g.sauceLight[0].kcal <= g.sauceHeavy[0].kcal);
  assert.ok(g.sauceHeavy[0].kcal >= 100, '마요네즈 · 랜치 같은 무거운 소스');
  assert.ok(g.breads.length >= 3);
  assert.ok(g.picks[0].parts.length >= 2, '소스가 같이 들어간다');
  assert.ok(!/샐러드/.test(g.picks[0].parts[0].it.n) && g.picks[0].parts[0].it.kcal >= bud.kcal * 0.3, '첫 추천은 한 끼가 되는 샌드위치');
  assert.ok(g.picks.some((c) => /샐러드/.test(c.parts[0].it.n)), '샐러드도 하나 보인다');
  const gain = guideBrand(b, mealBudget(3000, 180, '점심', 0, 'gain'), 'gain');
  if (show) gain.picks.forEach((c) => console.log('  증량', line(c)));
  assert.ok((gain.picks[0].p ?? 0) >= (g.picks[0].p ?? 0));
});

test('치킨 · 피자 — 나눠 먹는 메뉴는 이번 끼니 기준에 맞는 양(g)으로', () => {
  const bud = mealBudget(2000, 150, '저녁', 0, 'cut');
  for (const n of ['교촌치킨', '도미노피자', '굽네치킨']) {
    const g = guideBrand(brand(n), bud, 'cut');
    if (show) console.log(n, bud.kcal, g.shares.map((x) => `${x.it.n}: ${x.eighths ? `${x.eighths}/8판 ` : ''}${x.grams}g ${x.kcal}kcal ${x.p}g`).join(' | '));
    assert.ok(g.shares.length >= 1, n);
    for (const x of g.shares) {
      assert.ok(x.grams > 0);
      if (x.eighths == null) assert.ok(x.kcal <= bud.kcal * 1.02 || x.grams === 50, `${n} ${x.it.n} ${x.kcal}`);
    }
  }
  const whole: EatItem = { n: '피자', kcal: 2400, p: 100, g: 960, k: 'm', per100: false, whole: true, ml: false, mfds: false };
  const s = shareOf(whole, { slot: '저녁', kcal: 600, p: 40, capped: false, full: false })!;
  assert.equal(s.eighths, 2);
  assert.equal(s.grams, 240);
  assert.equal(s.kcal, 600);
});

test('카페 · 베이커리 — 음료 · 디저트의 가벼운 것과 무거운 것', () => {
  const bud = mealBudget(1900, 150, '간식', 0, 'cut');
  const sb = guideBrand(brand('스타벅스'), bud, 'cut');
  const d = sb.extremes.find((x) => x.k === 'd')!;
  if (show) console.log('스타벅스 음료', d.light.map((x) => `${x.n} ${x.kcal}`).join(' / '), '|', d.heavy.map((x) => `${x.n} ${x.kcal}`).join(' / '));
  assert.equal(d.light.length, 3);
  assert.ok(d.heavy[0].kcal > d.light[2].kcal);
  assert.ok(d.heavy[0].kcal >= d.heavy[1].kcal && d.light[0].kcal <= d.light[1].kcal);
  const pb = guideBrand(brand('파리바게뜨'), bud, 'cut');
  assert.ok(pb.extremes.some((x) => x.k === 't'));
  // 종류가 6개 미만이면 만들지 않는다(가벼운 3과 무거운 3이 겹치지 않게)
  // (12/24 · 12/25) 맘스터치 · KFC 는 공식 표의 사이드가 들어와 6개를 넘는다 — 사이드가 5개인 굽네치킨으로 본다
  assert.equal(guideBrand(brand('굽네치킨'), bud, 'cut').extremes.some((x) => x.k === 's'), false);
  assert.equal(guideBrand(brand('맘스터치'), bud, 'cut').extremes.some((x) => x.k === 's'), true);
});

test('한솥 — 단백질이 없는 표는 열량만으로 고르고 그렇게 알린다', () => {
  const g = guideBrand(brand('한솥도시락'), mealBudget(2000, 150, '점심', 0, 'cut'), 'cut');
  if (show) g.picks.forEach((c) => console.log('  한솥', line(c)));
  assert.equal(g.noProtein, true);
  assert.equal(g.picks[0].p, null);
});

test('한솥 — 공개하지 않는 성분은 추정으로 싣는다: 단백질 칸은 비워 두고(추천은 공식 값만) 추정 단백질을 따로 준다', () => {
  const b = brand('한솥도시락');
  const it = b.items.find((x) => x.n === '치킨마요')!;
  assert.equal(it.p, null);
  assert.ok(it.pe != null && it.pe > 5 && it.pe < 60);
  // 다섯 성분 모두 추정 표시가 붙는다
  assert.deepEqual([...(it.xe ?? [])].sort(), ['c', 'f', 'na', 'sf', 'su']);
  // 열량 = 4·4·9 계산과 맞는다(열량에 몫을 곱해 만든 값이므로)
  const calc = 4 * (it.x!.c ?? 0) + 4 * it.pe! + 9 * (it.x!.f ?? 0);
  assert.ok(Math.abs(calc - it.kcal) <= it.kcal * 0.03);
  // 기록에는 추정 단백질로 적힌다
  const [rec] = toMealItems([{ it, q: 1 }]);
  assert.equal(rec.p, Math.round(it.pe!));
  assert.deepEqual([...(rec.xe ?? [])].sort(), ['c', 'f', 'na', 'sf', 'su']);
  // 소스처럼 맞는 상품이 없는 줄은 추정하지 않는다
  const sauce = b.items.find((x) => x.n === '한솥 치킨마요소스')!;
  assert.equal(sauce.pe, undefined);
  assert.equal(sauce.x, undefined);
  // 공식 값이 있는 브랜드에는 추정 단백질이 없다
  assert.equal(brand('맥도날드').items.some((x) => x.pe != null), false);
});

test('모든 브랜드 — 추천이 비지 않고 계산이 깨지지 않는다', () => {
  for (const goal of ['cut', 'keep', 'gain'] as const) {
    for (const rb of data.brands) {
      const b = { c: rb.c, items: rb.i.map(toItem) };
      const bud = mealBudget(goal === 'gain' ? 3000 : 1900, 150, '점심', 0, goal);
      const g = guideBrand(b, bud, goal);
      assert.ok(g.picks.length + g.shares.length + g.light.length > 0 || rb.c === 'cafe' || rb.c === 'bakery', `${rb.n} ${goal}`);
      for (const c of g.picks) assert.ok(Number.isFinite(c.kcal) && c.kcal > 0, `${rb.n} ${goal} ${c.kcal}`);
    }
  }
});

test('집밥 · 자취 · 편의점 — 밥 양으로 기준에 맞춘다', () => {
  const cut = mealBudget(1800, 140, '저녁', 0, 'cut');
  const gain = mealBudget(3200, 180, '저녁', 0, 'gain');
  for (const kind of ['home', 'solo', 'cvs'] as const) {
    const a = guideSets(data.sets[kind], data.staples, cut, 'cut');
    const z = guideSets(data.sets[kind], data.staples, gain, 'gain');
    if (show) { console.log(kind, '감량', cut.kcal); a.forEach((c) => console.log('  ', c.title, '—', line(c))); console.log(kind, '증량', gain.kcal); z.slice(0, 3).forEach((c) => console.log('  ', c.title, '—', line(c))); }
    assert.ok(a.length >= 3);
    assert.ok(a[0].kcal <= cut.kcal, `${kind} 첫 조합은 기준 안`);
  }
  // 같은 조합이 증량 기준에서는 밥이 늘어난다
  const set = data.sets.home[0];
  const small = fitSet(set, data.staples, cut, 'cut')!;
  const big = fitSet(set, data.staples, gain, 'gain')!;
  assert.ok(big.kcal > small.kcal);
  assert.ok(big.parts[0].q >= small.parts[0].q);
  // 삼각김밥은 통째로만(1 · 2개), 즉석밥은 반 단위
  for (const c of guideSets(data.sets.cvs, data.staples, cut, 'cut')) {
    for (const x of c.parts) if (/삼각김밥/.test(x.it.n)) assert.ok(x.q === 1 || x.q === 2, `${c.title} 삼각김밥 ${x.q}`);
  }
  for (const c of guideSets(data.sets.solo, data.staples, cut, 'cut')) {
    for (const x of c.parts) if (x.it.n === '즉석밥') assert.equal((x.q * 2) % 1, 0);
  }
  // 간식 · 집밥에도 조합이 있다(감량 중 간식 기준은 작다 — 기준 안에 드는 것이 하나는 있어야 한다)
  const snackHome = guideSets(data.sets.home, data.staples, mealBudget(1710, 120, '간식', 0, 'cut'), 'cut');
  if (show) snackHome.forEach((c) => console.log('  집밥 간식', line(c)));
  assert.ok(snackHome.length >= 3);
  assert.equal(snackHome[0].over, 0);
  // 간식에는 가벼운 조합만
  const snack = guideSets(data.sets.solo, data.staples, mealBudget(2000, 140, '간식'), 'keep');
  assert.ok(snack.length >= 1 && snack.every((c) => c.kcal < 700));
});

test('식당 — 넘치면 4분의 몇만 먹으면 되는지', () => {
  const bud: Budget = { slot: '점심', kcal: 700, p: 50, capped: false, full: false };
  const jj = data.dishes.map(toItem).find((x) => x.n === '짜장면')!;
  const r = dishRow(jj, bud, 'cut');
  assert.equal(r.fits, false);
  assert.equal(r.quarters, 3);
  assert.equal(r.kcal, Math.round((jj.kcal * 3) / 4));
  const ranked = rankDishes(data.dishes.map(toItem), bud, 'cut');
  if (show) console.log('식당 700', ranked.slice(0, 8).map((x) => `${x.it.n} ${x.it.kcal}/${x.it.p}`).join(' | '), '…', ranked.slice(-4).map((x) => `${x.it.n} ${x.it.kcal} → ${x.quarters}/4 ${x.kcal}`).join(' | '));
  assert.equal(ranked[0].fits, true);
  assert.ok(ranked.findIndex((x) => !x.fits) > 10);
});

test('기록으로 — 12개까지, 무게 재료는 g 로, 메뉴는 개로, 합이 조합과 같다', () => {
  const b = brand('서브웨이');
  const g = guideBrand(b, mealBudget(1800, 140, '점심', 0, 'cut'), 'cut');
  const items = toMealItems(g.picks[0].parts, '서브웨이');
  assert.ok(items.length >= 1 && items.length <= 12);
  assert.ok(items.every((i) => i.u === '개' && i.n.startsWith('서브웨이 ')));
  assert.ok(Math.abs(items.reduce((a, i) => a + i.kcal, 0) - g.picks[0].kcal) <= items.length);
  const home = fitSet(data.sets.home[0], data.staples, mealBudget(2000, 140, '저녁'), 'keep')!;
  const hi = toMealItems(home.parts);
  assert.ok(hi.every((i) => i.u === 'g' || i.u === 'ml'));
  assert.ok(Math.abs(hi.reduce((a, i) => a + i.kcal, 0) - home.kcal) <= hi.length * 2);
  const st = toStaple('rice', data.staples.rice);
  assert.equal(toMealItems([{ it: st, q: 0.5 }])[0].q, Math.round(st.g / 2));
  assert.equal(sumParts([{ it: st, q: 2 }]).kcal, st.kcal * 2);
});

test('12/21 표 검증 — 원자료가 말이 안 되는 줄 · 틀린 분류가 추천에 오르지 않는다', () => {
  // 물리적으로 불가능한 값은 표에 없다
  for (const b of data.brands) {
    for (const r of b.i) {
      const it = toItem(r);
      if (!(it.g > 0) || !(it.kcal > 0)) continue;
      const dens = it.kcal / it.g;
      assert.ok(dens <= 9.2, `${b.n} ${it.n}: ${dens.toFixed(1)}kcal/g`);
      // 껍질튀김은 지방이 많아 100g 에 550kcal 이 공식 값이다(바른치킨 — 탄 39 · 단 13 · 지 38g 과 맞는다). 칩도 그렇다(또래오래 카사바칩 512kcal)
      if (it.k === 'm' || it.k === 's') assert.ok(dens <= (/껍질튀김|카사바칩/.test(it.n) ? 6 : 5), `${b.n} ${it.n}: 식사 메뉴가 ${dens.toFixed(1)}kcal/g`);
      if (it.p != null) assert.ok(it.p * 4 <= it.kcal * 1.3, `${b.n} ${it.n}: 단백질 ${it.p}g 이 열량 ${it.kcal} 보다 많다`);
    }
  }
  assert.ok(!data.brands.some((b) => b.n === '피자파는집'), '중량이 틀린 브랜드는 뺀다');
  const find = (bn: string, re: RegExp) => brand(bn).items.filter((it) => re.test(it.n));
  assert.ok(find('커피에반하다', /^크로크무슈$/).every((it) => it.p == null), '원자료 단백질이 이상하면 비운다');
  assert.ok(find('버거킹', /아포가토/).every((it) => it.k === 't'), '아이스크림은 디저트');
  assert.ok(find('샐러디', /^\(베이스\)/).every((it) => it.k === 'b'), '베이스 재료는 메인이 아니다');
  assert.ok(find('샐러디', /^치즈 오믈렛$|^올리브오일 치아바타$/).every((it) => it.k === 's'));
  assert.ok(find('롯데리아', /라이스버거/).every((it) => it.k === 'm'), '버거는 메인');
  assert.ok(find('맥도날드', /스낵랩/).every((it) => it.k === 's'));
  assert.equal(find('맥도날드', /^감자튀김$|^치킨너겟$/).length, 0, '공식 메뉴와 겹치는 옛 줄은 없다');
  // 피자집의 윙 · 텐더가 '추천 메인' 1등으로 올라오지 않는다
  const lunch = mealBudget(1710, 120, '점심', 0, 'cut');
  for (const n of ['지정환피자', '피자알볼로', '봉수아피자', '피자스쿨', '고피자']) {
    const g = guideBrand(brand(n), lunch, 'cut');
    for (const c of g.picks) assert.ok(!/윙|봉|텐더|스틱/.test(c.parts[0].it.n), `${n}: ${line(c)}`);
    if (show) console.log(`\n[${n}]\n` + g.picks.map(line).join('\n'));
  }
  // 꼬리표가 사실과 맞는다 — '가장 가볍게'는 셋 중 가장 가벼운 것에만, 소스 비교는 둘 이상일 때만
  for (const br of data.brands) {
    const g = guideBrand({ c: br.c, items: br.i.map(toItem) }, lunch, 'cut');
    const minK = Math.min(...g.picks.map((x) => x.kcal));
    for (const c of g.picks) if (c.tag === 'light') assert.equal(c.kcal, minK, `${br.n}: ${line(c)}`);
    assert.ok(!g.sauceLight.some((x) => g.sauceHeavy.some((y) => y.n === x.n)), `${br.n}: 같은 소스가 가벼운 · 무거운 양쪽에`);
  }
  assert.ok(find('커피에반하다', /^꿀과실차/).every((it) => it.k === 'd'), '차는 음료');
  // 서브웨이 아침 메뉴는 점심 추천에 없다
  const sub = guideBrand(brand('서브웨이'), lunch, 'cut');
  for (const c of sub.picks) assert.ok(!/에그 ?& ?치즈/.test(c.parts[0].it.n), line(c));
  if (show) for (const n of ['커피에반하다', '오르새피자', '샐러디', '버거킹', '버거리']) {
    const g = guideBrand(brand(n), lunch, 'cut');
    console.log(`\n[${n}]${g.noProtein ? ' (열량만)' : ''}\n` + g.picks.map(line).join('\n'));
  }
});

test('12/25 더한 브랜드 — 공식 표가 있는 곳은 공식 값, 없는 곳은 추정 표시', () => {
  for (const n of ['KFC', '파파이스', '설빙', '바른치킨']) assert.equal(data.brands.find((b) => b.n === n)?.s, 'o', n);
  for (const n of ['고봉민김밥', '얌샘김밥', '죠스떡볶이', '청년다방', '페리카나', '노랑통닭', '새마을식당', '홍콩반점']) {
    const b = data.brands.find((x) => x.n === n)!;
    assert.equal(b?.s, 'e', n);
    for (const r of b.i) {
      const it = toItem(r);
      assert.equal(it.p, null, `${n} ${it.n}: 추정 단백질은 공식 칸에 넣지 않는다`);
      assert.ok((it.pe ?? 0) > 0 && it.kcal > 0 && it.g > 0, `${n} ${it.n}`);
    }
  }
  const it = brand('설빙').items.find((x) => x.n === '팥인절미설빙')!;
  assert.deepEqual([it.kcal, it.p, it.x?.su, it.x?.na], [710, 26, 76, 330]);
  assert.equal(brand('KFC').items.find((x) => x.n === '징거더블다운')?.p, 67);
});

test('12/25 편의점 · 닭가슴살 · 빠진 브랜드 28곳 — 근거에 맞는 표시로 들어 있다', () => {
  const by = (n: string) => { const b = data.brands.find((x) => x.n === n); assert.ok(b, n); return b; };
  assert.ok(data.brands.length >= 182);
  // 포장 표시값 — 식약처 표가 근거라 추정이 아니고, 확인한 날이 있다
  for (const n of ['CU', 'GS25', '세븐일레븐', '이마트24', '하림', '허닭', '맛있닭', '한끼통살', '잇메이트', '랭커', '바르닭', '햇살닭', '미트리']) {
    const b = by(n);
    assert.deepEqual([b.c, b.s, typeof b.r], ['pack', 'm', 'string'], n);
    for (const r of b.i) assert.ok(r[2] !== null && r[6]?.[5] === 0, `${n} ${r[0]}: 표시값은 어림이 아니다`);
  }
  for (const n of ['포케올데이', '폴바셋', '또래오래', '파이브가이즈', '지코바']) assert.equal(by(n).s, 'o', n);
  for (const n of ['김밥천국', '두찜', '깐부치킨', '땅땅치킨', '훌랄라참숯치킨', '탕화쿵푸마라탕', '명륜진사갈비', '큰맘할매순대국', '아웃백', '쉐이크쉑']) assert.equal(by(n).s, 'e', n);
  // 여러 번 나눠 먹는 큰 봉지를 한 끼로 권하지 않는다
  for (const n of ['하림', '한끼통살']) for (const it of brand(n).items) if (/텐더|비엔나|꿔바로우/.test(it.n)) assert.ok(it.per100 || it.g <= 250, `${n} ${it.n} ${it.g}g`);
  // 또래오래의 100g 당 값이 한 마리 값으로 읽히지 않는다
  assert.ok(brand('또래오래').items.every((it) => !/한마리/.test(it.n)));
});

test('찾기 — 띄어쓰기를 무시한다', () => {
  const b = brand('맥도날드');
  assert.ok(searchItems(b.items, '빅 맥').some((x) => x.n.includes('빅맥')));
  assert.equal(searchItems(b.items, '없는메뉴이름').length, 0);
});

test("골라 담기를 열 때 처음 펼칠 것 — 주소의 tab 값('/eat?tab=recent'). 없거나 모르는 값이면 아무것도 안 펼친다", () => {
  assert.deepEqual([...EAT_TABS], ['recent', 'mine', 'home', 'solo', 'cvs', 'dish', 'staple']);
  for (const tab of EAT_TABS) assert.equal(eatTabOf(tab), tab);
  for (const bad of [undefined, null, '', '최근', 'Recent', 'recent ', 'brand', 'find', 3, { tab: 'recent' }, []]) assert.equal(eatTabOf(bad), null);
  // 같은 열쇠가 두 번 오면 배열 — 첫 값
  assert.equal(eatTabOf(['recent', 'cvs']), 'recent');
  assert.equal(eatTabOf(['nope', 'cvs']), null);
});

test('성분(12/24): 담은 메뉴의 탄수화물 · 지방 · 나트륨이 기록 항목에 단위 1 당 값으로 실린다', () => {
  const brand = data.brands.find((b) => b.n === '맘스터치')!;
  const raw = brand.i.find((r) => r[6] && !(r[5] ?? '').includes('h') && !(r[5] ?? '').includes('w'))!;
  const it = toItem(raw);
  assert.ok(it.x && it.x.na != null, '성분이 읽힌다');
  const [e] = toMealItems([{ it, q: 2 }]);
  assert.equal(e.u, '개');
  assert.equal(e.x?.na, it.x.na, '개 단위는 한 개 값 그대로');
  if (raw[6]![5]) assert.deepEqual(e.xe, ['c', 'f'].filter((k) => it.x![k as 'c' | 'f'] != null));
  const per100 = toItem(data.brands.find((b) => b.i.some((r) => r[6] && (r[5] ?? '').includes('h')))!.i.find((r) => r[6] && (r[5] ?? '').includes('h'))!);
  const [w] = toMealItems([{ it: per100, q: 2 }]);
  assert.equal(w.u === 'g' || w.u === 'ml', true);
  assert.ok(Math.abs(w.x!.na! * w.q - per100.x!.na! * 2) <= Math.max(1, per100.x!.na! * 0.01), '무게 단위는 g 당 값 × 양');
});

test('영양성분을 공개하지 않는 브랜드 — 추정치로 넣고, 추정이라는 표시가 화면 · 기록까지 따라간다', () => {
  for (const n of ['본죽', '본도시락', '이삭토스트', '네네치킨', '명랑핫도그', '신전떡볶이', '엽기떡볶이', '김가네']) assert.equal(data.brands.find((b) => b.n === n)?.s, 'e', n);
  const b = brand('본죽');
  const it = b.items.find((x) => x.n === '쇠고기야채죽')!;
  assert.equal(it.ke, true);
  assert.equal(it.p, null); // 공식 단백질이 아니다 — 추천 순위에 쓰지 않는다
  assert.ok(it.pe! > 5 && it.kcal > 300 && it.kcal < 700 && it.g >= 500);
  const [rec] = toMealItems([{ it, q: 0.5 }], '본죽');
  assert.equal(rec.u, '개');
  assert.equal(rec.kcal, Math.round(it.kcal / 2));
  assert.equal(rec.approx, true);
  assert.equal(rec.sure, 'mid');
  assert.ok(rec.p > 0 && isBrandEstimate(rec));
  // 식약처 · 공식 값에는 추정 표시가 붙지 않는다
  const [mac] = toMealItems([{ it: brand('맥도날드').items[0], q: 1 }], '맥도날드');
  assert.equal(mac.approx, undefined);
  assert.equal(isBrandEstimate(mac), false);
  // 사진 · 글의 AI 어림값과 섞이지 않는다
  assert.equal(isBrandEstimate({ approx: true }), false);
  // 추천 조합은 추정 단백질로 줄 세우지 않고(단백질 꼬리표가 없다), 합만 보여 준다
  const g = guideBrand(b, mealBudget(2400, 150, '점심', 0, 'keep'), 'keep');
  assert.equal(g.noProtein, true);
  assert.ok(g.picks.length > 0 && g.picks.every((c) => c.p === null && c.pe! > 0 && c.tag !== 'protein' && c.tag !== 'dense'));
  // 한 마리 메뉴의 몫에도 추정 단백질이 붙는다
  const ch = guideBrand(brand('네네치킨'), mealBudget(2400, 150, '저녁', 0, 'keep'), 'keep');
  assert.ok(ch.shares.length > 0 && ch.shares.every((x) => x.p === null && x.pe! > 0));
});
