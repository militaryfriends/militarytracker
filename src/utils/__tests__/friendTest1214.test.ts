/** 12/14 지인 테스트 전 검수에서 나온 결함 5건 — 다시 생기지 않게 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { allergyRegex } from '../allergy';
import { lastKnownWeight, trendWeight, validateField } from '../body';
import { eunNeunOf, euRoOf } from '../josa';
import type { WeightRecord } from '../../types';

const hit = (word: string, ...foods: string[]) => {
  const re = allergyRegex(word);
  for (const f of foods) assert.ok(re?.test(f), `${word} → ${f} 가 걸러지지 않는다`);
};
const miss = (word: string, ...foods: string[]) => {
  const re = allergyRegex(word);
  for (const f of foods) assert.ok(!re?.test(f), `${word} → ${f} 까지 걸러진다`);
};

test('못 먹는 음식 — 닭고기 · 고기 · 채식 · 비건', () => {
  hit('닭고기', '편의점 닭가슴살 1팩', '닭다리살 구이', 'チキン', 'chicken breast');
  miss('닭고기', '삶은 달걀 2개', '소고기 구이', '구운 생선');
  hit('고기', '닭가슴살 구이', '소고기 볶음', '제육볶음', '삼겹살');
  miss('고기', '삶은 달걀 2개', '구운 생선', '두부구이');
  hit('채식', '닭가슴살', '소고기 구이', '구운 연어');
  miss('채식', '삶은 달걀 2개', '그릭요거트', '두부구이');
  hit('비건', '닭가슴살', '구운 생선', '삶은 달걀 2개', '그릭요거트', '프로틴 음료 1개');
  miss('비건', '두부구이', '현미밥', '나물 반찬', '바나나');
  hit('vegetarian', '닭가슴살 구이', 'grilled salmon');
  hit('鶏肉', '닭가슴살', '鶏むね肉');
  // 소고기만 빼면 돼지 · 닭은 남는다
  miss('소고기', '제육볶음', '닭가슴살 구이');
  miss('돼지고기', '소고기 구이', '닭가슴살 구이');
});

test('못 먹는 음식 — 유제품 · 밀가루', () => {
  hit('유제품', '편의점 단백질 음료 1개', '샌드위치', '프로틴 음료 1개');
  hit('우유 알레르기', '단백질 음료 1개');
  hit('밀가루', '통밀 토스트', '샌드위치');
  hit('乳製品', '그릭요거트', 'ヨーグルト');
  miss('유제품', '두유', '닭가슴살');
});

test('2주 넘게 안 재도 마지막 체중이 남는다', () => {
  const rec = (daysAgo: number, kg: number): WeightRecord => {
    const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    return { userId: 'u', date: at.slice(0, 10), kg, createdAt: at } as WeightRecord;
  };
  assert.equal(trendWeight([rec(20, 69), rec(27, 71)]), null);
  assert.equal(lastKnownWeight([rec(20, 69), rec(27, 71)]), 69);
  assert.equal(lastKnownWeight([rec(27, 71), rec(20, 69)]), 69);
  assert.equal(lastKnownWeight([rec(1, 68), rec(20, 69)]), 68);
  assert.equal(lastKnownWeight([]), null);
});

test('조사 — 받침에 맞춘다', () => {
  assert.equal(eunNeunOf('벤치프레스'), '는');
  assert.equal(eunNeunOf('랫풀다운'), '은');
  assert.equal(validateField('weight', '5'), '체중은 25~300kg 사이로 입력해주세요.');
  assert.equal(validateField('height', '5'), '키는 100~250cm 사이로 입력해주세요.');
  assert.equal(validateField('weight', 'abc'), '체중을 숫자로 입력해주세요.');
});

test('로/으로 — 앱 잠금 문구', () => {
  assert.equal(euRoOf('지문'), '으로');
  assert.equal(euRoOf('얼굴 인식'), '으로');
  assert.equal(euRoOf('생체 인증'), '으로');
  assert.equal(euRoOf('Face ID'), '로');
  assert.equal(euRoOf('비밀'), '로'); // ㄹ 받침
});
