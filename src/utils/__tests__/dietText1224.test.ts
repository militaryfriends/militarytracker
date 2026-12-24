/**
 * 식단 '글로 적기' — 서버가 양 말을 읽고, 한 줄에 적은 여러 음식을 나눠 돌려준다(12/24 대량 시험 발견 1 · 3 · 4 · 5 · 13 · 14 · 15).
 * 음식표(foodDb)는 이 실행기에서 읽히지 않아(번들 전용 경로) 표가 필요한 동작은 글자로 확인하고,
 * 표 없이 도는 읽기 모듈(functions/src/mealQty.ts)은 직접 돌린다.
 * 표까지 넣은 전체 시험은 mtr/jobs/app_diet_cases_1224(3만 4천 줄, 수정 전후 줄 단위 비교)로 한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALIAS, BASIC_FOOD, SMALL_DEFAULT, UNIT_TABLE, aliasKey, cleanLine, fixBrand, fixTypo, isStopWord, parseQty, smallDefault, stripSoft, unitRow,
} from '../../../functions/src/mealQty';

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
  // 한 줄에 여러 음식을 적으면 줄 수보다 항목이 많아진다 — 12개까지
  assert.match(idx, /req\.data\.mealText\.slice\(0, 12\)\.flatMap\(textItems\)\.slice\(0, 12\)/);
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
