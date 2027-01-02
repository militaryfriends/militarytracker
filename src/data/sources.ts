/**
 * 계산 근거 · 출처 (2026-12-07, Apple 1.4.1 — 건강 · 의료 계산에는 출처를 달아야 한다).
 * 앱이 보여 주는 숫자(하루 칼로리 · 단백질 · 체지방 어림 · 감량/증량 속도 · BMI 기준)가 어떤 식 · 자료에서 나오는지.
 * 화면 `/sources`(로그인 없이도 열린다) — 계산 숫자가 나오는 화면마다 `SourcesLink` 로 이어 둔다.
 * 엔진 식을 바꾸면 여기도 같이 고친다(`src/utils/projection.ts` · `bodyComp.ts` · `body.ts`).
 * 링크는 DOI · PubMed · 기관 원문 — 바뀌지 않는 주소만.
 */
export interface SourceRef {
  /** 논문 · 보고서 표기 */
  cite: string;
  url: string;
}

export interface SourceItem {
  /** 앱 안의 무엇 */
  what: string;
  /** 어떻게 계산하나(짧게) */
  how: string;
  refs: SourceRef[];
}

export const SOURCES: SourceItem[] = [
  {
    what: '기초대사량 · 하루 유지 칼로리',
    how: 'Mifflin-St Jeor 식으로 기초대사량을 구하고, 주 운동 일수에 따른 활동계수(1.375 · 1.55 · 1.725)를 곱합니다.',
    refs: [
      { cite: 'Mifflin MD, St Jeor ST, et al. Am J Clin Nutr. 1990;51(2):241-247.', url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/' },
      { cite: 'FAO/WHO/UNU. Human energy requirements. 2004.', url: 'https://www.fao.org/4/y5686e/y5686e00.htm' },
    ],
  },
  {
    what: '감량 속도 · 하루 목표 칼로리',
    how: '주에 체중의 0.5~1%를 넘지 않게 잡고, 체지방 1kg ≈ 7,700kcal로 하루 적자를 계산합니다. 하루 칼로리는 기초대사량 · 남 1,500 · 여 1,200kcal 아래로 내리지 않습니다.',
    refs: [
      { cite: 'Helms ER, Aragon AA, Fitschen PJ. J Int Soc Sports Nutr. 2014;11:20.', url: 'https://doi.org/10.1186/1550-2783-11-20' },
      { cite: 'Wishnofsky M. Am J Clin Nutr. 1958;6(5):542-546.', url: 'https://pubmed.ncbi.nlm.nih.gov/13594881/' },
      { cite: 'NHLBI. Clinical Guidelines on Overweight and Obesity in Adults. 1998.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK2003/' },
    ],
  },
  {
    what: '증량(린매스업) 속도',
    how: '근육이 붙는 속도는 운동 경력 · 성별에 따라 다르게, 근거 범위의 낮은 쪽에 보수계수 0.8을 곱해 잡습니다.',
    refs: [
      { cite: 'Iraki J, Fitschen P, Espinar S, Helms E. Sports. 2019;7(7):154.', url: 'https://pubmed.ncbi.nlm.nih.gov/31247944/' },
    ],
  },
  {
    what: '하루 단백질',
    how: '체중 1kg당 1.8g(감량 중 2.0g). 비만 범위의 체중은 BMI 27에 해당하는 체중까지만 셉니다.',
    refs: [
      { cite: 'Jäger R, et al. ISSN Position Stand: protein and exercise. J Int Soc Sports Nutr. 2017;14:20.', url: 'https://doi.org/10.1186/s12970-017-0177-8' },
    ],
  },
  {
    // 2026-12-29 이 몸 유지하기(app/project/keep.tsx)
    what: '몸을 지킬 때의 운동량',
    how: '20~35세는 16주 동안 늘린 근육이 운동량을 3분의 1로 줄인 뒤에도 32주 동안 지켜졌고, 60~75세는 지켜지지 않았습니다. 그래서 60세부터는 운동을 줄이라고 권하지 않습니다.',
    refs: [
      { cite: 'Bickel CS, Cross JM, Bamman MM. Exercise dosing to retain resistance training adaptations in young and older adults. Med Sci Sports Exerc 2011;43(7):1177-87.', url: 'https://pubmed.ncbi.nlm.nih.gov/21131862/' },
    ],
  },
  {
    // 2027-01-01 내 루틴 점검(app/routine/check.tsx · utils/planCheck.ts)
    what: '부위별 일주일 세트',
    how: '근육을 키울 때 부위마다 일주일 10세트쯤이 권장되고, 운동해 온 젊은 남성은 12~20세트가 가장 알맞았습니다. 그 사이에서 입문 8 · 중급 12 · 상급 16세트로 시작해 목표(늘리기 · 빼기 · 지키기), 60세 이상, 더 키우고 싶은 부위에 따라 더하고 뺍니다. 더하고 빼는 세트 수, 부위마다의 비율(등 · 하체는 더 많이, 팔 · 복근은 더 적게), 한 종목 2~5세트, 밀기와 당기기의 차이는 앱이 정한 기준입니다. 다른 부위 운동에서 함께 쓰는 근육은 절반으로 셉니다.',
    refs: [
      { cite: 'ACSM Position Stand: Resistance Training Prescription. Med Sci Sports Exerc. 2026;58(4):851-872.', url: 'https://doi.org/10.1249/MSS.0000000000003897' },
      { cite: 'Baz-Valle E, et al. J Hum Kinet. 2022;81:199-210.', url: 'https://doi.org/10.2478/hukin-2022-0017' },
      { cite: 'Schoenfeld BJ, Ogborn D, Krieger JW. J Sports Sci. 2017;35(11):1073-1082.', url: 'https://pubmed.ncbi.nlm.nih.gov/27433992/' },
      { cite: 'Pelland JC, et al. Sports Med. 2026;56(2):481-505.', url: 'https://doi.org/10.1007/s40279-025-02344-w' },
    ],
  },
  {
    what: '체지방률 어림',
    how: '인바디 값이 있으면 그 값, 허리둘레가 있으면 RFM 식, 키 · 체중만 있으면 Deurenberg 식으로 어림합니다. 측정이 아니라 식으로 구한 어림값입니다.',
    refs: [
      { cite: 'Woolcott OO, Bergman RN. Sci Rep. 2018;8:10980.', url: 'https://doi.org/10.1038/s41598-018-29362-1' },
      { cite: 'Deurenberg P, Weststrate JA, Seidell JC. Br J Nutr. 1991;65(2):105-114.', url: 'https://pubmed.ncbi.nlm.nih.gov/2043597/' },
    ],
  },
  {
    what: 'BMI 기준 · 감량 하한',
    how: '아시아인 기준(18.5 미만 저체중 · 23 이상 과체중 경계 · 25 이상 과체중)을 씁니다. 감량 계획은 BMI 20 아래로 잡지 않습니다.',
    refs: [
      { cite: 'WHO Expert Consultation. Lancet. 2004;363(9403):157-163.', url: 'https://doi.org/10.1016/S0140-6736(03)15268-3' },
    ],
  },
  {
    // 2026-12-19 — 사진으로 기록이 공식 음식표(functions/data/foodDb.json.gz)로 계산한다. 자료 이용 조건: 출처 표시
    what: '음식 사진 칼로리 · 단백질',
    how: '사진 속 음식 이름을 식품의약품안전처 식품영양성분 데이터베이스(음식 · 가공식품 · 원재료성 식품)에서 찾아 100g당 값으로 계산합니다. 표에 없는 음식은 AI 어림값이며 화면에 따로 표시합니다.',
    refs: [
      { cite: '식품의약품안전처. 식품영양성분 데이터베이스.', url: 'https://various.foodsafetykorea.go.kr/nutrient/' },
    ],
  },
  {
    // 2026-12-25 심사 점검 — 골라 담기(app/eat.tsx · src/data/eatGuide.json) · 추정치 음식(src/utils/moreFoods.ts) · 상표(Apple 5.2.1)
    what: '브랜드 메뉴 · 추정치',
    how: '브랜드가 공개한 영양성분표의 값을 씁니다. 편의점 도시락 · 닭가슴살처럼 포장해 파는 것은 포장에 적힌 값(식약처 가공식품 자료)입니다. 공개하지 않는 메뉴와 표에 없는 음식은 식약처 · 농촌진흥청 자료에 있는 같은 종류 음식의 값과 보통 1인분 무게로 추정하고, 화면에 추정치라고 적습니다. 브랜드 · 상품 이름은 각 회사의 상표이고 메뉴를 알아볼 수 있게 적은 것입니다. 그 회사들이 이 앱을 만들거나 보증하지 않습니다.',
    refs: [
      { cite: '식품의약품안전처. 식품영양성분 데이터베이스.', url: 'https://various.foodsafetykorea.go.kr/nutrient/' },
      { cite: '농촌진흥청 국립농업과학원. 국가표준식품성분표 10개정판.', url: 'https://koreanfood.rda.go.kr' },
    ],
  },
  {
    // 2026-12-25 — 바코드로 담기(app/barcode.tsx · functions/src/barcode.ts)
    what: '바코드 상품',
    how: '바코드 번호로 식품안전나라의 상품 정보를 찾고, 값은 식품의약품안전처 가공식품 영양성분을 씁니다. 값이 없는 상품은 포장지의 숫자를 직접 적습니다.',
    refs: [
      { cite: '식품의약품안전처. 식품안전나라.', url: 'https://www.foodsafetykorea.go.kr' },
    ],
  },
  {
    // 2026-12-25 — 영양 상세 화면(app/nutrition.tsx). 기준 값은 src/utils/kdri.ts
    what: '비타민 · 무기질 하루 기준',
    how: '보건복지부 2025 한국인 영양소 섭취기준의 성별 · 나이 값과 견줍니다. 음식 값은 식약처 · 농촌진흥청 공식 자료이고, 비타민 · 무기질을 표시하지 않는 브랜드 메뉴는 같은 종류 음식의 열량당 함량으로 어림합니다. 정보가 없는 음식은 0으로 치지 않고 빼고 셉니다.',
    refs: [
      { cite: '보건복지부 · 한국영양학회. 2025 한국인 영양소 섭취기준.', url: 'https://www.mohw.go.kr/board.es?mid=a10411010200&bid=0019&tag=&act=view&list_no=1488446' },
      { cite: '농촌진흥청 국립농업과학원. 국가표준식품성분표 10개정판.', url: 'https://koreanfood.rda.go.kr' },
    ],
  },
  {
    // 2026-12-25 — 골라 담기의 부대 식단(functions/src/mess.ts). 이용허락 '제한 없음 · 제0유형' 부대만
    what: '부대 식단 열량',
    how: '국방부가 공개한 부대별 식단의 메뉴별 열량을 그대로 씁니다. 단백질 · 나트륨 등은 식단에 없어, 식약처 표에 있는 같은 음식의 열량당 함량으로 추정합니다.',
    refs: [
      { cite: '국방부. 부대별 식단정보(국방 공개 데이터).', url: 'https://opendata.mnd.go.kr' },
    ],
  },
];
