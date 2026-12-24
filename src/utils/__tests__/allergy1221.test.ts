import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allergyRegex, dropFromMenu } from '../allergy';

// 12/21 검수 — 알레르기 안전망(S2-2 놓치는 음식 · S2-3 일본어 '、' · S3-9 땅콩 ↔ 콩)

const drop = (al: string, menu: string) => dropFromMenu(menu, allergyRegex(al));

test('갑각류: 게장 · 가재를 거른다', () => {
  assert.equal(drop('갑각류', '간장게장 1인분 + 밥 210g'), '밥 210g');
  assert.equal(drop('갑각류', '가재 볶음 + 현미밥'), '현미밥');
});

test('견과류: 헤이즐넛 · 마카다미아를 거른다', () => {
  assert.equal(drop('견과류', '헤이즐넛 라떼 + 마카다미아 20g + 바나나 1개'), '바나나 1개');
  assert.equal(drop('nuts', 'macadamia 20g + banana'), 'banana');
});

test('땅콩 알레르기는 두부 · 두유 · 된장을 거르지 않는다', () => {
  assert.equal(drop('땅콩', '닭가슴살 150g + 두부 100g + 현미밥 200g'), '닭가슴살 150g + 두부 100g + 현미밥 200g');
  assert.equal(drop('땅콩', '두유 200ml + 땅콩버터 15g'), '두유 200ml');
  // 콩 알레르기는 그대로 거른다
  assert.equal(drop('콩', '두부 100g + 현미밥 200g'), '현미밥 200g');
});

test("일본어 메뉴는 '、'로 나눠 걸린 항목만 빼고 '、'로 다시 잇는다", () => {
  assert.equal(drop('乳製品', '鶏むね肉150g、ゆで卵2個、ヨーグルト100g'), '鶏むね肉150g、ゆで卵2個');
  // 대두 단백(ソイプロテイン)은 유제품이 아니다
  assert.equal(drop('乳製品', 'ソイプロテイン1杯、バナナ1本'), 'ソイプロテイン1杯、バナナ1本');
  assert.equal(drop('乳製品', 'ホエイプロテイン1杯、バナナ1本'), 'バナナ1本');
});

test('한국어 메뉴의 + 구분은 그대로', () => {
  assert.equal(drop('유제품', '그릭요거트 150g + 바나나 1개'), '바나나 1개');
});

// 12/25 엣지 케이스 점검 — 흔한 메뉴 이름이 표에 없어 그대로 나갔다
test('흔한 메뉴 이름까지 거른다 — 생선 · 돼지 · 계란 · 유제품 · 밀 · 소', () => {
  const cut = (al: string, foods: string[]) => { for (const f of foods) assert.equal(drop(al, `${f} + 현미밥`), '현미밥', `${al} ← ${f}`); };
  cut('생선', ['가자미구이', '대구탕', '황태국', '장어덮밥', '삼치구이', '회덮밥', '명란']);
  cut('돼지고기', ['족발', '돈까스', '탕수육', '순대', '스팸', '보쌈', '부대찌개']);
  cut('계란', ['에그샌드위치', '카스테라', '반숙란 2개', '오므라이스']);
  cut('유제품', ['카푸치노', '모짜렐라 30g', '까르보나라', '플레인 요플레']);
  cut('밀가루', ['짜장', '부침개', '크래커 5개', '돈까스', '떡볶이']);
  cut('소고기', ['한우 채끝 150g', '설렁탕', '갈비탕', '장조림']);
  cut('새우', ['해물짬뽕', '감바스']);
});

test('넓힌 표가 다른 고기까지 지우지 않는다', () => {
  assert.equal(drop('소고기', '닭안심 150g + 돼지갈비 + 현미밥'), '닭안심 150g + 돼지갈비 + 현미밥');
  assert.equal(drop('돼지고기', '햄버거 + 닭가슴살 100g'), '햄버거 + 닭가슴살 100g');
  assert.equal(drop('생선', '도미노피자 1조각 + 소고기 육회'), '도미노피자 1조각 + 소고기 육회');
  assert.equal(drop('소고기', '牛乳200ml、牛丼'), '牛乳200ml');
  assert.equal(drop('牛肉', '牛奶250ml + 牛油果半个 + 牛腩面'), '牛奶250ml + 牛油果半个');
});
