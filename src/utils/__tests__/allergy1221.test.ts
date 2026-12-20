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
