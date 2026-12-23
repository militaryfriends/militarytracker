import { test } from 'node:test';
import assert from 'node:assert/strict';
import raw from '../../data/eatGuide.json';
import { reusedQty, toItem, toMealItems, toStaple, type EatData, type Part } from '../eatGuide';
import {
  cleanEntry, dayBefore, frequentItems, hasReusable, nameKey, recentItems, reuseAddMult, reuseName, reuseRowId, reuseStep, reuseStepSize,
  sameSlotYesterday, toReused, REUSE_MAX,
} from '../mealReuse';
import { useLangStore } from '../../i18n';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import type { MealEntryItem, MealRecord } from '../../types';

const data = raw as unknown as EatData;

const item = (n: string, q: number, u: string, kcal: number, p = 0, extra: Partial<MealEntryItem> = {}): MealEntryItem => ({
  n, q, u, kcal, p, k1: kcal / q, p1: p / q, ...extra,
});
let seq = 0;
/** 기록 한 건 — at 은 기록 시각(ISO), date 는 그날의 현지 날짜 열쇠 */
const meal = (date: string, t: string, items: MealEntryItem[], at?: string, src: MealRecord['src'] = 'manual'): MealRecord => ({
  userId: 'u1', date, createdAt: at ?? `${date}T0${(seq++ % 9) + 1}:00:00.000Z`, t, items,
  kcal: items.reduce((a, i) => a + (i?.kcal || 0), 0), p: items.reduce((a, i) => a + (i?.p || 0), 0), src,
});
/** 다시 담아 그대로(배수 1) 기록으로 */
const relog = (rows: { it: Part['it'] }[], prefix = '') => rows.flatMap((r) => toMealItems([{ it: r.it, q: 1 }], prefix));

test('빈 기록 — 탭을 만들 것이 없다', () => {
  assert.deepEqual(recentItems([]), []);
  assert.deepEqual(frequentItems([]), []);
  assert.equal(sameSlotYesterday([], '점심', '2026-12-21'), null);
  // 항목이 비었거나 모양이 깨진 기록은 건너뛴다(서버 문서를 검사 없이 받는다)
  const broken = [
    meal('2026-12-20', '점심', []),
    { ...meal('2026-12-20', '점심', []), items: undefined as unknown as MealEntryItem[] },
    meal('2026-12-20', '점심', [
      null as unknown as MealEntryItem,
      item('', 1, '개', 100),
      item('양 없음', 0, 'g', 100),
      { n: '칼로리 없음', q: 1, u: '개', kcal: Number.NaN, p: 0, k1: 0, p1: 0 },
      { n: '단위 없음', q: 1, u: '', kcal: 10, p: 0, k1: 10, p1: 0 },
    ]),
  ];
  assert.deepEqual(recentItems(broken), []);
  assert.deepEqual(frequentItems(broken), []);
  assert.equal(sameSlotYesterday(broken, '점심', '2026-12-21'), null);
});

test('최근에 먹은 것 — 이름이 같으면 한 번만(가장 최근 값), 최신 순, 개수 제한', () => {
  const meals = [
    meal('2026-12-18', '점심', [item('현미밥', 150, 'g', 258, 5), item('닭가슴살', 100, 'g', 165, 31)], '2026-12-18T03:00:00.000Z'),
    meal('2026-12-20', '저녁', [item('현미 밥', 210, 'g', 361, 7), item('김치찌개', 400, 'g', 244, 15)], '2026-12-20T10:00:00.000Z'),
    meal('2026-12-19', '아침', [item('바나나', 1, '개', 93, 1)], '2026-12-19T00:00:00.000Z'),
  ];
  // 저장 순서와 상관없이 기록 시각으로 줄 세운다
  const rows = recentItems(meals);
  assert.deepEqual(rows.map((r) => r.it.n), ['현미 밥', '김치찌개', '바나나', '닭가슴살']);
  // 띄어쓰기만 다른 이름은 같은 음식 — 최근 기록의 양 · 숫자를 쓴다
  assert.equal(nameKey('현미 밥'), nameKey('현미밥'));
  assert.equal(rows[0].it.rec.q, 210);
  assert.equal(rows[0].it.kcal, 361);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].at, '2026-12-20T10:00:00.000Z');
  assert.equal(recentItems(meals, 2).length, 2);

  const many = [meal('2026-12-20', '점심', Array.from({ length: 12 }, (_, i) => item(`음식${i}`, 1, '개', 100 + i))),
    meal('2026-12-19', '점심', Array.from({ length: 12 }, (_, i) => item(`다른음식${i}`, 1, '개', 200 + i)))];
  assert.equal(recentItems(many).length, 20);
  assert.equal(recentItems(many, 30).length, 24);
});

test('자주 먹은 것 — 2번 이상 기록한 것만, 많이 나온 순, 8개까지', () => {
  const meals = [
    meal('2026-12-20', '아침', [item('그릭요거트', 150, 'g', 150, 13), item('바나나', 1, '개', 93, 1)], '2026-12-20T00:00:00.000Z'),
    meal('2026-12-19', '아침', [item('그릭요거트', 100, 'g', 100, 9), item('바나나', 1, '개', 93, 1)], '2026-12-19T00:00:00.000Z'),
    meal('2026-12-18', '아침', [item('그릭요거트', 100, 'g', 100, 9), item('삶은 계란', 2, '개', 136, 12)], '2026-12-18T00:00:00.000Z'),
    // 한 기록 안에 같은 이름이 두 번 있어도 한 번으로 센다
    meal('2026-12-17', '간식', [item('아몬드', 20, 'g', 120, 4), item('아몬드', 10, 'g', 60, 2)], '2026-12-17T06:00:00.000Z'),
  ];
  const rows = frequentItems(meals);
  assert.deepEqual(rows.map((r) => [r.it.n, r.count]), [['그릭요거트', 3], ['바나나', 2]]);
  // 값은 가장 최근 기록의 것
  assert.equal(rows[0].it.rec.q, 150);
  assert.deepEqual(frequentItems(meals, 3).map((r) => r.it.n), ['그릭요거트']);
  // 같은 횟수면 최근에 먹은 것이 먼저
  const tie = [
    meal('2026-12-20', '점심', [item('가', 1, '개', 10)], '2026-12-20T03:00:00.000Z'),
    meal('2026-12-19', '점심', [item('나', 1, '개', 10), item('가', 1, '개', 10)], '2026-12-19T03:00:00.000Z'),
    meal('2026-12-18', '점심', [item('나', 1, '개', 10)], '2026-12-18T03:00:00.000Z'),
  ];
  assert.deepEqual(frequentItems(tie).map((r) => r.it.n), ['가', '나']);
  const lots = [0, 1].map((d) => meal(`2026-12-1${d}`, '점심', Array.from({ length: 12 }, (_, i) => item(`음식${i}`, 1, '개', 100))));
  assert.equal(frequentItems(lots).length, 8);
});

test('날짜 경계 — 하루 전은 달 · 해 · 윤년을 넘어도 맞는다', () => {
  assert.equal(dayBefore('2026-12-21'), '2026-12-20');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
  assert.equal(dayBefore('2028-03-01'), '2028-02-29');
  assert.equal(dayBefore(''), '');
  assert.equal(dayBefore('2026/12/21'), '');
});

test('어제 같은 끼니 — 없으면 null, 끼니가 다르면 null', () => {
  const meals = [
    meal('2026-12-21', '점심', [item('오늘 점심', 1, '개', 500)]),
    meal('2026-12-19', '점심', [item('그제 점심', 1, '개', 500)]),
    meal('2026-12-20', '저녁', [item('어제 저녁', 1, '개', 700, 30)]),
  ];
  assert.equal(sameSlotYesterday(meals, '점심', '2026-12-21'), null);
  assert.equal(sameSlotYesterday(meals, '아침', '2026-12-21'), null);
  const y = sameSlotYesterday(meals, '저녁', '2026-12-21');
  assert.ok(y);
  assert.deepEqual(y.items.map((it) => it.n), ['어제 저녁']);
  assert.equal(y.kcal, 700);
  assert.equal(y.p, 30);
  assert.equal(y.more, 0);
  // 새해 첫날의 어제는 12월 31일
  const ny = [meal('2026-12-31', '아침', [item('떡국', 1, '개', 480, 20)])];
  assert.deepEqual(sameSlotYesterday(ny, '아침', '2027-01-01')?.items.map((it) => it.n), ['떡국']);
});

test('날짜 경계 — 기록 시각(UTC)이 아니라 기록에 적힌 현지 날짜로 어제를 찾는다', () => {
  // 한국 12/20 08:30 에 적은 아침 = UTC 12/19 23:30 — 날짜 칸은 12/20
  const morning = meal('2026-12-20', '아침', [item('토스트', 2, '장', 300, 10)], '2026-12-19T23:30:00.000Z');
  // 한국 12/21 00:10 에 적은 간식 = UTC 12/20 15:10 — 날짜 칸은 12/21(오늘)이라 '어제'가 아니다
  const midnight = meal('2026-12-21', '간식', [item('라면', 1, '개', 500, 10)], '2026-12-20T15:10:00.000Z');
  assert.deepEqual(sameSlotYesterday([morning, midnight], '아침', '2026-12-21')?.items.map((it) => it.n), ['토스트']);
  assert.equal(sameSlotYesterday([morning, midnight], '간식', '2026-12-21'), null);
  assert.deepEqual(sameSlotYesterday([morning, midnight], '간식', '2026-12-22')?.items.map((it) => it.n), ['라면']);
});

test('어제 같은 끼니 — 나눠 적은 기록은 먹은 순서로 합치고, 같은 음식은 한 줄로, 12가지까지', () => {
  const first = meal('2026-12-20', '점심', [item('현미밥', 150, 'g', 300, 15), item('계란', 2, '개', 136, 12), item('미역국', 200, 'g', 100, 4)], '2026-12-20T03:00:00.000Z');
  const second = meal('2026-12-20', '점심', [item('현미밥', 60, 'g', 120, 6), item('계란', 100, 'g', 140, 12), item('미역국', 100, 'g', 80, 5, { sure: 'low' })], '2026-12-20T03:30:00.000Z');
  const y = sameSlotYesterday([second, first], '점심', '2026-12-21');
  assert.ok(y);
  // 이름 · 단위가 같으면 더한다. 단위가 다르면(개 ↔ g) 따로 둔다
  assert.deepEqual(y.items.map((it) => [it.n, it.rec.q, it.rec.u]), [['현미밥', 210, 'g'], ['계란', 2, '개'], ['미역국', 300, 'g'], ['계란', 100, 'g']]);
  // 단위당 값이 같으면 그대로, 다르면 합친 칼로리 ÷ 합친 양. 덜 확실한 쪽의 표시를 따른다
  assert.deepEqual([y.items[0].rec.kcal, y.items[0].rec.p, y.items[0].rec.k1, y.items[0].rec.p1], [420, 21, 2, 0.1]);
  assert.deepEqual([y.items[2].rec.kcal, y.items[2].rec.k1, y.items[2].rec.sure], [180, 0.6, 'low']);
  // 그대로 담아 기록하면 합친 양 · 칼로리가 그대로 적힌다
  assert.deepEqual(relog(y.items.map((it) => ({ it }))).map((i) => [i.n, i.q, i.u, i.kcal]),
    [['현미밥', 210, 'g', 420], ['계란', 2, '개', 136], ['미역국', 300, 'g', 180], ['계란', 100, 'g', 140]]);

  const a = meal('2026-12-20', '저녁', Array.from({ length: 8 }, (_, i) => item(`반찬${i}`, 1, '개', 50, 2)), '2026-12-20T10:00:00.000Z');
  const b = meal('2026-12-20', '저녁', Array.from({ length: 7 }, (_, i) => item(`안주${i}`, 1, '개', 100, 5)), '2026-12-20T11:00:00.000Z');
  const big = sameSlotYesterday([a, b], '저녁', '2026-12-21');
  assert.ok(big);
  assert.equal(big.items.length, REUSE_MAX);
  assert.equal(big.more, 3);
  // 합은 담기는 12가지의 합(반찬 8 + 안주 4)
  assert.equal(big.kcal, 8 * 50 + 4 * 100);
  assert.equal(big.p, 8 * 2 + 4 * 5);
  assert.deepEqual(big.items.slice(0, 2).map((it) => it.n), ['반찬0', '반찬1']);
});

test('다시 담아 기록 — 가이드에서 담아 적은 기록이 이름 · 양 · 칼로리 그대로 돌아온다(브랜드가 두 번 붙지 않는다)', () => {
  const subway = data.brands.find((x) => x.n === '서브웨이');
  assert.ok(subway);
  const main = toItem(subway.i.find((r) => r[4] === 'm')!);
  const sauce = toItem(subway.i.find((r) => r[4] === 'a')!);
  const dish = toItem(data.dishes[0]);
  const first: MealEntryItem[] = [
    ...toMealItems([{ it: main, q: 1 }, { it: sauce, q: 2 }], '서브웨이'),
    ...toMealItems([{ it: toStaple('brown', data.staples.brown), q: 0.75 }, { it: dish, q: 0.75 }]),
  ];
  assert.ok(first[0].n.startsWith('서브웨이 '));
  const rows = recentItems([meal('2026-12-20', '점심', first)]);
  assert.equal(rows.length, first.length);
  assert.deepEqual(relog(rows), first);
  // 화면이 브랜드 이름을 또 넘겨도 이름 앞에 다시 붙지 않는다
  const again = relog(rows, '서브웨이');
  assert.deepEqual(again, first);
  assert.ok(again.every((i) => !i.n.includes('서브웨이 서브웨이')));
  // 두 번 돌려도 같다(다시 담은 기록을 또 다시 담기)
  assert.deepEqual(relog(recentItems([meal('2026-12-21', '점심', again)])), first);
});

test('다시 담아 기록 — 사진 기록의 단위(줄 · 조각) · 단위당 값 · 추정 표시를 그대로 따른다', () => {
  const photo: MealEntryItem[] = [
    { n: '김밥', q: 1, u: '줄', kcal: 485, p: 14, k1: 485, p1: 14, sure: 'mid' },
    { n: '후라이드 치킨', q: 3, u: '조각', kcal: 747, p: 60, k1: 249, p1: 20.1, sure: 'mid' },
    { n: '수제 그래놀라', q: 60, u: 'g', kcal: 271, p: 6, k1: 4.5123, p1: 0.0987, approx: true, sure: 'low' },
    { n: '아메리카노', q: 355, u: 'ml', kcal: 7, p: 0, k1: 0.02, p1: 0, sure: 'high' },
  ];
  const rows = recentItems([meal('2026-12-20', '점심', photo, undefined, 'photo')]);
  // 양을 안 바꾸면 기록과 똑같다 — 단위당 값을 반올림하지 않고, 칼로리를 다시 곱하지 않는다
  assert.deepEqual(relog(rows), photo);
  assert.equal(rows[2].it.rec.approx, true);
  assert.equal(rows[2].it.rec.sure, 'low');

  // 양을 바꾸면 기록의 단위당 값으로 다시 곱한다(표에서 다시 찾지 않는다)
  const more = toMealItems(rows.map((r) => ({ it: r.it, q: 2 })));
  assert.deepEqual(more.map((i) => [i.q, i.u, i.kcal, i.p]), [[2, '줄', 970, 28], [6, '조각', 1494, 121], [120, 'g', 541, 12], [710, 'ml', 14, 0]]);
  assert.deepEqual(more.map((i) => [i.k1, i.p1, i.approx, i.sure]), photo.map((i) => [i.k1, i.p1, i.approx, i.sure]));
  // 세는 단위는 반 단위로 — 김밥 1줄의 1.5배는 1.5줄
  assert.deepEqual(toMealItems([{ it: rows[0].it, q: 1.5 }]).map((i) => [i.q, i.kcal]), [[1.5, 728]]);
});

test('옛 기록 — 단위당 값이 빠졌으면 칼로리 ÷ 양으로 채운다', () => {
  const old = { n: '고구마', q: 200, u: 'g', kcal: 256, p: 4 } as MealEntryItem;
  const rec = cleanEntry(old);
  assert.ok(rec);
  assert.equal(rec.k1, 1.28);
  assert.equal(rec.p1, 0.02);
  assert.deepEqual(toMealItems([{ it: toReused(rec), q: 0.5 }]).map((i) => [i.q, i.kcal, i.p]), [[100, 128, 2]]);
  // 직접 넣은 음식(단백질 모름 = 0)은 0 그대로
  assert.deepEqual(cleanEntry({ n: '직접 입력', q: 1, u: '개', kcal: 300, p: 0, k1: 300, p1: 0, sure: 'high' }),
    { n: '직접 입력', q: 1, u: '개', kcal: 300, p: 0, k1: 300, p1: 0, sure: 'high' });
});

test('트레이의 ± — 무게는 10%씩 5g 단위, 세는 단위는 반 개씩, 0 이하면 뺀다', () => {
  const rice = { q: 210, u: 'g' };
  const up = reuseStep(rice, 1, 1);
  assert.equal(reusedQty(rice, up), 230);
  assert.equal(reusedQty(rice, reuseStep(rice, 1, -1)), 190);
  // 여러 번 눌러도 g 이 어긋나지 않는다
  let m = 1;
  for (let i = 0; i < 10; i++) m = reuseStep(rice, m, 1);
  assert.equal(reusedQty(rice, m) % 5, 0);
  assert.equal(reuseStep({ q: 5, u: 'g' }, 1, -1), 0);

  const gimbap = { q: 1, u: '줄' };
  assert.equal(reusedQty(gimbap, reuseStep(gimbap, 1, 1)), 1.5);
  assert.equal(reusedQty(gimbap, reuseStep(gimbap, 1, -1)), 0.5);
  assert.equal(reuseStep(gimbap, 0.5, -1), 0);
  // 올렸다 내리면 처음 양(배수 1) — 기록 그대로 저장된다
  assert.equal(reuseStep(gimbap, reuseStep(gimbap, 1, 1), -1), 1);
});

// ─── 12/21 검수 3차 — S3-4 · S3-5 · S3-6 ─────────────────────────────────

test('S3-4 트레이의 ± — 걸음이 기록의 양 기준으로 고정이라, 누른 만큼 되돌리면 처음 양(배수 1)으로 돌아온다', () => {
  const rice = { q: 210, u: 'g' };
  // 예전: 210g → + → 230g → − → 205g(지금 양의 10% = 25g). 지금: 210g
  const up = reuseStep(rice, 1, 1);
  assert.equal(reusedQty(rice, up), 230);
  const back = reuseStep(rice, up, -1);
  assert.equal(reusedQty(rice, back), 210);
  assert.equal(back, 1);
  // 여러 번 올렸다 같은 횟수만큼 내리면 처음으로, 반대 순서도
  for (const n of [1, 2, 3, 5, 8]) {
    let m = 1;
    for (let i = 0; i < n; i++) m = reuseStep(rice, m, 1);
    assert.equal(reusedQty(rice, m), 210 + 20 * n);
    for (let i = 0; i < n; i++) m = reuseStep(rice, m, -1);
    assert.equal(m, 1);
  }
  for (const n of [1, 3, 5]) {
    let m = 1;
    for (let i = 0; i < n; i++) m = reuseStep(rice, m, -1);
    assert.equal(reusedQty(rice, m), 210 - 20 * n);
    for (let i = 0; i < n; i++) m = reuseStep(rice, m, 1);
    assert.equal(m, 1);
  }
  // 걸음은 기록에 적힌 양의 10%(5g 단위, 최소 5g) — 지금 양이 얼마든 같다
  assert.equal(reuseStepSize({ q: 210, u: 'g' }), 20);
  assert.equal(reuseStepSize({ q: 600, u: 'g' }), 60);
  assert.equal(reuseStepSize({ q: 355, u: 'ml' }), 35);
  assert.equal(reuseStepSize({ q: 30, u: 'g' }), 5);
  assert.equal(reuseStepSize({ q: 12, u: 'g' }), 5);
  assert.equal(reuseStepSize({ q: 3, u: '조각' }), 0.5);
  // 0 이하로 내려가면 뺀다(0)
  let m = 1;
  const seen: number[] = [];
  for (let i = 0; i < 20 && m > 0; i++) { m = reuseStep(rice, m, -1); if (m > 0) seen.push(reusedQty(rice, m)); }
  assert.deepEqual(seen, [190, 170, 150, 130, 110, 90, 70, 50, 30, 10]);
  assert.equal(m, 0);
});

test('S3-4 트레이의 ± — 처음 양으로 돌아오면 기록 그대로 저장된다(양이 정수가 아닌 기록 · 세는 단위도)', () => {
  // 단위당 값이 딱 떨어지지 않는 기록 — 올렸다 내린 뒤에도 칼로리를 다시 곱하지 않는다
  const odd: MealEntryItem = { n: '수제 그래놀라', q: 62.5, u: 'g', kcal: 271, p: 6, k1: 4.5123, p1: 0.0987, approx: true, sure: 'low' };
  const it = toReused(odd);
  const up = reuseStep(odd, 1, 1);
  assert.notEqual(up, 1);
  assert.equal(reuseStep(odd, up, -1), 1);
  assert.deepEqual(toMealItems([{ it, q: reuseStep(odd, up, -1) }]), [odd]);
  // 올린 채로 저장하면 기록의 단위당 값으로 곱한다(추정 표시는 그대로)
  const more = toMealItems([{ it, q: up }])[0];
  assert.deepEqual([more.q, more.u, more.k1, more.p1, more.approx, more.sure], [reusedQty(odd, up), 'g', 4.5123, 0.0987, true, 'low']);
  assert.equal(more.kcal, Math.round(more.q * 4.5123));

  const chicken: MealEntryItem = { n: '후라이드 치킨', q: 3, u: '조각', kcal: 747, p: 60, k1: 249, p1: 20.1, sure: 'mid' };
  let m = 1;
  for (let i = 0; i < 4; i++) m = reuseStep(chicken, m, 1);
  assert.equal(reusedQty(chicken, m), 5);
  for (let i = 0; i < 4; i++) m = reuseStep(chicken, m, -1);
  assert.equal(m, 1);
  assert.deepEqual(toMealItems([{ it: toReused(chicken), q: m }]), [chicken]);
});

/** 화면(app/eat.tsx)의 트레이 담기를 그대로 옮긴 것 — 같은 줄이면 양을 더하고, 아니면 새 줄 */
interface Row { id: string; rec: MealEntryItem; q: number }
function putReused(cur: Row[], rec: MealEntryItem, qty = 1): Row[] {
  const id = reuseRowId(rec);
  const i = cur.findIndex((r) => r.id === id);
  if (i >= 0) return cur.map((r, j) => (j === i ? { ...r, q: r.q + reuseAddMult(r.rec, rec, qty) } : r));
  return [...cur, { id, rec, q: qty }];
}
const saveRows = (rows: Row[]) => rows.flatMap((r) => toMealItems([{ it: toReused(r.rec), q: r.q }]));

test('S3-5 트레이 — 이름 · 단위가 같아도 단위당 값이 다른 기록은 한 줄로 합치지 않는다(각자 자기 값으로 저장)', () => {
  // 표 값 '밥 210g'(100g당 143kcal)과 사진 어림 '밥 150g'(100g당 160kcal)
  const table: MealEntryItem = { n: '밥', q: 210, u: 'g', kcal: 300, p: 6, k1: 1.43, p1: 0.027, sure: 'high' };
  const photo: MealEntryItem = { n: '밥', q: 150, u: 'g', kcal: 240, p: 5, k1: 1.6, p1: 0.033, approx: true, sure: 'low' };
  assert.notEqual(reuseRowId(table), reuseRowId(photo));
  const rows = putReused(putReused([], table), photo);
  assert.equal(rows.length, 2);
  // 저장: 두 줄이 각자 기록 그대로 — 예전에는 360g 전체가 앞 기록의 단위당 값(1.43)으로 계산돼 515kcal 한 줄이 됐다
  assert.deepEqual(saveRows(rows), [table, photo]);
  assert.equal(saveRows(rows).reduce((a, i) => a + i.kcal, 0), 540);
  // 담는 순서를 바꿔도 각자의 값
  assert.deepEqual(saveRows(putReused(putReused([], photo), table)), [photo, table]);
  // 단백질 값만 달라도, 추정 표시만 달라도 다른 줄이다
  assert.notEqual(reuseRowId(table), reuseRowId({ ...table, p1: 0.03 }));
  assert.notEqual(reuseRowId(table), reuseRowId({ ...table, approx: true }));
  assert.notEqual(reuseRowId(table), reuseRowId({ ...table, sure: 'mid' }));
  // 단위가 다르면 물론 다른 줄
  assert.notEqual(reuseRowId(table), reuseRowId({ ...table, u: '공기' }));
});

test('S3-5 트레이 — 단위당 값까지 같은 기록은 지금처럼 한 줄로, 양으로 더한다(150g + 210g = 360g)', () => {
  const a: MealEntryItem = { n: '현미밥', q: 150, u: 'g', kcal: 258, p: 5, k1: 1.719, p1: 0.031, sure: 'high' };
  const b: MealEntryItem = { n: '현미밥', q: 210, u: 'g', kcal: 361, p: 7, k1: 1.719, p1: 0.031, sure: 'high' };
  assert.equal(reuseRowId(a), reuseRowId(b));
  const rows = putReused(putReused([], a), b);
  assert.equal(rows.length, 1);
  assert.equal(reusedQty(rows[0].rec, rows[0].q), 360);
  assert.deepEqual(saveRows(rows), [{ n: '현미밥', q: 360, u: 'g', kcal: Math.round(360 * 1.719), p: Math.round(360 * 0.031), k1: 1.719, p1: 0.031, sure: 'high' }]);
  // 같은 기록을 한 번 더 담으면 두 배
  const twice = putReused(putReused([], a), a);
  assert.equal(reusedQty(twice[0].rec, twice[0].q), 300);
  // 세는 단위도 같다 — 김밥 1줄 + 1줄 = 2줄
  const gimbap: MealEntryItem = { n: '김밥', q: 1, u: '줄', kcal: 485, p: 14, k1: 485, p1: 14, sure: 'mid' };
  assert.deepEqual(saveRows(putReused(putReused([], gimbap), gimbap)).map((i) => [i.q, i.u, i.kcal, i.p]), [[2, '줄', 970, 28]]);
  // 양이 0 인 깨진 줄에 더할 때는 배수 그대로(0 으로 나누지 않는다)
  assert.equal(reuseAddMult({ q: 0 }, { q: 210 }, 1), 1);
});

test('S3-5 저장되는 기록 모양 — 줄을 나눠도 항목의 칸(양 · kcal · 단백질 · 단위당 값 · 추정 표시)은 그대로다', () => {
  const table: MealEntryItem = { n: '밥', q: 210, u: 'g', kcal: 300, p: 6, k1: 1.43, p1: 0.027, sure: 'high' };
  const photo: MealEntryItem = { n: '밥', q: 150, u: 'g', kcal: 240, p: 5, k1: 1.6, p1: 0.033, approx: true, sure: 'low' };
  const saved = saveRows(putReused(putReused([], table), photo));
  assert.deepEqual(saved.map((i) => Object.keys(i).sort()), [
    ['k1', 'kcal', 'n', 'p', 'p1', 'q', 'sure', 'u'],
    ['approx', 'k1', 'kcal', 'n', 'p', 'p1', 'q', 'sure', 'u'],
  ]);
  // 다시 읽어도(cleanEntry) 같은 값 — 다음에 '최근'에서 또 담을 수 있다
  assert.deepEqual(saved.map(cleanEntry), [table, photo]);
});

const withLang = (lang: 'ko' | 'en' | 'ja', fn: () => void) => {
  const prev = useLangStore.getState().lang;
  useLangStore.setState({ lang });
  try { fn(); } finally { useLangStore.setState({ lang: prev }); }
};

test('S3-6 다시 담는 음식의 이름 — 목록 · 카드 · 트레이가 같은 규칙(사전에 통째로 있는 이름만 고른 언어로)', () => {
  const staple: MealEntryItem = { n: '즉석밥', q: 210, u: 'g', kcal: 277, p: 4, k1: 1.319, p1: 0.018, sure: 'high' };
  const brand: MealEntryItem = { n: '서브웨이 에그마요', q: 1, u: '개', kcal: 416, p: 17, k1: 416, p1: 17, sure: 'high' };
  const custom: MealEntryItem = { n: '엄마표 김치볶음밥', q: 1, u: '개', kcal: 520, p: 12, k1: 520, p1: 12, sure: 'high' };
  assert.ok(EN['즉석밥'] && JA['즉석밥']);
  withLang('ko', () => {
    assert.equal(reuseName(staple), '즉석밥');
    assert.equal(reuseName(brand), '서브웨이 에그마요');
  });
  withLang('en', () => {
    assert.equal(reuseName(staple), EN['즉석밥']);
    // 사전에 없는 이름(브랜드 메뉴 · 직접 넣은 이름)은 기록에 적힌 그대로
    assert.equal(reuseName(brand), '서브웨이 에그마요');
    assert.equal(reuseName(custom), '엄마표 김치볶음밥');
    // 목록에 나오는 줄(recentItems)과 트레이에 담긴 줄은 같은 기록을 들고 있다 — 이름도 같게 나온다
    const row = recentItems([meal('2026-12-20', '점심', [staple, brand])]);
    assert.deepEqual(row.map((r) => reuseName(r.it.rec)), [EN['즉석밥'], '서브웨이 에그마요']);
    // 저장하는 이름은 언어와 상관없이 기록 그대로(한국어 원문) — 번역된 이름을 기록에 적지 않는다
    assert.deepEqual(relog(row), [staple, brand]);
  });
  withLang('ja', () => {
    assert.equal(reuseName(staple), JA['즉석밥']);
    assert.equal(reuseName(custom), '엄마표 김치볶음밥');
    assert.deepEqual(relog(recentItems([meal('2026-12-20', '점심', [staple])])), [staple]);
  });
});

test('다시 담을 기록이 있는가 — 식단 탭의 바로 가기가 보이는 조건 = 식사 가이드에 "최근" 탭이 생기는 조건', () => {
  const mine = meal('2026-12-20', '점심', [item('현미밥', 210, 'g', 361, 7)]);
  const other = { ...meal('2026-12-20', '점심', [item('라면', 1, '개', 500, 10)]), userId: 'u2' };
  const emptyMeal = meal('2026-12-20', '저녁', []);
  const brokenMeal = meal('2026-12-20', '저녁', [item('', 1, '개', 100), item('양 없음', 0, 'g', 100)]);
  const noItems = { ...meal('2026-12-20', '저녁', []), items: undefined as unknown as MealEntryItem[] };
  assert.equal(hasReusable([], 'u1'), false);
  assert.equal(hasReusable([mine], 'u1'), true);
  // 남의 기록(다른 계정)만 있으면 없다
  assert.equal(hasReusable([other], 'u1'), false);
  assert.equal(hasReusable([other, mine], 'u1'), true);
  // 담을 수 있는 항목이 하나도 없는 기록만 있으면 없다
  assert.equal(hasReusable([emptyMeal, brokenMeal, noItems], 'u1'), false);
  // 로그인 전
  assert.equal(hasReusable([mine], null), false);
  assert.equal(hasReusable([mine], undefined), false);
  // 화면(app/eat.tsx)의 조건과 같다 — 내 기록으로 recentItems 가 한 줄이라도 나오는가
  for (const set of [[], [mine], [other], [other, mine], [emptyMeal, brokenMeal, noItems], [brokenMeal, mine]]) {
    assert.equal(hasReusable(set, 'u1'), recentItems(set.filter((m) => m.userId === 'u1')).length > 0);
  }
});
