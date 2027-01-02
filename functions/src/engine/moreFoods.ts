// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/moreFoods.ts. 고친 뒤 npm run engine:sync
/**
 * 음식표에 없는 음식(2026-12-25) — 믹스커피 · 박카스 · 하이볼 · 군대리아 · 전투식량처럼 자주 먹는데 0kcal 로 적히던 것.
 *
 * 대표: "공식 값이 없는 것도 무조건 넣어야 함 — '추정치'라고 보이고 그 이유도 나오게."
 *  · why 가 없으면 공식 값이다 — 농촌진흥청 국가표준식품성분표 10.2(src 에 '농진청') · 식약처 식품영양성분 DB 의 제품 표시값(중앙값).
 *  · why 가 있으면 추정치다 — 화면이 '추정치'와 이 까닭을 같이 보인다(글로 적기 확인 카드 · 골라 담기).
 *  · 숫자는 공개된 표 · 표시값 · 부대 식단(국방부 공개 자료)과 그것으로 한 계산만. 다른 칼로리 앱의 값은 옮기지 않는다.
 *
 * 앱과 서버가 같은 표를 쓴다 — 고친 뒤 `npm run engine:sync`(functions/src/engine/moreFoods.ts 로 복사).
 * 음식표(functions/data/foodDb.json.gz)는 스크립트로 다시 만들어지는 파일이라 여기에 따로 둔다.
 */

/** 100g(ml) 당 — c 탄수화물 · f 지방 · su 당류 · sf 포화지방 · na 나트륨(mg). 모르는 성분은 적지 않는다 */
export interface MoreVals { kcal: number; p: number; c?: number; f?: number; su?: number; sf?: number; na?: number }

export interface MoreFood {
  n: string;
  /** 추정한 까닭 — 없으면 공식 값 */
  why?: string;
  v: MoreVals;
  /** 마실 것(ml) */
  ml?: true;
  /** 이름만 적었을 때의 단위와 그 1 의 무게(g · ml) */
  u: string;
  g: number;
  /** 다른 단위의 무게 */
  us?: Record<string, number>;
  /** 이름만 적었을 때의 개수(기본 1) */
  q?: number;
  /** 무게를 모른다 — g 로 바꿔 적지 못한다(g 는 셈에만 쓴다) */
  noG?: true;
  /** 같은 음식의 다른 이름 — 띄어쓰기 없이, 소문자로 */
  a?: string;
  /** 이 이름으로 끝나는 음식도 이것이다(레몬 하이볼 · 한돈 항정살) */
  tail?: true;
  /** 이 이름 뒤에 이런 말이 붙은 것도 이것이다(맛스타 사과맛 · 전투식량 김치밥) */
  head?: RegExp;
  src: string;
}

/** 까닭 — 화면에 그대로 나온다(i18n 사전에 있어야 한다) */
const MEDICINE = '의약외품이라 영양성분 표시가 없어요. 같은 종류 에너지 음료의 열량으로 추정했어요.';
const HIGHBALL = '가게마다 술과 음료의 양이 달라요. 위스키 45ml에 토닉워터 200ml로 계산한 값이에요.';
const CAN_HIGHBALL = '제품마다 도수와 당류가 달라요. 알코올 7%에 단맛이 있는 제품으로 계산한 값이에요.';
const FRUIT_SOJU = '제품마다 도수와 당류가 달라요. 보통 도수와 당류로 계산한 값이에요.';
const SOMAEK = '섞는 비율에 따라 달라요. 맥주 150ml에 소주 50ml로 계산한 값이에요.';
const GIN_TONIC = '가게마다 술과 음료의 양이 달라요. 진 45ml에 토닉워터 200ml로 계산한 값이에요.';
const MOJITO = '가게마다 술과 음료의 양이 달라요. 럼 45ml에 설탕 10g으로 계산한 값이에요.';
const ARMY_BURGER = '국방부가 공개한 부대 식단의 불고기버거 1인분(빵 2개) 열량이에요. 단백질과 나머지는 같은 버거의 비율로 추정했어요.';
const ARMY_MEAL = '국방부가 공개한 부대 식단 한 끼 열량의 가운데 값이에요. 그날 메뉴에 따라 다르고, 단백질은 보통 식사의 비율로 추정했어요.';
const ARMY_LESS = '국방부가 공개한 부대 식단 한 끼의 가운데 값에서 밥 · 국물 · 튀김을 덜 먹은 만큼 뺀 값이에요. 그날 메뉴에 따라 달라요.';
const RATION = '군납 전투식량 표시값의 가운데 값이에요. 식단마다 열량이 달라요.';
const RATION_OLD = '국방부가 공개한 부대 식단에 적힌 열량이에요. 단백질과 나머지는 군납 전투식량의 비율로 추정했어요.';
const ARMY_JUICE = '공개된 영양성분을 찾지 못했어요. 부대 식단에 적힌 과일 주스 한 캔(180ml)의 열량으로 추정했어요.';
const HANGOVER = '표시값을 찾지 못해 같은 종류 숙취해소 음료의 값으로 추정했어요.';
const GAINER = '제품마다 1회 양과 값이 달라요. 시중 제품 표시값에 1회 100g으로 계산했어요.';
const SUPPLEMENT = '제품마다 값이 달라요. 시중 제품 표시값의 가운데 값이에요.';
const PILL = '한 알(한 포)의 무게로 추정했어요. 열량은 거의 없어요.';
const SHOP = '가게마다 양과 재료가 달라요. 재료와 보통 1인분 무게로 계산한 값이에요.';
const BRAND_WHOLE = '브랜드가 공개한 100g당 값에 치킨 한 마리의 보통 무게(880g)를 곱해 추정했어요.';
const SHOP_PRODUCT = '가게마다 양과 재료가 달라요. 같은 종류 제품의 표시값으로 추정했어요.';

/* eslint-disable max-len */
export const MORE_FOODS: MoreFood[] = [
  // ── 군대 ──
  { n: '군대리아', why: ARMY_BURGER, v: { kcal: 251, p: 10.6, c: 22.7, f: 12.9, su: 5.3, sf: 4.3, na: 404 }, u: '인분', g: 308, us: { 개: 154 },
    a: '빵식|군데리아|군대버거|군대햄버거|부대햄버거', src: '국방부 부대 식단 공개 자료(제한 없는 12개 부대) 불고기버거 146건 중앙값 774kcal ÷ 음식표 불고기버거 251kcal/100g = 308g' }, // i18n-skip
  { n: '병영식', why: ARMY_MEAL, v: { kcal: 1070, p: 40, c: 165, f: 28 }, u: '인분', g: 100, noG: true,
    a: '짬밥|군대밥|부대밥|부대식단|부대식|부대급식|군대급식|급식|병식|취사장밥|병사식당', src: '국방부 부대 식단 공개 자료 점심 1,086 · 저녁 1,062kcal 중앙값, 탄 : 단 : 지 = 62 : 15 : 23' }, // i18n-skip
  // 덜 받은 병영식(1/2, utils/messPlan.ts) — 밥 한 그릇은 부대 식단에 적힌 350kcal(가운데 값), 국 · 곁반찬은 한 끼의 3분의 1
  { n: '병영식 밥 반', why: ARMY_LESS, v: { kcal: 895, p: 36, c: 127, f: 28 }, u: '인분', g: 100, noG: true,
    a: '병영식밥반만|병영식밥반공기|짬밥밥반|부대밥밥반|부대급식밥반', src: '병영식 1,070kcal − 밥 반 그릇 175kcal(국방부 부대 식단 공개 자료 밥 1인분 350kcal)' }, // i18n-skip
  { n: '병영식 가볍게', why: ARMY_LESS, v: { kcal: 720, p: 29, c: 111, f: 19.5 }, u: '인분', g: 100, noG: true,
    a: '부대급식가볍게|짬밥가볍게', src: '병영식 밥 반 895kcal − 국 · 곁반찬의 반 175kcal(같은 자료 491끼 평균: 국 123 + 곁반찬 226kcal)' }, // i18n-skip
  { n: '병영식 밥 조금', why: ARMY_LESS, v: { kcal: 605, p: 26, c: 86, f: 19 }, u: '인분', g: 100, noG: true,
    a: '부대급식밥조금|짬밥밥조금|병영식밥두세숟갈', src: '병영식 가볍게 720kcal − 밥 115kcal(두세 숟갈 60kcal 만 남김)' }, // i18n-skip
  { n: '전투식량', why: RATION, v: { kcal: 1217, p: 47, c: 163, f: 42, su: 39, sf: 20, na: 2500 }, u: '개', g: 100, noG: true,
    a: '즉각취식형|즉각취식형전투식량|발열전투식량|전투식량s형|씨레이션|시레이션', head: /^(발열형?|즉각취식형?|s형|22형|\d{0,2}식단|[가-힣]{1,8}(밥|카레|면|파스타|스테이크))$/, src: '식약처 식품영양성분 DB: 전투식량 발열-22형 1~12식단 표시값(548~598g, 1,100~1,365kcal)' }, // i18n-skip
  { n: '전투식량 1형', why: RATION_OLD, v: { kcal: 1300, p: 50, c: 174, f: 45, su: 42, sf: 21, na: 2670 }, u: '개', g: 100, noG: true,
    a: '1형전투식량|전투식량일형|전투식량레토르트', head: /^\d{1,2}식단$/, src: '국방부 부대 식단 공개 자료 전투식량 1형 1,300kcal' }, // i18n-skip
  { n: '전투식량 2형', why: RATION_OLD, v: { kcal: 1101, p: 42, c: 148, f: 38, su: 35, sf: 18, na: 2260 }, u: '개', g: 100, noG: true,
    a: '2형전투식량|전투식량이형|동결건조전투식량|복원형전투식량|전투식량복원형', head: /^\d{1,2}식단$/, src: '국방부 부대 식단 공개 자료 전투식량 2형 1,101~1,106kcal' }, // i18n-skip
  { n: '특전식량', why: RATION, v: { kcal: 962, p: 23, c: 146, f: 32, su: 57, sf: 21, na: 830 }, u: '개', g: 100, noG: true,
    a: '특전사전투식량|특전형전투식량|전투식량특전형|특전전투식량', src: '식약처 식품영양성분 DB: 전투식량 특전-22형 7 · 8식단 260g 962kcal' }, // i18n-skip
  { n: '맛스타', why: ARMY_JUICE, v: { kcal: 47, p: 0, c: 11.7, su: 11 }, ml: true, u: '캔', g: 180,
    a: '맛스타주스|맛스타음료', head: /^(사과|포도|복숭아|오렌지|파인애플|매실|망고|감귤|배|토마토)(맛|주스)?$/, src: '국방부 부대 식단 공개 자료 포도 주스(180ml/캔) 84.5kcal' }, // i18n-skip

  // ── 커피 · 드링크 ──
  { n: '믹스커피', v: { kcal: 426, p: 3.6, c: 83.8, f: 8.5, su: 49.5, sf: 8, na: 42 }, u: '봉지', g: 12, us: { 잔: 12 },
    a: '커피믹스|맥심|맥심모카골드|맥심화이트골드|맥심커피|맥심커피믹스|모카골드|화이트골드|봉지커피|자판기커피|다방커피', tail: true, src: '농진청 커피가루(설탕 · 크림) 426kcal/100g, 1봉 12g = 51kcal' }, // i18n-skip
  { n: '카누', v: { kcal: 348, p: 19.8, c: 66.1, f: 0.5, na: 42 }, u: '봉지', g: 1.6, us: { 잔: 1.6 },
    a: '카누블랙|카누아메리카노|인스턴트커피|알커피|블랙믹스커피|루카스나인|루카스나인아메리카노|비아커피', src: '농진청 커피가루(인스턴트) 348kcal/100g, 스틱 1봉 1.6g' }, // i18n-skip
  { n: '박카스', why: MEDICINE, v: { kcal: 41, p: 0, c: 10.2, su: 9.5 }, ml: true, u: '병', g: 100,
    a: '박카스d|박카스디|박카스액', src: '의약외품(표시 없음): 당류 9~10g/100ml 와 같은 종류 에너지 음료 41kcal/100ml. 박카스D 1병 100ml' }, // i18n-skip
  { n: '박카스F', why: MEDICINE, v: { kcal: 41, p: 0, c: 10.2, su: 9.5 }, ml: true, u: '병', g: 120,
    a: '박카스에프', src: '박카스와 같음, 1병 120ml' }, // i18n-skip
  { n: '여명808', why: HANGOVER, v: { kcal: 49, p: 0, c: 10.5, su: 6 }, ml: true, u: '캔', g: 140,
    a: '여명|여명팔공팔|숙취음료', src: '식약처 식품영양성분 DB: 컨디션 49kcal/100ml, 1캔 140ml' }, // i18n-skip

  // ── 술 ──
  { n: '하이볼', why: HIGHBALL, v: { kcal: 75, p: 0, c: 6.6, su: 6.1, na: 8 }, ml: true, u: '잔', g: 245,
    a: '위스키하이볼|산토리하이볼|짐빔하이볼|토닉하이볼|레몬하이볼|얼그레이하이볼|가쿠하이볼|제임슨하이볼|잭다니엘하이볼', tail: true, src: '농진청 위스키 284kcal/100g × 43g + 식약처 토닉워터 중앙값 31.5kcal/100ml × 200ml = 184kcal' }, // i18n-skip
  { n: '캔하이볼', why: CAN_HIGHBALL, v: { kcal: 58, p: 0, c: 5, su: 4.5 }, ml: true, u: '캔', g: 500,
    a: '하이볼캔|편의점하이볼', src: '알코올 7% × 0.789 × 7kcal + 당류 5g/100ml' }, // i18n-skip
  { n: '소맥', why: SOMAEK, v: { kcal: 66, p: 0.2, c: 2.5, su: 0.1 }, ml: true, u: '잔', g: 200,
    a: '쏘맥|소맥폭탄주|폭탄주|소주맥주', src: '농진청 맥주 46 · 소주(17.8%) 127kcal/100g' }, // i18n-skip
  { n: '진토닉', why: GIN_TONIC, v: { kcal: 75, p: 0, c: 6.6, su: 6.1, na: 8 }, ml: true, u: '잔', g: 245,
    a: '진앤토닉|봄베이토닉', src: '40도 술 284kcal/100g × 43g + 토닉워터 200ml' }, // i18n-skip
  { n: '모히또', why: MOJITO, v: { kcal: 87, p: 0, c: 5.4, su: 5.4 }, ml: true, u: '잔', g: 185,
    a: '모히토', src: '40도 술 43g 122kcal + 설탕 10g 39kcal + 탄산수' }, // i18n-skip
  { n: '과일소주', why: FRUIT_SOJU, v: { kcal: 104, p: 0, c: 8, su: 8 }, ml: true, u: '병', g: 360, us: { 잔: 50 },
    a: '자몽에이슬|청포도에이슬|자두에이슬|딸기에이슬|복숭아에이슬|순하리|좋은데이석류|유자소주|과일맛소주', src: '알코올 13% × 0.789 × 7kcal + 당류 8g/100ml = 104kcal' }, // i18n-skip
  { n: '이슬톡톡', why: FRUIT_SOJU, v: { kcal: 53, p: 0, c: 9, su: 9 }, ml: true, u: '캔', g: 355, a: '호로요이|츄하이|칵테일캔', src: '알코올 3% × 0.789 × 7kcal + 당류 9g/100ml = 53kcal' }, // i18n-skip
  { n: '무알콜 맥주', v: { kcal: 20, p: 0.3, c: 4.5, su: 1.5, na: 9 }, ml: true, u: '캔', g: 350, us: { 잔: 200 },
    a: '논알콜맥주|무알코올맥주|논알코올맥주|비알콜맥주|제로맥주|맥주제로|하이트제로|카스제로|클라우드클리어제로', src: '식약처 식품영양성분 DB: 무알콜 맥주맛 음료 표시값 중앙값 19.5kcal/100ml' }, // i18n-skip
  { n: '매실주', v: { kcal: 155, p: 0.1, c: 20.7, na: 4 }, ml: true, u: '잔', g: 50, us: { 병: 300 }, src: '농진청 매실주' }, // i18n-skip
  { n: '복분자주', v: { kcal: 137, p: 0.1, c: 7.5, su: 5.4, na: 5 }, ml: true, u: '잔', g: 50, us: { 병: 375 }, a: '복분자술', src: '농진청 복분자주(알코올 15%)' }, // i18n-skip

  // ── 보충제 ──
  { n: '게이너', why: GAINER, v: { kcal: 390, p: 31.7, c: 58.3, f: 3.3, su: 33.3, sf: 1.7, na: 417 }, u: '인분', g: 100,
    a: '매스게이너|웨이트게이너|벌크업보충제|벌크업쉐이크', src: '식약처 식품영양성분 DB: 매스게이너 390kcal/100g' }, // i18n-skip
  { n: '크레아틴', v: { kcal: 0, p: 0 }, u: '스쿱', g: 5, a: '크레아틴모노하이드레이트|크레아틴가루|크레아틴보충제', src: '열량으로 쓰이지 않는 성분: 제품 표시 0kcal' }, // i18n-skip
  { n: 'BCAA', why: SUPPLEMENT, v: { kcal: 383, p: 45, c: 45, na: 37 }, u: '스쿱', g: 10,
    a: '비씨에이에이|비씨아아|eaa|이에이에이|아미노산|아미노산보충제|아미노산가루', src: '식약처 식품영양성분 DB: BCAA 분말 표시값 중앙값' }, // i18n-skip
  { n: '운동 부스터', why: SUPPLEMENT, v: { kcal: 250, p: 5, c: 50 }, u: '스쿱', g: 10,
    a: '부스터|프리워크아웃|프리워크아웃부스터|헬스부스터', src: '식약처 식품영양성분 DB: 부스터 분말 표시값 범위(110~400kcal/100g)' }, // i18n-skip
  { n: '비타민', why: PILL, v: { kcal: 360, p: 0.5, c: 81 }, u: '알', g: 1,
    a: '종합비타민|멀티비타민|비타민c|비타민씨|비타민d|비타민디|비타민b|비타민비|영양제|루테인|밀크씨슬|마그네슘|아연|철분제|칼슘제|비타민제', src: '식약처 식품영양성분 DB: 비타민 제품 중앙값 360kcal/100g, 1알 1g' }, // i18n-skip
  { n: '오메가3', why: PILL, v: { kcal: 898, p: 0.1, f: 99.7 }, u: '알', g: 1, a: '오메가쓰리|오메가삼|크릴오일|피쉬오일', src: '식약처 식품영양성분 DB: 오메가3 기름 898kcal/100g, 1알 1g' }, // i18n-skip
  { n: '유산균', why: PILL, v: { kcal: 390, p: 0.4, c: 95 }, u: '봉지', g: 2, us: { 알: 0.5 }, a: '프로바이오틱스|락토핏|유산균분말|유산균가루', src: '식약처 식품영양성분 DB: 구강유산균 392kcal/100g, 1포 2g' }, // i18n-skip

  { n: '홍삼스틱', why: PILL, v: { kcal: 111, p: 0.6, c: 26.7, su: 10 }, u: '봉지', g: 10, a: '홍삼정|홍삼정스틱|정관장|에브리타임|홍삼정에브리타임|홍삼농축액', src: '식약처 식품영양성분 DB: 홍삼스틱 · 홍삼정 표시값 중앙값 111kcal/100g, 1포 10g' }, // i18n-skip

  // ── 식당 음식 ──
  { n: '백반', why: SHOP, v: { kcal: 91, p: 3.7, c: 13.7, f: 2.4, na: 300 }, u: '인분', g: 650,
    a: '가정식백반|가정식|한식백반|집밥|기사식당|기사식당백반|백반정식', src: '밥 210g + 국 250g + 반찬 4가지 190g = 592kcal' }, // i18n-skip
  { n: '부리또볼', why: SHOP, v: { kcal: 158, p: 8, c: 19.5, f: 5.3, su: 1.5, na: 330 }, u: '인분', g: 400, a: '브리또볼|부리토볼|치폴레볼|치폴레', tail: true, src: '밥 150g + 고기 100g + 콩 · 옥수수 60g + 치즈 · 과카몰리 · 살사 90g' }, // i18n-skip
  { n: '타코', why: SHOP_PRODUCT, v: { kcal: 233, p: 13.8, c: 20, f: 10.9, na: 450 }, u: '개', g: 100, a: '비프타코|소고기타코|새우타코|돼지고기타코|까르니따스타코', tail: true, src: '식약처 식품영양성분 DB: 비프 · 치킨 · 포크 살사 타코 226~255kcal/100g' }, // i18n-skip
  { n: '케밥', why: SHOP_PRODUCT, v: { kcal: 217, p: 7.5, c: 25, f: 9.7, na: 450 }, u: '개', g: 220, a: '치킨케밥|양고기케밥|되네르케밥|도네르케밥|케밥랩', tail: true, src: '식약처 식품영양성분 DB: 케밥 제품 154~222kcal/100g, 1개 218g' }, // i18n-skip
  { n: '텐동', why: SHOP, v: { kcal: 187, p: 4.9, c: 26.5, f: 6.8, na: 330 }, u: '인분', g: 450, a: '튀김덮밥|에비텐동|스페셜텐동', src: '밥 250g + 튀김 150g + 소스 50g = 841kcal' }, // i18n-skip
  { n: '브런치', why: SHOP, v: { kcal: 190, p: 8.8, c: 14, f: 11, na: 420 }, u: '인분', g: 400, a: '브런치세트|브런치플레이트|아메리칸브렉퍼스트|잉글리시브렉퍼스트', src: '계란 2개 + 베이컨 · 소시지 + 토스트 2장 + 샐러드 · 감자 = 760kcal' }, // i18n-skip
  { n: '에그베네딕트', why: SHOP, v: { kcal: 232, p: 10.5, c: 12, f: 15.8, na: 480 }, u: '인분', g: 250, a: '에그베네딕', src: '잉글리시머핀 + 햄 + 수란 2개 + 홀란데이즈 소스 50g = 580kcal' }, // i18n-skip
  { n: '쉬림프박스', why: SHOP, v: { kcal: 158, p: 7.5, c: 19, f: 5.8, na: 380 }, u: '인분', g: 400, a: '갈릭쉬림프|갈릭쉬림프박스|하와이안쉬림프|하와이안갈릭쉬림프|새우박스', src: '밥 200g + 버터에 볶은 새우 120g + 샐러드 · 과일 80g = 632kcal' }, // i18n-skip
  { n: '피쉬앤칩스', why: SHOP, v: { kcal: 262, p: 8.6, c: 26, f: 13.7, na: 380 }, u: '인분', g: 350, a: '피시앤칩스|피쉬앤칩|피쉬엔칩스|피시앤칩', src: '생선튀김 200g + 감자튀김 150g = 917kcal' }, // i18n-skip
  { n: '똠얌꿍', why: SHOP, v: { kcal: 55, p: 4.5, c: 4, f: 2.3, na: 450 }, u: '인분', g: 400, a: '똠양꿍|똠얌|똠양|톰얌꿍|톰얌|똠얌수프', src: '새우 · 버섯 국물 요리에 코코넛밀크: 해물탕류 45~55kcal/100g' }, // i18n-skip
  { n: '양꼬치', why: SHOP_PRODUCT, v: { kcal: 200, p: 21, c: 0.5, f: 12.8, sf: 3.4, na: 167 }, u: '꼬치', g: 20, us: { 인분: 200 }, q: 10, a: '양고기꼬치|양꼬치구이', tail: true, src: '식약처 식품영양성분 DB: 수제 양꼬치(양념) 200kcal/100g, 1인분 10꼬치 200g' }, // i18n-skip
  { n: '뿌링클', why: BRAND_WHOLE, v: { kcal: 235, p: 23.6, c: 8.5, f: 11.8, su: 1.1, sf: 2.6, na: 316 }, u: '마리', g: 880, us: { 조각: 90 }, q: 0.5,
    a: 'bhc뿌링클|비에이치씨뿌링클|뿌링클치킨|bhc뿌링클치킨|뿌링클순살|뿌링클콤보|커링클|bhc커링클|bhc맛초킹|맛초킹|맛초킹치킨|bhc골드킹|골드킹', src: 'BHC 공식 영양성분표(커링클/뿌링클 반반 100g당)' }, // i18n-skip
  { n: '닭꼬치', v: { kcal: 252, p: 16.5, c: 19.1, f: 12.2, na: 410 }, u: '개', g: 80, us: { 꼬치: 80 }, a: '닭꼬치구이|양념닭꼬치|데리야끼닭꼬치|매운닭꼬치|소금닭꼬치', src: '농진청 닭꼬치, 1개 80g 안팎' }, // i18n-skip
  { n: '난', v: { kcal: 257, p: 10.3, c: 47.6, f: 3.4, na: 530 }, u: '장', g: 90, a: '인도난|버터난|커리난', src: '농진청 빵, 난' }, // i18n-skip

  // ── 고기 · 내장 ──
  { n: '항정살', v: { kcal: 307, p: 18, c: 0, f: 24.5, sf: 5.7, na: 50 }, u: '인분', g: 200, a: '항정살구이|돼지항정살|한돈항정살|항정', tail: true, src: '농진청 돼지고기 앞다리(항정살) 생것' }, // i18n-skip
  { n: '우둔살', v: { kcal: 162, p: 23, c: 0, f: 6.9, sf: 2.9, na: 50 }, u: 'g', g: 1, us: { 인분: 150 }, q: 150, a: '소고기우둔|소고기우둔살|소우둔살|한우우둔살|우둔|한우우둔', src: '농진청 소고기 한우(1등급) 우둔 생것' }, // i18n-skip
  { n: '홍두깨살', v: { kcal: 146, p: 22.7, c: 0, f: 5.4, sf: 2.2, na: 46 }, u: 'g', g: 1, us: { 인분: 150 }, q: 150, a: '소고기홍두깨살|한우홍두깨살|홍두깨', src: '농진청 소고기 한우(1등급) 우둔(홍두깨살) 생것' }, // i18n-skip
  { n: '돼지 간', v: { kcal: 173, p: 28.1, c: 2.4, f: 4.8, sf: 2.4, na: 52 }, u: '인분', g: 100, a: '간|순대간|삶은간', src: '농진청 돼지 부산물 간 삶은것' }, // i18n-skip
  { n: '소간', v: { kcal: 191, p: 29.1, c: 5.1, f: 5.3, sf: 2.9, na: 79 }, u: '인분', g: 100, a: '소간구이|생간', src: '농진청 소 부산물 간 삶은것' }, // i18n-skip
  { n: '염통', v: { kcal: 174, p: 25.6, c: 0, f: 7, sf: 2.8, na: 58 }, u: '인분', g: 150, a: '염통구이|돼지염통|염통꼬치', src: '농진청 돼지 부산물 심장(염통) 삶은것' }, // i18n-skip
  { n: '오소리감투', v: { kcal: 175, p: 22.4, c: 0, f: 8.6, sf: 4.3, na: 53 }, u: '인분', g: 150, src: '농진청 돼지 부산물 위(오소리감투) 삶은것' }, // i18n-skip
  { n: '마른오징어', v: { kcal: 352, p: 67.8, c: 0.2, f: 6.9, na: 980 }, u: '마리', g: 60, a: '건오징어|말린오징어|구운오징어포', src: '농진청 오징어 말린것, 1마리 60g 안팎' }, // i18n-skip

  // ── 반찬 · 양념 · 과일 ──
  { n: '깻잎', v: { kcal: 47, p: 4.5, c: 8.9, f: 0.5, sf: 0.1, na: 1 }, u: '장', g: 2, q: 5, a: '생깻잎|들깻잎|쌈깻잎', src: '농진청 들깻잎 생것' }, // i18n-skip
  { n: '낙지젓', v: { kcal: 161, p: 10, c: 27.1, f: 1.4, su: 9.1, na: 1363 }, u: 'g', g: 1, q: 30, a: '낙지젓갈', src: '농진청 낙지 양념젓갈' }, // i18n-skip
  { n: '창난젓', v: { kcal: 143, p: 10.8, c: 22.2, f: 1.2, su: 14.4, na: 1940 }, u: 'g', g: 1, q: 30, a: '창란젓|창난젓갈', src: '농진청 창난젓' }, // i18n-skip
  { n: '들기름', v: { kcal: 920, p: 0, c: 0.1, f: 99.9, sf: 8.8 }, u: '큰술', g: 15, a: '생들기름', src: '농진청 들기름' }, // i18n-skip
  { n: '잼', v: { kcal: 285, p: 0.5, c: 70.5, f: 0.1, su: 52.3, na: 3 }, u: '큰술', g: 15, a: '딸기잼|포도잼|사과잼|블루베리잼|과일잼|복숭아잼|무화과잼', src: '농진청 딸기잼(과일잼 211~304kcal/100g)' }, // i18n-skip
  { n: '메이플시럽', v: { kcal: 260, p: 0, c: 67, f: 0.1, su: 60.5, na: 12 }, u: '큰술', g: 15, a: '메이플', src: '농진청 단풍나무 시럽' }, // i18n-skip
  { n: '올리고당', v: { kcal: 260, p: 0, c: 79, su: 25 }, u: '큰술', g: 15, a: '요리올리고당|프락토올리고당', src: '식약처 식품영양성분 DB: 올리고당 표시값 중앙값' }, // i18n-skip
  { n: '머스타드', v: { kcal: 197, p: 1.8, c: 22, f: 7.4, su: 16, sf: 1.5, na: 593 }, u: '큰술', g: 15, a: '머스터드|허니머스타드|허니머스터드|머스타드소스|머스터드소스|허니머스타드소스|허니머스터드소스', src: '식약처 식품영양성분 DB: 머스타드 소스 표시값 중앙값' }, // i18n-skip
  { n: '불닭소스', v: { kcal: 202, p: 3.2, c: 35.6, f: 3, su: 20.9, sf: 0.6, na: 1293 }, u: '큰술', g: 15, a: '불닭볶음면소스|핵불닭소스', src: '식약처 식품영양성분 DB: 불닭 소스 표시값 중앙값' }, // i18n-skip
  { n: '곶감', v: { kcal: 214, p: 1.9, c: 57.5, f: 0.1, su: 29.8, na: 1 }, u: '개', g: 40, a: '반건시|건시|감말랭이', src: '농진청 곶감, 1개 40g 안팎' }, // i18n-skip
  { n: '잣', v: { kcal: 640, p: 15.4, c: 17.6, f: 61.5, na: 11 }, u: '큰술', g: 10, src: '농진청 잣 말린것' }, // i18n-skip
  { n: '건망고', v: { kcal: 344, p: 1.5, c: 82, f: 0.3, su: 59, na: 48 }, u: 'g', g: 1, q: 30, a: '말린망고|망고말랭이|건조망고', src: '식약처 식품영양성분 DB: 건망고 표시값 중앙값' }, // i18n-skip
  { n: '칼로리바란스', v: { kcal: 428, p: 7.9, c: 69.7, f: 13.2, su: 22.4, sf: 9.2, na: 382 }, u: '봉지', g: 76, a: '칼로리발란스|칼로리밸런스|칼로리바란스치즈|칼로리바란스과일', src: '식약처 식품영양성분 DB: 칼로리바란스 76g 325kcal' }, // i18n-skip
];

/** 이름 맞추는 글자 — 음식표(foodDb.normFood)와 같은 규칙: 한글 · 영소문자 · 숫자만 */
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');

const EXACT = new Map<string, MoreFood>();
/** 끝말 · 앞말로 맞추는 것 — 긴 이름 먼저 */
const TAILS: [string, MoreFood][] = [];
const HEADS: [string, MoreFood][] = [];
for (const f of MORE_FOODS) {
  const keys = [norm(f.n), ...(f.a ? f.a.split('|') : [])];
  for (const k of keys) {
    if (!EXACT.has(k)) EXACT.set(k, f);
    if (k.length < 2) continue;
    if (f.tail) TAILS.push([k, f]);
    if (f.head) HEADS.push([k, f]);
  }
}
const longFirst = (a: [string, MoreFood], b: [string, MoreFood]) => b[0].length - a[0].length;
TAILS.sort(longFirst);
HEADS.sort(longFirst);

/** 값을 크게 바꾸는 앞말 — 끝말로는 맞추지 않는다(무알콜 하이볼 · 제로 하이볼) */
const CHANGES = /(제로|무알콜|논알콜|무알코올|논알코올|비알콜|저당|무설탕|무가당|스테비아|디카페인제로|zero|아이스크림|맛|향)/;

export interface MoreHit { food: MoreFood; key: string; how: 'exact' | 'part' }

/** 이름 → 이 표의 음식. exact 는 이름 그대로, part 는 앞 · 뒤에 말이 더 붙은 것(레몬 하이볼 · 맛스타 사과) */
export function moreFind(name: string): MoreHit | undefined {
  const k = norm(name);
  if (!k) return undefined;
  const e = EXACT.get(k);
  if (e) return { food: e, key: k, how: 'exact' };
  for (const [key, food] of HEADS) if (k.startsWith(key) && food.head!.test(k.slice(key.length))) return { food, key, how: 'part' };
  for (const [key, food] of TAILS) if (k.length > key.length && k.endsWith(key) && !CHANGES.test(k.slice(0, -key.length))) return { food, key, how: 'part' };
  return undefined;
}

/** 단위마다의 무게(g · ml) — 무게를 아는 음식이면 g(ml)도 */
export function moreUnits(f: MoreFood): Record<string, number> {
  const mass = f.ml ? 'ml' : 'g';
  return { ...(f.u === mass ? {} : { [f.u]: f.g }), ...(f.us ?? {}), ...(f.noG ? {} : { [mass]: 1 }) };
}

/** 기록에 적힌 이름이 이 표의 추정치면 그 까닭 — 아니면 null */
export function moreWhy(name: string): string | null {
  return moreFind(name)?.food.why ?? null;
}
