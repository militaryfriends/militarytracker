/**
 * 골라 담기(app/eat.tsx)의 한 칸 검색(12/25) — 분류를 고르지 않고 이름만 치면 바로 나온다.
 *
 * 대표: "그 많은 분류를 언제 선택해. 그냥 검색하면 바로 브랜드명이나 그 안의 메뉴들이 쭉 나오고, 스크롤해서 찾아 선택되게."
 *  · 브랜드 이름을 치면 그 브랜드의 메뉴 전체('맥도날드') — 뒤에 이어 적으면 그 안에서 좁힌다('맥도날드 콜라').
 *  · 줄임말도 브랜드로 읽는다('맥날' · '스벅' · '엽떡').
 *  · 음식 이름을 치면 음식 · 재료, 그다음 모든 브랜드의 메뉴.
 * 글자를 맞추는 규칙(띄어쓰기 · 다르게 적는 말)은 foodFind.ts 의 findKey 를 그대로 쓴다.
 */
import { findKey } from './foodFind';

export interface EatIndexRow<T = unknown> {
  /** 브랜드 이름 — 재료 · 식당 메뉴는 빈 글자 */
  prefix: string;
  it: T;
  /** 찾기 열쇠(브랜드 + 이름) */
  nk: string;
  /** 이름만의 열쇠 */
  name: string;
  /** 같은 음식의 다른 이름들('|' 로) — 통째로 같으면 그 음식, 일부만 맞으면 맨 뒤('치킨'에 '치킨케밥'의 케밥이 맨 앞에 오지 않게) */
  alt?: string;
  /** 소스 · 추가 토핑 — 찾은 줄의 맨 뒤로 보낸다('버거'에 '버거패티'가 맨 앞에 오지 않게) */
  low?: boolean;
}

/** 흔히 부르는 줄임말 · 영어 이름 → 표의 브랜드 이름. 표에 없는 브랜드면 쓰이지 않는다 */
export const BRAND_ALIAS: Record<string, string[]> = {
  맥도날드: ['맥날', '맥도널드', 'mcdonald', 'mcdonalds'], // i18n-skip
  버거킹: ['버킹', 'burgerking'], // i18n-skip
  맘스터치: ['맘터', '맘스'], // i18n-skip
  롯데리아: ['롯리', '롯데버거'], // i18n-skip
  KFC: ['케이에프씨', '켄터키'], // i18n-skip
  노브랜드버거: ['노브랜드', '노버'], // i18n-skip
  서브웨이: ['써브웨이', '섭웨이', 'subway'], // i18n-skip
  스타벅스: ['스벅', '스타벅', 'starbucks'], // i18n-skip
  투썸플레이스: ['투썸', 'twosome'], // i18n-skip
  메가MGC커피: ['메가커피', '메가'], // i18n-skip
  컴포즈커피: ['컴포즈'], // i18n-skip
  이디야: ['이디야커피', '이댜'], // i18n-skip
  빽다방: ['백다방'], // i18n-skip
  파리바게뜨: ['파바', '파리바게트', '빠바'], // i18n-skip
  뚜레쥬르: ['뚜쥬', '뚜레주르'], // i18n-skip
  배스킨라빈스: ['배라', '베라', '베스킨라빈스', '배스킨'], // i18n-skip
  던킨: ['던킨도너츠', '던킨도넛'], // i18n-skip
  비비큐: ['비비큐치킨'], // i18n-skip
  BHC: ['비에이치씨', 'bhc치킨'], // i18n-skip
  교촌치킨: ['교촌'], // i18n-skip
  굽네치킨: ['굽네'], // i18n-skip
  네네치킨: ['네네'], // i18n-skip
  호식이두마리치킨: ['호식이'], // i18n-skip
  한솥도시락: ['한솥'], // i18n-skip
  본죽: ['본죽비빔밥', '본죽앤비빔밥', '본죽&비빔밥'], // i18n-skip
  본도시락: ['본도시락'], // i18n-skip
  이삭토스트: ['이삭'], // i18n-skip
  엽기떡볶이: ['엽떡', '동대문엽기떡볶이'], // i18n-skip
  신전떡볶이: ['신전'], // i18n-skip
  명랑핫도그: ['명랑', '명랑시대'], // i18n-skip
  봉구스밥버거: ['봉구스'], // i18n-skip
  바르다김선생: ['김선생', '바르다'], // i18n-skip
  원할머니보쌈: ['원할머니', '원할머니보쌈족발'], // i18n-skip
  처갓집양념치킨: ['처갓집', '처갓집치킨'], // i18n-skip
  '60계치킨': ['60계', '육십계', '육십계치킨'], // i18n-skip
  푸라닭: ['푸라닭치킨', '프라닭'], // i18n-skip
  에그드랍: ['에그드롭', 'eggdrop'], // i18n-skip
  슬로우캘리: ['슬로캘리', '슬로우칼리'], // i18n-skip
  고봉민김밥: ['고봉민', '고봉김밥', '고봉민김밥인'], // i18n-skip
  얌샘김밥: ['얌샘'], // i18n-skip
  죠스떡볶이: ['죠스', '조스떡볶이'], // i18n-skip
  청년다방: ['청다'], // i18n-skip
  새마을식당: ['새마을'], // i18n-skip
  홍콩반점: ['홍반', '홍콩반점0410'], // i18n-skip
  페리카나: ['페리카나치킨'], // i18n-skip
  노랑통닭: ['노랑', '노랑치킨'], // i18n-skip
  바른치킨: ['바른'], // i18n-skip
  파파이스: ['파파이', 'popeyes'], // i18n-skip
  설빙: ['설빙빙수', 'sulbing'], // i18n-skip
  도미노피자: ['도미노'], // i18n-skip
  피자헛: ['피자핫', 'pizzahut'], // i18n-skip
  파파존스: ['파파존스피자', 'papajohns'], // i18n-skip
  미스터피자: ['미피'], // i18n-skip
  크리스피크림도넛: ['크리스피크림', '크리스피'], // i18n-skip
  커피빈: ['coffeebean'], // i18n-skip
  할리스: ['할리스커피', 'hollys'], // i18n-skip
  엔제리너스: ['엔젤리너스', '엔제리너스커피', 'angelinus'], // i18n-skip
  매머드익스프레스: ['매머드', '매머드커피', '메머드', '메머드커피'], // i18n-skip
  더벤티: ['theventi'], // i18n-skip
  파스쿠찌: ['파스쿠치', 'pascucci'], // i18n-skip
  탐앤탐스: ['탐탐', '탐앤탐스커피', 'tomntoms'], // i18n-skip
  공차: ['gongcha'], // i18n-skip
  프랭크버거: ['frankburger'], // i18n-skip
  자담치킨: ['자담'], // i18n-skip
  멕시카나: ['멕시카나치킨'], // i18n-skip
  피자알볼로: ['알볼로', '알볼로피자'], // i18n-skip
  피자나라치킨공주: ['피나치공'], // i18n-skip
  빽보이피자: ['빽보이', '백보이피자'], // i18n-skip
  반올림피자: ['반올림피자샵'], // i18n-skip
  요거트아이스크림의정석: ['요아정', '요아정아이스크림'], // i18n-skip
  // 편의점 · 닭가슴살(12/25)
  CU: ['씨유'], // i18n-skip
  GS25: ['지에스', '지에스25', 'gs편의점'], // i18n-skip
  세븐일레븐: ['7일레븐', '7eleven', '7-eleven', 'seveneleven'], // i18n-skip
  이마트24: ['이마트이십사', 'emart24'], // i18n-skip
  하림: ['harim'], // i18n-skip
  허닭: ['허닥'], // i18n-skip
  맛있닭: ['맛있닥'], // i18n-skip
  한끼통살: ['한끼통살닭가슴살'], // i18n-skip — 상품 이름이 '갈릭맛'처럼 맛뿐이라 '한끼통살 닭가슴살 갈릭맛'도 받는다
  잇메이트: ['eatmate'], // i18n-skip
  바르닭: ['바르닥'], // i18n-skip
  랭커: ['ranker'], // i18n-skip
  햇살닭: ['햇살닥'], // i18n-skip
  미트리: ['meatree'], // i18n-skip
  // 새로 넣은 가게(12/25)
  포케올데이: ['포케올', 'pokeallday'], // i18n-skip
  쉐이크쉑: ['쉑쉑', '쉑쉑버거', 'shakeshack'], // i18n-skip
  파이브가이즈: ['파이브가이스', '5가이즈', 'fiveguys'], // i18n-skip
  폴바셋: ['폴바셋커피', 'paulbassett'], // i18n-skip
  아웃백: ['아웃백스테이크하우스', '아웃백스테이크', 'outback'], // i18n-skip
  김밥천국: ['김천', '정다믄김밥천국'], // i18n-skip
  두찜: ['두마리찜닭'], // i18n-skip
  지코바: ['지코바치킨', '지코바양념치킨'], // i18n-skip
  깐부치킨: ['깐부'], // i18n-skip
  또래오래: ['또래오래치킨'], // i18n-skip
  땅땅치킨: ['땅땅'], // i18n-skip
  훌랄라참숯치킨: ['훌랄라', '훌랄라치킨'], // i18n-skip
  탕화쿵푸마라탕: ['탕화쿵푸', '탕화'], // i18n-skip
  명륜진사갈비: ['명륜진사'], // i18n-skip
  큰맘할매순대국: ['큰맘할매'], // i18n-skip — '큰맘'은 넣지 않는다('큰맘 먹고 치킨')
};

/** 여러 브랜드를 한꺼번에 부르는 말 — 그 브랜드들을 나란히 보이고, 이어 적으면('편의점 도시락') 그 안에서만 찾는다 */
export const BRAND_GROUP: Record<string, string[]> = {
  편의점: ['CU', 'GS25', '세븐일레븐', '이마트24'], // i18n-skip
};

/** 음식 이름인데 그것을 주로 파는 브랜드가 여럿인 말 — 음식 · 메뉴는 그대로 찾고, 그 말만 쳤을 때 브랜드들을 위에 나란히 보인다 */
export const BRAND_OF_FOOD: Record<string, string[]> = {
  닭가슴살: ['하림', '허닭', '맛있닭', '한끼통살', '잇메이트', '바르닭', '랭커', '햇살닭', '미트리'], // i18n-skip
};

/** 처음 화면에 먼저 보일 브랜드 — 매장이 많아 자주 찾을 곳부터, 운동하는 사람이 자주 가는 편의점 · 샐러드 · 닭가슴살을 앞에(표에 없는 이름은 건너뛴다) */
export const BRAND_FIRST: string[] = [
  'CU', 'GS25', '세븐일레븐', '이마트24', '맥도날드', '버거킹', '맘스터치', '롯데리아', '서브웨이', '샐러디', '한솥도시락', // i18n-skip
  '하림', '교촌치킨', '스타벅스', // i18n-skip — 여기까지 14곳이 접힌 화면에 보인다(eat.tsx BRAND_SHOW)
  '포케올데이', '허닭', '맛있닭', '한끼통살', '비비큐', 'BHC', '굽네치킨', '이삭토스트', '본죽', '김밥천국', '김가네', '엽기떡볶이', // i18n-skip
  '메가MGC커피', '컴포즈커피', '투썸플레이스', '이디야', '빽다방', '파리바게뜨', '뚜레쥬르', '배스킨라빈스', '도미노피자', // i18n-skip
  '노브랜드버거', 'KFC', '쉐이크쉑', '네네치킨', '지코바', '신전떡볶이', '명랑핫도그', '탕화쿵푸마라탕', '두찜', '명륜진사갈비', '아웃백', // i18n-skip
];

/** 브랜드 순서 — 자주 찾을 곳 먼저, 나머지는 가나다순 */
export function orderBrands<B extends { n: string }>(brands: B[]): B[] {
  const at = new Map(BRAND_FIRST.map((n, i) => [n, i]));
  return [...brands].sort((a, b) => (at.get(a.n) ?? 999) - (at.get(b.n) ?? 999) || a.n.localeCompare(b.n, 'ko'));
}

export interface BrandKeys { n: string; keys: string[] }

export function brandKeys(names: string[]): BrandKeys[] {
  return names.map((n) => ({ n, keys: [...new Set([n, ...(BRAND_ALIAS[n] ?? [])].map(findKey))].filter((k) => k.length >= 2) }));
}

/** 찾는 글자의 앞부분이 브랜드 이름인가 — 가장 길게 맞는 브랜드와, 그 뒤에 남은 글자 */
export function splitBrand(brands: BrandKeys[], query: string): { brand: string; rest: string; len: number } | null {
  const k = findKey(query);
  const latin = /^[a-z]+/i.exec(query.trim())?.[0].toLowerCase();
  let best: { brand: string; rest: string; len: number } | null = null;
  for (const b of brands) {
    for (const key of b.keys) {
      if (key.length < 3 && latin && latin !== key) continue; // 두 글자 영문 이름('CU')은 낱말째 맞을 때만 — 'cup' · 'curry'는 CU 가 아니다
      if (k.startsWith(key) && (!best || key.length > best.len)) best = { brand: b.n, rest: k.slice(key.length), len: key.length };
    }
  }
  return best;
}

/** 이름이 맞는 정도 — 0 똑같다 · 1 그 말로 시작한다 · 2 들어 있다 · 3 안 맞는다 */
function tierOf(name: string, k: string, words: string[], nk: string): number {
  if (name === k) return 0;
  if (name.startsWith(k)) return 1;
  if (name.includes(k)) return 2;
  // 띄어 쓴 낱말 — 전부 들어 있고, 적어도 하나는 (브랜드가 아니라) 이름에 있어야 한다
  return words.length > 1 && words.every((w) => nk.includes(w)) && words.some((w) => name.includes(w)) ? 2 : 3;
}

function ranked<R extends EatIndexRow>(rows: R[], k: string, words: string[], limit: number): R[] {
  const out: R[][] = [[], [], [], []];
  for (const r of rows) {
    // 재료는 번역된 이름으로도 찾는다(nk 가 '달걀|egg')
    const alt = r.prefix === '' && r.nk.includes('|') ? Math.min(...r.nk.split('|').map((x) => tierOf(x, k, words, r.nk))) : 3;
    const tier = Math.min(tierOf(r.name, k, words, r.nk), alt);
    if (tier === 3 && r.alt) {
      const names = r.alt.split('|');
      if (names.includes(k)) out[0].push(r);
      else if (names.some((x) => x.includes(k))) out[3].push(r);
      continue;
    }
    if (tier < 3) out[tier > 0 && r.low ? 3 : tier].push(r); // 소스 · 추가 토핑은 이름이 똑같지 않으면 맨 뒤
  }
  // 같은 단계 안에서는 이름이 짧은 것 먼저('와퍼' 다음 '와퍼주니어' …) — 길이가 같으면 원래 순서
  for (const g of out) g.sort((a, b) => a.name.length - b.name.length);
  return out.flat().slice(0, limit);
}

/** 통째로 친 말 → 표에 있는 이름(12/25) — '공기밥' · '햇반' · '아아'가 전부 0건이거나 엉뚱한 메뉴였다 */
const WHOLE: Record<string, string> = {
  공기밥: '쌀밥', 공깃밥: '쌀밥', 흰밥: '쌀밥', 흰쌀밥: '쌀밥', 햇반: '즉석밥', 닭찌: '닭가슴살', // i18n-skip
  아아: '아이스 아메리카노', 뜨아: '아메리카노', 제콜: '제로콜라', 콜라제로: '제로콜라', // i18n-skip
};
/** 이름 끝의 양 말('닭가슴살 100g' · '계란 2개' · '밥 한 공기') — 떼고 찾는다. 적은 양대로의 값은 음식표(useWideFood)가 준다 */
const QTY_TAIL = /\s*(?:\d+(?:[.,]\d+)?|한|두|세|네|반)\s*(?:g|그램|그람|kg|ml|개|알|장|쪽|줄|인분|공기|그릇|접시|잔|컵|병|캔|팩|봉지|봉|조각|스쿱|마리|판|토막|큰술|숟갈)$/i; // i18n-skip
/** '빅맥 세트' — 버거 세트는 표에 버거 · 사이드 · 음료가 따로 있다 */
const SET_TAIL = /\s*(?:세트|셋트)(?:\s*메뉴)?$/; // i18n-skip

/** 찾는 말에 양이 붙어 있나 — 그러면 뗀 이름, 아니면 null */
export function bareOfQty(query: string): string | null {
  const q = query.trim();
  const b = q.replace(QTY_TAIL, '').trim();
  return b !== q && findKey(b).length >= 1 ? b : null;
}

export interface EatFound<R> {
  /** '세트'를 떼고 찾았다 — 세트 값이 아니라 버거 값이라, 하나씩 담으라고 알려 준다 */
  set?: boolean;
  /** 메뉴를 통째로 펼칠 브랜드 — 없으면 null */
  brand: string | null;
  /** 그 브랜드의 메뉴(나머지 글자로 좁힌 것 · 표 순서) */
  brandMenus: R[];
  /** 이름이 맞는 다른 브랜드 — 누르면 그 브랜드로 */
  brands: string[];
  /** 재료 · 식당 메뉴 */
  foods: R[];
  /** 다른 브랜드들의 메뉴 */
  menus: R[];
}

const EMPTY = { brand: null, brandMenus: [], brands: [], foods: [], menus: [] };

/** 한 칸 검색 — index 는 재료 · 식당 메뉴(prefix '') 와 브랜드 메뉴를 한데 담은 것(브랜드는 orderBrands 순서로) */
export function searchEat<R extends EatIndexRow>(index: R[], brands: BrandKeys[], query: string, limit = { foods: 60, menus: 200 }): EatFound<R> {
  const said = WHOLE[findKey(query)] ?? query.trim();
  const first = searchOnce(index, brands, said, limit);
  // 친 말 그대로의 이름이 있으면 그것이 답이다
  const k = findKey(said);
  const rows = [...first.brandMenus, ...first.foods, ...first.menus];
  if (rows.some((r) => r.name === k || r.nk === k || r.alt?.split('|').includes(k))) return first;
  const qty = bareOfQty(said);
  if (qty) {
    const r = searchOnce(index, brands, WHOLE[findKey(qty)] ?? qty, limit);
    if (r.brandMenus.length + r.foods.length + r.menus.length > 0) return r;
  }
  const one = said.replace(SET_TAIL, '').trim();
  if (one !== said && findKey(one).length >= 2 && (rows.length === 0 || /버거|와퍼|맥/.test(one))) { // i18n-skip — 메뉴 이름에서 찾는 말
    const r = searchOnce(index, brands, one, limit);
    if (r.brandMenus.length + r.foods.length + r.menus.length > 0) return { ...r, set: true };
  }
  return first;
}

const FOOD_WORD = new Set(['치킨', '통닭', '피자', '버거', '햄버거', '커피', '김밥', '떡볶이', '샌드위치', '토스트', '핫도그', '도넛', '샐러드', '국밥', '보쌈', '족발', '만두', '라면', '우동', '돈가스', '파스타', '초밥', '빙수', '밥버거', '도시락', '아이스크림', '요거트', '베이글', '커리', '카레', '포케', '쉐이크', '파이', '미트'].map(findKey)); // i18n-skip — 찾는 말

function searchOnce<R extends EatIndexRow>(index: R[], brands: BrandKeys[], query: string, limit: { foods: number; menus: number }): EatFound<R> {
  const k = findKey(query);
  if (!k) return EMPTY;
  const words = query.trim().split(/\s+/).map(findKey).filter(Boolean);
  // 한 글자('밥' · '김' · '죽')는 재료 · 식당 메뉴에서만 — 브랜드 메뉴까지 찾으면 수천 줄이 된다
  if (k.length < 2) {
    if (!/[가-힣]/.test(k)) return EMPTY;
    const foods = ranked(index.filter((r) => r.prefix === ''), k, words, limit.foods);
    return { ...EMPTY, brands: brands.filter((b) => b.keys.some((x) => x.startsWith(k))).map((b) => b.n), foods };
  }

  // '편의점' — 어느 한 곳이 아니라 네 곳 전부다. 이어 적은 말은 그 네 곳에서 찾고, 거기 없으면('편의점 콜라') 그 말만으로 찾는다
  const group = Object.keys(BRAND_GROUP).find((w) => k.startsWith(findKey(w)));
  if (group) {
    const names = BRAND_GROUP[group].filter((n) => brands.some((b) => b.n === n));
    const rest = query.trim().replace(new RegExp(`^${[...group].join('\\s*')}\\s*`), '');
    if (names.length && !findKey(rest)) return { ...EMPTY, brands: names };
    const menus = ranked(index.filter((r) => names.includes(r.prefix)), findKey(rest), rest.split(/\s+/).map(findKey).filter(Boolean), limit.menus);
    return menus.length > 0 ? { ...EMPTY, brands: names, menus } : searchOnce(index, brands, rest, limit);
  }

  let brand: string | null = null;
  let brandMenus: R[] = [];
  const hit = splitBrand(brands, query);
  if (hit) {
    const own = index.filter((r) => r.prefix === hit.brand);
    // 나머지 글자 — 통째로, 또는 띄어 쓴 낱말마다('맥도날드 콜라 라지'). 앞에서부터 브랜드 이름만큼 뗀다.
    // 붙여 읽으며 글자가 바뀐 말('메가 커피' → '메가mgc커피')은 길이로 뗄 수 없어, 나머지에 그대로 든 낱말만 쓴다
    let cut = hit.len;
    const restWords = words.join('') !== k ? words.filter((w) => hit.rest.includes(w)) : words.flatMap((w) => {
      const gone = Math.min(cut, w.length);
      cut -= gone;
      return w.length > gone ? [w.slice(gone)] : [];
    });
    const list = !hit.rest ? own
      : own.filter((r) => r.name.includes(hit.rest) || (restWords.length > 0 && restWords.every((w) => r.name.includes(w))));
    // '달콤바삭치즈볼'처럼 브랜드 이름으로 시작할 뿐인 말 — 그 브랜드에 맞는 메뉴가 없으면 브랜드로 읽지 않는다
    if (list.length > 0) { brand = hit.brand; brandMenus = list; }
  }
  // 이름을 덜 적었다('맥도' · '스타벅') — 그렇게 시작하는 브랜드가 하나뿐이면 그 브랜드로 본다
  const starting = brands.filter((b) => b.keys.some((x) => x.startsWith(k)));
  // '치킨'은 치킨플러스를 덜 적은 말이 아니다 — 음식 이름이면 모든 브랜드에서 찾는다(12/25)
  if (!brand && starting.length === 1 && !FOOD_WORD.has(k)) {
    brand = starting[0].n;
    brandMenus = index.filter((r) => r.prefix === brand);
  }
  // 두 글자 영문은 이름 가운데에 든 것까지 보이지 않는다 — 'cu'에 파스쿠찌(pascucci)가 먼저 떴다
  const containing = /^[a-z]{2}$/.test(k) ? [] : brands.filter((b) => !starting.includes(b) && b.keys.some((x) => x.includes(k)));
  const others = index.filter((r) => r.prefix !== '' && r.prefix !== brand);
  const sellers = Object.keys(BRAND_OF_FOOD).find((w) => findKey(w) === k);
  return {
    brand, brandMenus,
    brands: sellers ? BRAND_OF_FOOD[sellers].filter((n) => brands.some((b) => b.n === n)) : [...starting, ...containing].map((b) => b.n).filter((n) => n !== brand),
    foods: ranked(index.filter((r) => r.prefix === ''), k, words, limit.foods),
    menus: ranked(others, k, words, limit.menus),
  };
}
