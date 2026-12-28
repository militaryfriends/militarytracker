/**
 * 식단 '글로 적기' — 서버가 양 말을 읽고, 한 줄에 적은 여러 음식을 나눠 돌려준다(12/24 대량 시험 발견 1 · 3 · 4 · 5 · 13 · 14 · 15).
 * 표 없이 도는 읽기 모듈(functions/src/mealQty.ts)은 직접 돌리고,
 * 2차 수정(12/24)부터는 음식표까지 넣어 서버 함수(textItems · relookupItem)를 그대로 돌린다 —
 * foodDb 는 서버 묶음에서 __dirname/../data 를 읽으므로 여기서는 그 자리를 알려 준다(아래 __dirname).
 * 열량 기대값은 적어 넣지 않고 표의 값으로 계산한다(표가 다시 만들어져도 양 · 단위 규칙만 본다).
 * 3만 4천 줄 전체 시험과 상식 검사(한 항목 1,500kcal · 1,000g 초과 전수)는 mtr/jobs/app_diet_cases_1224 로 한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALIAS, BASIC_FOOD, SMALL_DEFAULT, UNIT_TABLE, aliasKey, aliasOf, cleanLine, fixBrand, fixTypo, isStopWord, own, parseQty, smallDefault, stripSoft, unitRow,
} from '../../../functions/src/mealQty';
import { lookupFood } from '../../../functions/src/coachMeal';
import { findFood } from '../../../functions/src/foodDb';
import { relookupItem, textItems, textMeal } from '../../../functions/src/photoMeal';
import { splitFoods } from '../mealText';

// 서버 묶음에서 foodDb · foodNut 이 표를 읽는 자리(functions/lib → ../data). 이 실행기에는 __dirname 이 없다
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');

const first = (s: string) => parseQty(cleanLine(s))[0];

test('양 읽기: 세는 말 · 한글 수 · 반 · 범위', () => {
  assert.deepEqual(first('밥 1공기'), { name: '밥', qty: { num: 1, unit: '공기', digits: true } });
  assert.deepEqual(first('김치찌개 2인분'), { name: '김치찌개', qty: { num: 2, unit: '인분', digits: true } });
  assert.deepEqual(first('소주 한잔'), { name: '소주', qty: { num: 1, unit: '잔', digits: false } });
  assert.deepEqual(first('치킨 한마리'), { name: '치킨', qty: { num: 1, unit: '마리', digits: false } });
  assert.deepEqual(first('밥 반 공기'), { name: '밥', qty: { num: 0.5, unit: '공기', digits: false } });
  assert.deepEqual(first('밥 한개'), { name: '밥', qty: { num: 1, unit: '개', digits: false } });
  // "2~3개"는 가운데 값 + 어림 표시
  assert.deepEqual(first('만두 2~3개'), { name: '만두', qty: { num: 2.5, unit: '개', digits: true, rough: true } });
  // 수량이 앞에 와도, 붙여 써도 읽는다
  assert.deepEqual(first('2공기 밥'), { name: '밥', qty: { num: 2, unit: '공기', digits: true } });
  assert.deepEqual(first('김밥한줄'), { name: '김밥', qty: { num: 1, unit: '줄', digits: false }, glued: true });
});

test('양 읽기: 무게 · 부피는 g · ml 로 맞춘다(대문자 · 괄호 · 약 · 정도 · kg · L · 근)', () => {
  const g200 = { name: '닭가슴살', qty: { num: 200, unit: 'g', digits: true } };
  assert.deepEqual(first('닭가슴살 200G'), g200);
  assert.deepEqual(first('닭가슴살 (200g)'), g200);
  assert.deepEqual(first('약 200g 닭가슴살'), g200);
  assert.deepEqual(first('닭가슴살 200g 정도'), { name: '닭가슴살', qty: { num: 200, unit: 'g', digits: true, rough: true } });
  assert.deepEqual(first('삼겹살 1kg').qty, { num: 1000, unit: 'g', digits: true });
  assert.deepEqual(first('삼겹살 한 근').qty, { num: 600, unit: 'g', digits: false });
  assert.deepEqual(first('우유 0.5L').qty, { num: 500, unit: 'ml', digits: true });
});

test('양 읽기: 곱하기 · 곱빼기 · 맨 숫자', () => {
  assert.deepEqual(first('계란 x2'), { name: '계란', qty: { mult: 2 } });
  assert.deepEqual(first('짜장면 곱빼기'), { name: '짜장면', qty: { mult: 1.5, rough: true } });
  assert.deepEqual(first('계란 2'), { name: '계란', qty: { num: 2, digits: true } });
  assert.deepEqual(first('맥주 500'), { name: '맥주', qty: { num: 500, digits: true } });
  // 양을 적지 않은 줄 · 이름에 붙은 작은 숫자(할라피뇨4)는 양이 아니다
  assert.equal(parseQty('사과').length, 0);
  assert.equal(parseQty('할라피뇨4').length, 0);
});

test('꼬리 글자: 문장부호 · ㅋㅋ · 먹음/먹었어요 · 목록 번호를 떼고 음식 이름만 남긴다', () => {
  assert.equal(cleanLine('김치찌개 먹음ㅋㅋ'), '김치찌개');
  assert.equal(cleanLine('1. 밥!!'), '밥');
  assert.equal(cleanLine('밥 먹었어요'), '밥');
  assert.equal(stripSoft('김치찌개요'), '김치찌개');
  assert.equal(stripSoft('밥 큰 거'), '밥');
  assert.equal(stripSoft('점심에 김치찌개'), '김치찌개');
  // 끼니 · 감상 말은 음식이 아니다(여러 음식으로 나눌 때 건너뛴다)
  assert.equal(isStopWord('점심에'), true);
  assert.equal(isStopWord('맛있었다'), true);
  assert.equal(isStopWord('밥'), false);
});

test('단위 무게: 표에 근거가 적혀 있고, 일반값은 어림(firm 아님)으로 표시된다', () => {
  assert.deepEqual([unitRow('소주', '잔')?.q, unitRow('소주', '잔')?.u], [50, 'ml']);
  assert.deepEqual([unitRow('소주', '병')?.q, unitRow('소주', '병')?.u], [360, 'ml']);
  assert.deepEqual([unitRow('밥', '공기')?.q, unitRow('밥', '공기')?.firm], [210, true]);
  assert.deepEqual([unitRow('치킨', '마리')?.q, unitRow('치킨', '마리')?.firm], [880, undefined]);
  assert.equal(unitRow('두부', '모')?.q, 300);
  for (const r of UNIT_TABLE) assert.ok(r.src.length > 5, `근거 없는 단위 무게: ${r.unit}`);
  for (const r of SMALL_DEFAULT) assert.ok(r.src.length > 5, '근거 없는 작은 기본 양');
});

test('작은 기본 양: 김 · 견과 · 치즈 · 양주 · 사탕은 한 번 먹는 양 — 탕 · 브랜드 메뉴 이름은 안 걸린다', () => {
  assert.deepEqual(smallDefault('김'), { q: 5, u: 'g' });
  assert.deepEqual(smallDefault('아몬드'), { q: 25, u: 'g' });
  assert.deepEqual(smallDefault('치즈'), { q: 20, u: 'g' });
  assert.deepEqual(smallDefault('위스키'), { q: 30, u: 'ml' });
  assert.deepEqual(smallDefault('사탕'), { q: 5, u: 'g' });
  assert.equal(smallDefault('그라탕'), undefined);
  // 아이스크림 맛 이름(배스킨라빈스 피스타치오 아몬드)은 견과 한 줌이 아니다
  assert.equal(smallDefault('배스킨라빈스피스타치오아몬드'), undefined);
  // 이름 끝으로 맞은 음식은 맞은 표 이름으로 본다
  assert.deepEqual(smallDefault('허니버터아몬드', '아몬드'), { q: 25, u: 'g' });
});

test('이름 잇기: 줄임말 · 오타 · 브랜드 줄임말은 표에 있는 이름으로만 잇는다', () => {
  assert.deepEqual(ALIAS[aliasKey('아아')], ['아메리카노', '아이스 아메리카노']);
  assert.ok(ALIAS[aliasKey('감튀')]);
  assert.equal(fixTypo('김치찌게'), '김치찌개');
  assert.equal(fixBrand('스벅 아메리카노'), '스타벅스 아메리카노');
  // 띄어 쓴 줄을 나눌 때 음식 하나로 치는 낱말 — 상품 이름 토막(메종 · 샌드)은 아니다
  assert.equal(BASIC_FOOD.test('밥'), true);
  assert.equal(BASIC_FOOD.test('메종'), false);
});

test('서버: 한 줄이 여러 항목으로 돌아오고, 표에 없으면 miss 표시가 붙는다', () => {
  const idx = readFileSync('functions/src/index.ts', 'utf8');
  // 한 줄에 여러 음식을 적으면 줄 수보다 항목이 많아진다 — 24개까지(앱은 12개를 넘으면 '한 번에 12개까지'로 막는다. 2차: 12개로 자르면 뒤 음식이 말없이 사라졌다)
  assert.match(idx, /textMeal\(req\.data\.mealText\.slice\(0, 12\)\)\.slice\(0, 24\)/);
  const pm = readFileSync('functions/src/photoMeal.ts', 'utf8');
  assert.match(pm, /miss\?: boolean/);
  // 표에 없어 0kcal 로 돌려주는 줄에만 miss — 표에 있는 진짜 0kcal 음식(제로콜라)은 buildItem 을 거쳐 붙지 않는다
  assert.match(pm, /approx: true, sure: 'low', miss: true/);
  assert.match(pm, /export function textItems\(raw: unknown\): PhotoItem\[\]/);
  // 확인 카드에서 이름을 고치거나 음식을 더할 때도 같은 읽기를 쓴다
  assert.match(pm, /export function relookupItem\(raw: unknown\)/);
  // 보충제가 아닌 이름(서브웨이 · 쉐이크)에 스쿱 단위 보충제가 붙지 않게 막는다
  assert.match(pm, /f\.unit === '스쿱' && u !== '스쿱' && !SUPPLEMENT\.test\(name\)/);
});

// ───────────────────────── 2차 수정(12/24) — 음식표까지 넣어 돌린다 ─────────────────────────

/** 한 줄 → "이름 양단위 확실함( miss)" 들 */
const line = (t: string) => textItems(t).map((i) => `${i.n} ${i.q}${i.u} ${i.sure}${i.miss ? ' miss' : ''}`);
/** 무게로 계산한 열량 — 음식표의 100g 당 값으로 */
const kcalG = (name: string, q: number) => Math.round((q * findFood(name)!.kcal) / 100);
const relook = (r: Record<string, unknown>) => {
  const i = relookupItem(r);
  return i && `${i.n} ${i.q}${i.u} ${i.sure}${i.miss ? ' miss' : ''}`;
};

test('음식표가 읽힌다(아래 시험의 전제)', () => {
  assert.equal(findFood('밥')?.key, '밥');
  assert.deepEqual(line('밥 1공기'), ['밥 210g mid']);
});

test('A. 낱개 무게를 모르는 음식 × 개수 — 3개가 안 되면 곱하고, 3개부터는 1인분 한 번(어림)', () => {
  // 물만두 · 새우는 12/25 2차부터 낱개 무게를 안다(12g · 15g) — 적은 개수대로
  assert.deepEqual(line('물만두 10개'), ['물만두 120g low']);
  assert.equal(textItems('물만두 10개')[0].kcal, kcalG('물만두', 120));
  assert.deepEqual(line('군만두 5개'), ['군만두 150g low']);
  assert.deepEqual(line('새우 10마리'), ['새우 150g low']);
  assert.deepEqual(line('어묵 3개'), ['어묵 150g low']);
  assert.deepEqual(line('닭다리 2개'), ['닭다리 180g low']);
  assert.deepEqual(line('닭다리 3개'), ['닭다리 270g low']);
  // 낱알이 작은 음식은 마리 · 알로 세도 곱하지 않는다
  assert.deepEqual(line('멸치 10마리'), line('멸치 2마리'));
  // 1차 수정이 2,000~3,600kcal 로 만든 줄 — 어느 것도 한 끼를 넘지 않는다
  for (const t of ['고향만두 10개', '연어초밥 5개', '꼬마김밥 5개', '너겟 6개', '비엔나소시지 5개', '멸치 10마리', '물만두 10', '김밥 10개']) {
    const items = textItems(t);
    assert.equal(items.length, 1, t);
    assert.equal(items[0].sure, 'low', t);
    assert.ok(items[0].kcal > 0 && items[0].kcal <= 700, `${t} → ${items[0].kcal}kcal`);
  }
  // 조각으로 세는 전 · 떡도 같다(파전 10조각 ≠ 1,500g)
  assert.deepEqual(line('파전 10조각'), ['파전 150g low']);
  // 2개를 곱한 값이 한 끼(1,500kcal · 1,000g)를 넘으면 1인분으로 되돌린다(돈까스 2개 ≠ 700g 2,184kcal)
  for (const t of ['돈까스 2개', '파스타 2개', '돈까스 2']) {
    const two = textItems(t)[0];
    assert.ok(two.kcal <= 1500 && two.q <= 1000 && two.sure === 'low', `${t} → ${two.q}${two.u} ${two.kcal}kcal`);
  }
  // 인분 · 곱하기는 적은 대로 곱한다
  assert.equal(textItems('돈까스 2인분')[0].q, textItems('돈까스')[0].q * 2);
  // 이름을 고칠 때도 같은 규칙(군만두 5개 → 750g 1,507kcal 이었다) — 1개 무게(30g)를 아니 5개로 남고 열량은 150g 값이다
  assert.equal(relook({ n: '군만두', q: 5, u: '개', k1: 57, p1: 3 }), '군만두 5개 mid');
  assert.ok(Math.abs(relookupItem({ n: '군만두', q: 5, u: '개', k1: 57, p1: 3, sure: 'mid' } as never)!.kcal - kcalG('군만두', 150)) <= 2);
});

test('A. 알류는 계란 1개 무게 × 개수, 열량은 그 음식 자신의 값 — 요리 · 명란은 아니다', () => {
  const egg = lookupFood('계란')!.grams!;
  assert.deepEqual(line('반숙란 2개'), [`반숙란 ${egg * 2}g low`]);
  assert.equal(textItems('반숙란 2개')[0].kcal, kcalG('반숙란', egg * 2));
  assert.deepEqual(line('구운란 3개'), [`구운란 ${egg * 3}g low`]);
  assert.deepEqual(line('훈제란 1개'), [`훈제란 ${egg}g low`]);
  assert.deepEqual(line('반숙란 2'), [`반숙란 ${egg * 2}g low`]);
  assert.deepEqual(line('계란말이 2개'), ['계란말이 300g low']);
  assert.equal(textItems('명란 2개')[0].miss, true);
});

test('A. 표가 낱개를 아는 음식 · 단위 표에 줄이 있는 단위 · 인분은 그대로 곱한다', () => {
  assert.deepEqual(line('계란 3개'), ['계란 3개 mid']);
  assert.deepEqual(line('만두 5개'), ['만두 5개 mid']);
  assert.deepEqual(line('김밥 2줄'), ['김밥 2줄 mid']);
  assert.deepEqual(line('고구마 3개'), ['고구마 450g low']);
  assert.deepEqual(line('닭가슴살 2개'), ['닭가슴살 200g low']);
  assert.deepEqual(line('귤 5개'), ['귤 500g low']);
  assert.deepEqual(line('밥 2공기'), ['밥 420g mid']);
  assert.deepEqual(line('김치찌개 3인분'), ['김치찌개 1200g low']);
});

test('B. 치킨 · 피자의 "반"은 반 조각이 아니라 반 마리 · 반 판', () => {
  const bird = unitRow('치킨', '마리')!.q;
  const pie = unitRow('피자', '판')!.q;
  assert.deepEqual(line('치킨 반'), [`치킨 ${bird / 2}g low`]);
  assert.equal(textItems('치킨 반')[0].kcal, kcalG('치킨', bird / 2));
  assert.deepEqual(line('피자 반'), [`피자 ${pie / 2}g low`]);
  assert.deepEqual(line('치킨 반마리'), [`치킨 ${bird / 2}g low`]);
  // 두 맛 반반 — 표에 있는 치킨 맛일 때만 반 마리씩
  assert.deepEqual(line('후라이드 반 양념 반'), [`후라이드치킨 ${bird / 2}g low`, `양념치킨 ${bird / 2}g low`]);
  assert.deepEqual(line('후라이드반 양념반'), line('후라이드 반 양념 반'));
  // 치킨 얘기가 아닌 줄 · 조각으로 안 세는 음식은 그대로
  assert.deepEqual(line('밥 반'), ['밥 105g low']);
  assert.deepEqual(line('계란 반'), ['계란 0.5개 mid']);
  assert.deepEqual(line('밥 반 김치 반').map((x) => x.split(' ')[0]), ['밥', '김치']);
});

test('C. 크기를 모르는 묶음(봉지 · 팩 · 통 · 박스 · 판)은 낱개 1개가 아니라 1인분 어림', () => {
  assert.deepEqual(line('만두 1봉지'), ['만두 150g low']);
  assert.deepEqual(line('계란 2팩'), ['계란 1개 low']);
  assert.deepEqual(line('초밥 1팩'), ['초밥 300g low']);
  assert.deepEqual(line('아이스크림 한통'), ['아이스크림 1개 low']);
  assert.deepEqual(line('식빵 1봉지'), ['식빵 1장 low']);
  assert.equal(textItems('케이크 한판')[0].sure, 'low');
  // 무게로 재는 음식은 2봉지까지만 곱한다
  assert.deepEqual(line('과자 2봉지'), ['과자 160g low']);
  assert.deepEqual(line('과자 3봉지'), ['과자 80g low']);
  // 표가 아는 묶음은 그대로
  assert.deepEqual(line('계란 한판'), ['계란 30개 mid']);
  assert.deepEqual(line('피자 한판'), [`피자 ${unitRow('피자', '판')!.q}g low`]);
  assert.deepEqual(line('우유 1팩'), ['우유 200ml low']);
  assert.deepEqual(line('라면 2봉지'), ['라면 2개 mid']);
});

test('D. 이름 고치기 · 음식 더하기의 빈 줄(0kcal · 100g)은 approx 없이도 그 음식의 기본 양', () => {
  // 앱이 보내는 것은 n · q · u · k1 · p1 · sure 뿐이다(src/services/mealService.ts)
  const blank = (n: string) => ({ n, q: 100, u: 'g', k1: 0, p1: 0, sure: 'low' });
  assert.equal(relook(blank('김치찌개')), '김치찌개 400g low');
  assert.equal(relookupItem(blank('김치찌개'))!.kcal, kcalG('김치찌개', 400));
  assert.equal(relook(blank('밥')), '밥 210g low');
  assert.equal(relook(blank('계란')), '계란 1개 low');
  assert.equal(relook(blank('없는음식xyz')), '없는음식xyz 100g low miss');
  // 양이 있는 줄은 이름만 바뀐다
  assert.equal(relook({ n: '현미밥', q: 300, u: 'g', k1: 1.66, p1: 0.03 }), '현미밥 300g mid');
});

test('E. "곤약"의 약은 어림 말이 아니다 — 앞이 띄어 있을 때만 뗀다', () => {
  assert.deepEqual(first('곤약 200g'), { name: '곤약', qty: { num: 200, unit: 'g', digits: true } });
  assert.deepEqual(first('닭가슴살 약 200g'), { name: '닭가슴살', qty: { num: 200, unit: 'g', digits: true, rough: true } });
  assert.deepEqual(line('곤약 200g'), ['곤약 200g mid']);
  assert.deepEqual(line('실곤약 100g'), ['실곤약 100g mid']);
});

test('F. g · ml 을 적었으면 그 양을 지킨다 — 기본 양(1개 · 1스쿱)으로 바꿔치지 않는다', () => {
  // 표의 미숫가루 줄은 타 놓은 음료라 가루 30g 을 계산할 수 없다 → 적은 양 그대로, 표에 없는 음식으로
  assert.deepEqual(line('미숫가루 30g'), ['미숫가루 30g low miss']);
  assert.deepEqual(line('미숫가루 100g'), ['미숫가루 100g low miss']);
  assert.equal(textItems('미숫가루 30g')[0].kcal, 0);
  // 가루 1스쿱의 무게는 표가 안다 → 비례 계산
  const scoop = lookupFood('프로틴')!;
  assert.deepEqual(line('프로틴 40g'), ['프로틴 40g mid']);
  assert.equal(textItems('프로틴 40g')[0].kcal, Math.round((40 * scoop.kcal) / scoop.grams!));
  assert.equal(textItems('프로틴 25g')[0].kcal, Math.round((25 * scoop.kcal) / scoop.grams!));
  assert.deepEqual(line('프로틴 2스쿱'), ['프로틴 2스쿱 mid']);
  assert.deepEqual(line('계란 100g'), ['계란 100g mid']);
});

test('G. 조사 · 버리는 말 — 뗀 이름이 일반 음식 이름이면 그 음식, 긴 이름이 먼저', () => {
  const names = (t: string) => textItems(t).map((i) => i.n);
  assert.deepEqual(line('김치만'), ['김치 50g low']);
  assert.deepEqual(line('밥이랑 김치만 먹음'), ['밥 210g low', '김치 50g low']);
  assert.deepEqual(names('파이랑 커피'), ['파이', '커피']);
  assert.deepEqual(names('쌀떡볶이랑 순대'), ['쌀떡볶이', '순대']);
  assert.deepEqual(names('순대에 콜라'), ['순대', '콜라']);
  assert.deepEqual(names('참치에 밥'), ['참치', '밥']);
  // 표에 있는 요리 이름은 버리는 말이 아니다('섞어…')
  assert.deepEqual(line('섞어찌개 밥 1공기'), ['섞어찌개 400g low', '밥 210g mid']);
  assert.deepEqual(line('계란 2개씩'), ['계란 2개 mid']);
  // 조사가 아닌 끝 글자는 그대로(사과 · 수정과 · 와플)
  assert.deepEqual(names('사과랑 바나나'), ['사과', '바나나']);
  assert.deepEqual(names('수정과'), ['수정과']);
  assert.deepEqual(names('와플'), ['와플']);
});

test('H · I. 한 줄에 두 음식이면 두 항목, 긴 이름은 다듬기 전에 자른다(2만 자에도 멈추지 않는다)', () => {
  assert.equal(textItems('라면에 밥').length, 2);
  const long = `밥${'.'.repeat(20000)}가`;
  const t0 = Date.now();
  relookupItem({ n: long, q: 100, u: 'g', k1: 0, p1: 0 });
  textItems(long);
  assert.ok(Date.now() - t0 < 1500, `2만 자 이름에 ${Date.now() - t0}ms`);
});

test('J. 객체에 원래 있는 이름(constructor · toString · __proto__)을 적어도 죽지 않는다', () => {
  for (const t of ['constructor', '밥 constructor', 'constructor 2개', '밥 2constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    const items = textItems(t);
    assert.equal(items.length, 1, t);
    assert.equal(items[0].kcal, 0, t);
    assert.doesNotThrow(() => relookupItem({ n: t, q: 100, u: 'g', k1: 0, p1: 0 }), t);
    assert.doesNotThrow(() => relookupItem({ n: '밥', q: 1, u: t, k1: 0, p1: 0 }), t);
  }
  assert.equal(aliasOf('constructor'), undefined);
  assert.equal(own({ a: 1 } as Record<string, number>, 'toString'), undefined);
  assert.equal(parseQty('밥 2constructor').length, 0);
});

test('K. \'모\'는 두부 · 묵을 셀 때만 단위다', () => {
  assert.equal(parseQty('세모 김밥').length, 0);
  assert.equal(parseQty('네모 스낵').length, 0);
  assert.deepEqual(first('두부 한모'), { name: '두부', qty: { num: 1, unit: '모', digits: false } });
  assert.equal(textItems('세모 김밥')[0].u, 'g');
  assert.deepEqual(line('두부 한모'), [`두부 ${unitRow('두부', '모')!.q}g low`]);
});

test('L. 무게와 개수를 같이 적으면 무게 × 개수, 괄호 안 무게는 그 무게', () => {
  assert.deepEqual(first('닭가슴살 100g 2개'), { name: '닭가슴살', qty: { num: 200, unit: 'g', digits: true } });
  assert.deepEqual(first('우유 200ml 2잔'), { name: '우유', qty: { num: 400, unit: 'ml', digits: true } });
  assert.deepEqual(first('밥 1공기(210g)'), { name: '밥', qty: { num: 210, unit: 'g', digits: true } });
  assert.deepEqual(line('닭가슴살 100g 2개'), ['닭가슴살 200g mid']);
  assert.deepEqual(line('우유 200ml 2잔'), ['우유 400ml mid']);
  assert.deepEqual(line('콜라 355ml 2캔'), ['콜라 710ml mid']);
  assert.deepEqual(line('맥주 500cc 2잔'), ['맥주 1000ml mid']);
  assert.deepEqual(line('삼겹살 200g 2인분'), ['삼겹살 400g mid']);
  assert.deepEqual(line('현미밥 200g 2공기'), ['현미밥 400g mid']);
  assert.deepEqual(line('밥 1공기(210g)'), ['밥 210g mid']);
});

test('M. 햇반 1개는 즉석밥 1개와 같은 210g', () => {
  const g = unitRow('즉석밥', '개')!.q;
  assert.equal(g, unitRow('밥', '공기')!.q);
  assert.deepEqual(line('햇반 1개'), [`햇반 ${g}g mid`]);
  assert.deepEqual(line('햇반'), [`햇반 ${g}g low`]);
  assert.deepEqual(line('즉석밥 1개'), [`즉석밥 ${g}g mid`]);
});

test('상식 검사: 낱개 무게를 모르는 음식을 몇 개로 적어도 한 항목이 1,500kcal · 1,000g 을 넘지 않는다', () => {
  const foods = ['물만두', '군만두', '고향만두', '새우', '멸치', '어묵', '너겟', '비엔나소시지', '닭다리', '파전', '떡', '과자', '젤리', '반숙란', '꼬마김밥', '연어초밥'];
  const units = ['개', '마리', '알', '덩이', '봉지', '팩', '통', '박스', '판', '조각', '쪽', '점', ''];
  for (const fd of foods) for (const u of units) for (const n of [3, 5, 10, 20]) {
    for (const i of textItems(`${fd} ${n}${u}`)) {
      // 낱개 무게를 아는 음식(닭다리 1개 90g · 연어초밥 1개 30g)은 적은 개수대로다 — 닭다리 10개 1,998kcal 은 맞는 값
      if (i.us && n * 90 >= i.q * (i.us[i.u] ?? 1) && Object.values(i.us).some((w) => Math.abs(w * n - i.q * i.us![i.u]) < 1)) continue;
      assert.ok(i.kcal <= 1500, `${fd} ${n}${u} → ${i.kcal}kcal`);
      assert.ok(!(i.u === 'g' || i.u === 'ml') || i.q <= 1000, `${fd} ${n}${u} → ${i.q}${i.u}`);
    }
  }
});

test("화면 둘러보기가 예로 드는 말은 글로 적기가 정말 찾는다(12/25 '밖에서 먹은 것' · 영 · 일 · 중 사전의 예도)", () => {
  // 세트는 버거 · 감자튀김 · 콜라 세 줄로 나뉜다
  const set = textMeal(['빅맥 세트']);
  assert.deepEqual(set.map((x) => x.n), ['빅맥', '감자튀김', '콜라']);
  for (const x of set) assert.ok(x.kcal > 0 && !x.miss, x.n);
  const said = (l: string, re: RegExp) => re.exec((JSON.parse(readFileSync(`src/i18n/${l}/ui.json`, 'utf8')) as Record<string, string>)["밖에서 먹은 것도 '빅맥 세트'처럼 적어요.\nMAX 요금제는 사진만 찍어도 계산해요."])?.[1] ?? '';
  for (const eg of [said('en', /'([^']+)'/), said('ja', /「([^」]+)」/), said('zh', /“([^”]+)”/)]) {
    const got = textMeal(splitFoods(eg));
    assert.ok(got.length >= 1, eg);
    for (const x of got) assert.ok(x.kcal > 0 && !x.miss, `${eg} → ${x.n}`);
  }
});

test("머리 말('편의점 삼각김밥' · '점심에 김밥')만 떼면 표에 있는 이름은 그 음식의 세는 단위로 적힌다(12/26 — 삼각김밥 하나가 350g 588kcal 였다)", () => {
  const one = (s: string) => textMeal([s])[0];
  for (const [said, plain] of [['편의점 삼각김밥', '삼각김밥'], ['편의점에서 삼각김밥', '삼각김밥'], ['편의점 김밥', '김밥'], ['편의점 샌드위치', '샌드위치'], ['마트 초밥', '초밥'], ['점심에 삼각김밥', '삼각김밥']] as const) {
    const [a, b] = [one(said), one(plain)];
    assert.deepEqual([a.n, a.q, a.u, a.kcal], [b.n, b.q, b.u, b.kcal], said);
  }
  assert.deepEqual([one('삼각김밥').q, one('삼각김밥').u], [1, '개']);
  const two = one('편의점 삼각김밥 2개');
  assert.deepEqual([two.q, two.u, two.kcal], [2, '개', one('삼각김밥').kcal * 2]);
  // 머리 말까지가 이름인 것은 그대로 — 붙여 쓴 '아침햇살', 표에 그 이름으로 있는 '오늘의 커피'
  assert.equal(one('아침햇살').n, '아침햇살');
  assert.equal(one('오늘의 커피').n, '오늘의 커피');
});
