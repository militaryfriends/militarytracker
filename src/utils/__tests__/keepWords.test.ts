import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepWords, NBSP, tieWords, WJ } from '../keepWords';

const show = (s: string) => s.split(WJ).join('|');

test('한글 단어 안은 잇고, 띄어쓰기에서만 끊긴다', () => {
  assert.equal(show(keepWords('오늘은 레그데이 차례예요.')), '오|늘|은 레|그|데|이 차|례|예|요.');
});

test('숫자 · 영문 · % 와 붙은 한글도 한 단어로', () => {
  assert.equal(show(keepWords('3세트를 했어요')), '3|세|트|를 했|어|요');
  assert.equal(show(keepWords('71.2kg · 39.8%')), '71.2kg · 39.8%');
  assert.equal(show(keepWords('체지방 22%까지')), '체|지|방 22%|까|지');
});

test('한글이 없으면 그대로', () => {
  assert.equal(keepWords('MILITARY TRACKER 2027'), 'MILITARY TRACKER 2027');
});

const tied = (s: string, whole = true) => tieWords(s, whole).split(NBSP).join('_').split(WJ).join('');

test('끊기면 안 되는 띄어쓰기는 묶는다 — 12/24 대표 폰에서 본 세 가지', () => {
  // 운동 탭: "…5종목 19세트 · 약 / 45분"
  assert.equal(tied('벤치 · 인클라인 · 플라이 · 5종목 19세트 · 약 45분'), '벤치_· 인클라인_· 플라이_· 5종목 19세트_· 약_45분');
  // 홈 오늘의 팁: "…5세트 / × 6-10회", 마지막 줄에 "시작하세요."만
  assert.equal(
    tied('오늘은 가슴입니다. 첫 종목 벤치프레스는 5세트 × 6-10회 — 세트마다 1회쯤 여유가 남는 무게로 시작하세요.'),
    '오늘은 가슴입니다. 첫_종목 벤치프레스는 5세트_×_6-10회_— 세트마다 1회쯤 여유가 남는 무게로_시작하세요.',
  );
  assert.equal(tied('0세트 · 기록 보기 ›'), '0세트_· 기록 보기_›');
  assert.equal(tied('1일차 / 5일'), '1일차_/_5일');
  // 날짜도 끝에서 갈라지지 않는다
  assert.equal(tied('최근 70 kg · 12월 3일'), '최근 70_kg_· 12월_3일');
  assert.equal(tied('세트를 완료하면 90초 휴식이 시작됩니다'), '세트를 완료하면 90초 휴식이_시작됩니다');
  // 끝 단어 묶기는 구분 기호를 넘지 않는다(홈 유산소 줄: "…인클라인 / 걷기 · 무릎 편하게")
  assert.equal(tied('유산소 · 인클라인 걷기 · 무릎 편하게'), '유산소_· 인클라인 걷기_· 무릎_편하게');
  // 숫자 사이 붙임표 뒤에서 끊기지 않는다("8- / 12회") — 띄어쓰기가 없는 글자도
  assert.ok(tieWords('3세트 × 8-12회').includes(`8-${WJ}12회`));
  assert.equal(tieWords('8-12회'), `8-${WJ}12회`);
  assert.equal(tieWords('벤치-프레스 하기'), '벤치-프레스 하기');
  // 운동 화면 종목 설명: "…세트마다 / 3회 여유" — 세 단어까지 묶는다(12자 안)
  assert.equal(tied('가슴 · 3세트 × 8-12회 · 세트마다 3회 여유'), '가슴_· 3세트_×_8-12회_· 세트마다_3회_여유');
});

test('짧은 글 · 조각 · 긴 끝 단어는 그대로 둔다', () => {
  // 버튼 글자(세 단어 이하)는 묶지 않는다 — 좁은 버튼에서 줄이 못 바뀌면 밖으로 나간다
  assert.equal(tied('운동 시작'), '운동 시작');
  assert.equal(tied('저장하지 않고 나가기'), '저장하지 않고 나가기');
  // 다른 글자와 이어지는 조각은 끝 단어를 묶지 않는다
  assert.equal(tied('저녁에 가볍게 걷기 해요', false), '저녁에 가볍게 걷기 해요');
  assert.equal(tied('저녁에 가볍게 걷기 해요'), '저녁에 가볍게 걷기_해요');
  assert.equal(tied('오늘 한 운동을 다시 한 번'), '오늘 한_운동을 다시_한_번');
  // 끝 단어가 길면(7자 이상) 혼자 남아도 어색하지 않다
  assert.equal(tied('이 종목은 아직 기록이 없어 처음부터 시작하겠습니다.'), '이 종목은 아직 기록이 없어 처음부터 시작하겠습니다.');
  assert.equal(tied('Start with a weight that leaves room.'), 'Start with a weight that leaves_room.');
  assert.equal(tieWords('MILITARY'), 'MILITARY');
});

test('세는 말 · 부정 · "할 수 있다"는 갈라지지 않는다 — 시작 화면 코치 말풍선이 "한 / 단계"로 끊겼다(12/25)', () => {
  assert.equal(
    tied('지난 3번 모두 목표 10회를 채우셨어요. 다음엔 가장 작은 원판으로 한 단계만 올려 보세요.'),
    '지난 3번 모두 목표 10회를 채우셨어요. 다음엔 가장 작은 원판으로 한_단계만 올려_보세요.',
  );
  assert.equal(tied('두 번 세 번 반복해도 안 돼요', false), '두_번 세_번 반복해도 안_돼요');
  assert.equal(tied('목표 몸을 미리 볼 수 있어요. 언제든 바꿀 수 없는 것만', false), '목표 몸을 미리 볼_수 있어요. 언제든 바꿀_수 없는 것만');
  // 낱말 속의 같은 글자는 건드리지 않는다
  assert.equal(tied('보안 설정을 연 한국 스토어', false), '보안 설정을 연 한국 스토어');
  assert.equal(tied('이두 운동과 제안 받기', false), '이두 운동과 제안 받기');
});

test('글자 부품이 줄바꿈 규칙을 웹 · 네이티브 둘 다에 쓴다', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync('src/components/Text.tsx', 'utf8');
  assert.match(src, /const tied = tieWords\(s, whole\);\s*return Platform\.OS === 'web' \? tied : glue\(tied\);/);
  // 배열 조각에는 끝 단어 묶기를 하지 않는다(map 의 둘째 인자 = 번호가 whole 로 들어가면 안 된다)
  assert.match(src, /c\.map\(\(x\) => fix\(x, false\)\)/);
});

test("따옴표로 부른 버튼 이름은 줄이 안 갈린다 — \"아래 '내 몸 / 맞추기'를 눌러\"(12/24)", () => {
  assert.ok(tied("3D 몸이 내 몸과 다르면 아래 '내 몸 맞추기'를 눌러 고쳐요.").includes("'내_몸_맞추기'를"));
  assert.ok(tied("운동 탭 아래쪽 '루틴 바꾸기'에서 다시 구성해 주세요.").includes("'루틴_바꾸기'에서"));
  // 긴 인용(13자 이상) · 한글 없는 것 · 한 단어는 그대로
  assert.ok(tied("'새로 구성하지 못해 지금 식단을 그대로 뒀어요' 라고 떠요").includes("'새로 구성하지"));
  assert.equal(tieWords("it's a 'big deal' here", false), "it's a 'big deal' here");
  assert.equal(tieWords("'편집'을 눌러요", false), "'편집'을 눌러요");
});

test('좁은 칸의 짧은 글(Text loose)은 끝 단어를 묶지 않는다 — 묶음이 칸보다 길면 안드로이드가 단어 안을 자른다', () => {
  assert.equal(tied('40분 안에 · 팔꿈치, 고관절 피해서', false), '40분 안에_· 팔꿈치, 고관절 피해서');
  assert.equal(tied('40 min · Easy on knee', false), '40 min_· Easy on knee');
});

test('얼마마다와 값은 갈라지지 않는다 — "월 12,900원"(12/25 구독 화면, 좁은 폰)', () => {
  assert.equal(tieWords('지금은 출시가예요. 4월 1일부터 월 12,900원이에요.'), `지금은 출시가예요. 4월 1일부터 월${NBSP}12,900원이에요.`);
  assert.ok(tieWords('맥스 연 ₩159,000으로 시작하기').includes(`연${NBSP}₩159,000`));
  assert.ok(tieWords('14일 무료 뒤 매월 ₩9,900 자동 결제', false).includes(`매월${NBSP}₩9,900`));
  // 날짜의 '월'은 그대로 — 좁은 칸에서 날짜가 통째로 넘어가지 않게
  assert.equal(tieWords('12월 25일 금요일', false), '12월 25일 금요일');
});

test('이용권 이름은 기간과 붙인다 — 체크인 결과가 "맥스 / 3개월 이용권을"로 끊겼다(12/25)', () => {
  assert.equal(tied('9번 이상 채우고 끝까지 하시면 맥스 3개월 이용권을 드려요.'), '9번 이상 채우고 끝까지 하시면 맥스_3개월 이용권을_드려요.');
  assert.equal(tied('맥스 30일 이용권'), '맥스_30일 이용권');
  assert.equal(tied('맥스 3개월 동안'), '맥스 3개월 동안');
});
