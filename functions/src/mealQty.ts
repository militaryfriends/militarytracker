/**
 * 글로 기록 — 한 줄에서 음식 이름과 양 말을 가려 읽는다(2026-12-24, AI 없음).
 *
 * 여기는 글자만 본다. kcal · 단백질 숫자는 정하지 않는다(그건 photoMeal.ts 가 음식표로 계산).
 *  - cleanLine: 그림말 · ㅋㅋ · 괄호 · 문장부호 · "먹었어요" 같은 말을 뗀다
 *  - parseQty: 양 말 후보들("2공기" · "한 잔" · "200G" · "0.5L" · "2~3개" · "x2" · "곱빼기" · "반" · 앞에 온 수량)
 *  - 작은 표 셋: 단위 1 의 무게(UNIT_TABLE) · 기본 양(SMALL_DEFAULT) · 다른 이름(ALIAS · TYPO · BRAND_ALIAS)
 *
 * 음식표(functions/data/foodDb.json.gz)는 스크립트로 다시 만들어지는 파일이라 손대지 않는다.
 * 이 파일의 표는 그 위에 얹는 작은 표다 — 음식표를 다시 만들어도 지워지지 않는다.
 * 무게 값의 근거는 줄마다 src 에 적는다. 표에 없는 음식의 kcal 은 여기서 지어내지 않는다.
 */

export interface Qty {
  /** 양 숫자 — 범위(2~3)는 가운데 값, 분수(1/2)는 나눈 값 */
  num?: number;
  /** 'g' · 'ml' 이면 num 이 그 무게 · 부피. 그 밖에는 단위 말의 대표 표기('공기' · '잔' …). 없으면 숫자만 적은 것 */
  unit?: string;
  /** 곱하기 — x2 · 2배 · 곱빼기 · 반 */
  mult?: number;
  /** 어림 말(약 · 정도 · 2~3 · 조금)이 붙었다 */
  rough?: boolean;
  /** 숫자를 아라비아 숫자로 적었다(한 · 두 가 아니라) */
  digits?: boolean;
}

export interface QtyCand {
  name: string;
  qty: Qty;
  /** 이름과 한글 수(한 · 두)를 붙여 썼다("김밥한줄") — 이름이 표에 그대로 있을 때만 믿는다 */
  glued?: boolean;
}

const DIG = '\\d+(?:\\.\\d+)?';
/** 단위 앞에 오는 한글 수 */
const KO: [string, number][] = [
  ['한두', 1.5], ['두세', 2.5], ['서너', 3.5], ['두어', 2], ['다섯', 5], ['여섯', 6], ['일곱', 7], ['여덟', 8], ['아홉', 9],
  ['한', 1], ['두', 2], ['세', 3], ['네', 4], ['열', 10], ['반', 0.5],
];
/** 단위 없이 끝에 오는 한글 수("계란 하나") */
const KO_ALONE: [string, number][] = [['하나', 1], ['둘', 2], ['셋', 3], ['넷', 4], ['다섯', 5], ['여섯', 6], ['일곱', 7], ['여덟', 8], ['아홉', 9], ['열', 10]];
const KO_RE = KO.map(([k]) => k).join('|');
const NUM = `${DIG}\\s*[~\\-–]\\s*${DIG}|${DIG}\\s*/\\s*${DIG}|${DIG}|${KO_RE}`;

/** 무게 말 → g 배수 */
const WEIGHT: Record<string, number> = {
  g: 1, gr: 1, gram: 1, grams: 1, 그램: 1, 그람: 1, 그람수: 1,
  kg: 1000, 킬로그램: 1000, 킬로: 1000, 키로그램: 1000, 키로: 1000,
  // 고기 1근 600g(계량법 이전부터 쓰는 관용 단위 — 채소 1근 375g 과 다르다. 여기서는 고기 기준으로만 쓴다)
  근: 600,
};
/** 부피 말 → ml 배수 */
const VOLUME: Record<string, number> = {
  ml: 1, 미리리터: 1, 밀리리터: 1, 미리: 1, 밀리: 1, cc: 1, 씨씨: 1,
  l: 1000, 리터: 1000,
};
/** 세는 말 → 대표 표기 */
const COUNT: Record<string, string> = {
  개: '개', 알: '알', 마리: '마리', 판: '판', 덩이: '덩이', 덩어리: '덩이', 피스: '피스', 모: '모', 쪽: '쪽',
  조각: '조각', 줄: '줄', 장: '장', 스쿱: '스쿱',
  큰술: '큰술', 숟가락: '큰술', 숟갈: '큰술', 스푼: '큰술', 테이블스푼: '큰술', 작은술: '작은술', 티스푼: '작은술',
  공기: '공기', 그릇: '그릇', 인분: '인분', 접시: '접시', 사발: '그릇', 대접: '그릇',
  잔: '잔', 컵: '컵', 캔: '캔', 병: '병', 팩: '팩', 봉지: '봉지', 봉: '봉지', 통: '통', 박스: '박스', 상자: '박스',
  토막: '토막', 줌: '줌', 입: '입', 점: '점', 꼬치: '꼬치',
};
const byLen = (a: string, b: string) => b.length - a.length;
const W_RE = [...Object.keys(WEIGHT), ...Object.keys(VOLUME)].sort(byLen).join('|');
const C_RE = Object.keys(COUNT).sort(byLen).join('|');
const UNIT_RE = [...Object.keys(WEIGHT), ...Object.keys(VOLUME), ...Object.keys(COUNT)].sort(byLen).join('|');

/**
 * 사용자 글을 열쇠로 표를 볼 때 — 객체에 원래 있는 이름(constructor · toString · __proto__)을 표의 값으로 읽지 않는다.
 * 12/24 2차: 'constructor' 한 줄에 요청 전체가 TypeError 로 죽었다.
 */
export function own<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

function numOf(t: string): { num: number; rough: boolean; digits: boolean } | null {
  const s = t.replace(/\s+/g, '');
  let m = /^(\d+(?:\.\d+)?)[~\-–](\d+(?:\.\d+)?)$/.exec(s);
  if (m) return { num: (Number(m[1]) + Number(m[2])) / 2, rough: true, digits: true };
  m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  if (m) return Number(m[2]) > 0 ? { num: Number(m[1]) / Number(m[2]), rough: false, digits: true } : null;
  if (/^\d/.test(s)) return { num: Number(s), rough: false, digits: true };
  const k = KO.find(([w]) => w === s);
  return k ? { num: k[1], rough: /^(한두|두세|서너|두어)$/.test(k[0]), digits: false } : null;
}

function unitOf(t: string): { unit: string; times: number } | null {
  const u = t.toLowerCase();
  const w = own(WEIGHT, u);
  if (w !== undefined) return { unit: 'g', times: w };
  const v = own(VOLUME, u);
  if (v !== undefined) return { unit: 'ml', times: v };
  const c = own(COUNT, u);
  if (c !== undefined) return { unit: c, times: 1 };
  return null;
}

/** 줄 끝의 "먹었어요 · 마심 · 시켜먹음" — 음식 이름에 없는 말이라 늘 뗀다 */
const ATE_END = /\s*(?:(?:시켜|해|말아|비벼|찍어|싸|구워|끓여|데워|사|같이|다)\s?)?(?:먹음|먹었[가-힣]{0,4}|먹고|마심|마셨[가-힣]{0,4})$/;

/**
 * 한 줄을 다듬는다 — 표 찾기에 걸리는 꾸밈만 뗀다(이름 글자는 건드리지 않는다).
 * 그림말 · 낱자모(ㅋㅋ ㅠㅠ) · 괄호 · 앞뒤 문장부호 · 목록 번호 · 끝의 "먹음 · 먹었어요".
 */
export function cleanLine(raw: string): string {
  let s = String(raw ?? '')
    .replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, ' ')
    .normalize('NFKC')
    .replace(/[\u200b-\u200d\ufe0f]/g, '')
    .replace(/[\p{Extended_Pictographic}\p{So}]/gu, ' ')
    .replace(/[()[\]{}<>「」『』【】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^[\s.!?~…,;:'"`^*_=|\\•·▪■◦\-]+/, '').replace(/[\s.!?~…,;:'"`^*_=|\\\-]+$/, '');
  s = s.replace(/^\d{1,2}[.)]\s+/, '');
  for (let i = 0; i < 2; i++) {
    const t = s.replace(ATE_END, '').replace(/[\s.!?~…,;:]+$/, '');
    if (!t || t === s) break;
    s = t;
  }
  return s.trim();
}

// '약 · 대략'은 앞이 띄어 있거나 줄 처음일 때만 어림 말이다 — "곤약 200g" 의 '약'을 떼면 이름이 '곤'이 된다(12/24 2차)
const RE_TAIL = new RegExp(`^(.*?)(\\s*)(?:(?<![^\\s])(?:약|대략)\\s*)?(${NUM})\\s*(${UNIT_RE})(?:\\s*(반))?(?:씩)?$`, 'i');
/** 무게 + 개수("닭가슴살 100g 2개" · "우유 200ml 2잔" · "삼겹살 200g 2인분") — 무게 × 개수 */
const RE_WC = new RegExp(`^(.*?)\\s*(${DIG})\\s*(${W_RE})\\s*(?:짜리|씩)?\\s*(${NUM})\\s*(${C_RE})$`, 'i');
/** 개수 + 무게("밥 1공기(210g)" — 괄호는 cleanLine 이 푼다) — 뒤에 적은 무게가 먹은 양 */
const RE_CW = new RegExp(`^(.*?)\\s*(${NUM})\\s*(${C_RE})\\s*(${DIG})\\s*(${W_RE})$`, 'i');
const RE_LEAD = new RegExp(`^(?:(?:약|대략)\\s*)?(${NUM})\\s*(${UNIT_RE})(?:\\s*(반))?(?:의|짜리)?\\s+(\\S.*)$`, 'i');
const RE_MULT = new RegExp(`^(.*\\S)\\s*(?:[x×*]\\s*(${DIG})|(${DIG}|${KO_RE})\\s*배|(곱빼기|곱배기))$`, 'i');
const RE_ROUGH = /^(.*\S)\s*(정도|쯤|가량|남짓)$/;
const RE_VAGUE = /^(.*\S)\s+(조금|조금만|약간|살짝|많이|좀)$/;
const RE_HALF = /^(.*\S)\s+(반|절반)$/;
const RE_ALONE = new RegExp(`^(.*?)(\\s*)(${KO_ALONE.map(([k]) => k).join('|')})$`);
const RE_BARE = new RegExp(`^(.*?)(\\s*)(${DIG})$`);

function qtyFrom(numText: string, unitText: string, half: string | undefined): Qty | null {
  const n = numOf(numText);
  const u = unitOf(unitText);
  if (!n || !u || !(n.num > 0)) return null;
  const num = (n.num + (half ? 0.5 : 0)) * u.times;
  return { num, unit: u.unit, digits: n.digits, ...(n.rough ? { rough: true } : {}) };
}

/**
 * 한 줄에서 양 말을 읽은 후보들 — 앞에 있는 것부터 써 본다(이름이 표에 있는 첫 후보를 쓴다).
 * 후보가 없으면 양을 적지 않은 줄이다.
 */
export function parseQty(text: string, depth = 0): QtyCand[] {
  const s = text.trim();
  const out: QtyCand[] = [];
  if (!s || depth > 2) return out;
  let m: RegExpExecArray | null;

  // ① 곱하기: x2 · ×2 · 2배 · 두 배 · 곱빼기
  if ((m = RE_MULT.exec(s))) {
    const mult = m[4] ? 1.5 : m[2] ? Number(m[2]) : numOf(m[3])?.num ?? 0;
    if (mult > 0) {
      for (const c of parseQty(m[1], depth + 1)) out.push({ ...c, qty: { ...c.qty, mult: (c.qty.mult ?? 1) * mult, ...(m[4] ? { rough: true } : {}) } });
      out.push({ name: m[1].trim(), qty: { mult, ...(m[4] ? { rough: true } : {}) } });
    }
  }
  // ② 어림 말: 200g 정도 · 2개쯤
  if ((m = RE_ROUGH.exec(s))) {
    const inner = parseQty(m[1], depth + 1);
    for (const c of inner) out.push({ ...c, qty: { ...c.qty, rough: true } });
    if (!inner.length) out.push({ name: m[1].trim(), qty: { rough: true } });
  }
  // 반쪽 · 반 토막 — 하나의 절반(사과 반쪽이 사과 1개로 적혔다, 12/25)
  if ((m = /^(.*\S)\s*반\s?(?:쪽|토막|덩이|덩어리)$/.exec(s))) out.push({ name: m[1].trim(), qty: { mult: 0.5 } });
  // ③-0 무게와 개수를 같이 적었다 — 적은 무게를 지킨다
  if ((m = RE_WC.exec(s)) && m[1].trim()) {
    const w = unitOf(m[3]);
    const n = numOf(m[4]);
    if (w && n && n.num > 0 && Number(m[2]) > 0) {
      out.push({ name: m[1].trim(), qty: { num: Number(m[2]) * w.times * n.num, unit: w.unit, digits: true, ...(n.rough ? { rough: true } : {}) } });
    }
  }
  if ((m = RE_CW.exec(s)) && m[1].trim()) {
    const w = unitOf(m[5]);
    if (w && Number(m[4]) > 0 && numOf(m[2])) out.push({ name: m[1].trim(), qty: { num: Number(m[4]) * w.times, unit: w.unit, digits: true } });
  }
  // ③ 이름 + 숫자 + 단위(+ 반)
  if ((m = RE_TAIL.exec(s))) {
    const q = qtyFrom(m[3], m[4], m[5]);
    const name = m[1].trim();
    if (q && name) out.push({ name, qty: /^(약|대략)/.test(s.slice(m[1].length).trim()) ? { ...q, rough: true } : q, ...(m[2] === '' && !q.digits ? { glued: true } : {}) });
  }
  // ④ 끝의 '반' · '절반'
  if ((m = RE_HALF.exec(s))) out.push({ name: m[1].trim(), qty: { mult: 0.5 } });
  // ⑤ 단위 없는 한글 수: 계란 하나
  if ((m = RE_ALONE.exec(s)) && m[1].trim()) {
    const num = KO_ALONE.find(([k]) => k === m![3])![1];
    out.push({ name: m[1].trim(), qty: { num }, ...(m[2] === '' ? { glued: true } : {}) });
  }
  // ⑥ 숫자만: 맥주 500 · 김치찌개 1
  if ((m = RE_BARE.exec(s)) && m[1].trim() && Number(m[3]) > 0 && (m[2] !== '' || Number(m[3]) >= 30)) {
    out.push({ name: m[1].trim(), qty: { num: Number(m[3]), digits: true }, ...(m[2] === '' ? { glued: true } : {}) });
  }
  // ⑦ 수량이 앞에: 2공기 밥 · 반 마리 치킨
  if ((m = RE_LEAD.exec(s))) {
    const q = qtyFrom(m[1], m[2], m[3]);
    if (q) out.push({ name: m[4].trim(), qty: q });
  }
  // ⑧ 양을 흐리게 적은 말(조금 · 많이) — 양은 모르니 이름만 살린다
  if ((m = RE_VAGUE.exec(s))) out.push({ name: m[1].trim(), qty: { rough: true } });
  // '모'는 두부 · 묵을 셀 때만 단위다 — "세모 김밥" · "네모 스낵"의 첫 글자를 수량으로 읽지 않는다(12/24 2차)
  return out.filter((c) => c.qty.unit !== '모' || /(두부|묵)$/.test(c.name.replace(/\s+/g, '')));
}

const RE_QTY_TOKEN = new RegExp(`^(?:(?:${NUM})\\s*(?:${UNIT_RE})(?:씩)?|[x×*]\\s*${DIG}|(?:${DIG}|${KO_RE})배|곱빼기|곱배기|반|절반)$`, 'i');
const RE_NUM_TOKEN = new RegExp(`^(?:${NUM})$`);
const RE_UNIT_TOKEN = new RegExp(`^(?:${UNIT_RE})$`, 'i');
/** 낱말 하나가 통째로 양 말인가("2개" · "한공기" · "200g" · "x2" · "반") — 여러 음식을 나눌 때 앞 음식의 양으로 붙인다 */
export const isQtyToken = (w: string) => RE_QTY_TOKEN.test(w);
/** 숫자만인 낱말("2" · "한" · "1/2") — 뒤 낱말이 단위일 때 둘이 한 양 말이다("한 공기") */
export const isNumToken = (w: string) => RE_NUM_TOKEN.test(w);
export const isUnitToken = (w: string) => RE_UNIT_TOKEN.test(w);
export const isDigitToken = (w: string) => /^\d+(?:\.\d+)?$/.test(w);
/** 양 뒤에 붙는 어림 말 */
export const isRoughToken = (w: string) => /^(정도|쯤|가량|남짓)$/.test(w);

/** 이름을 못 찾았을 때만 떼어 보는 꼬리("김치찌개요" · "짜장면 큰 거") — '참치마요'의 '요'를 떼면 안 돼서 늘 떼지는 않는다 */
const SOFT_END = /(?:\s*(?:이에요|예요|입니다|입니당|이었음|였음|이요|이용|임|요)|\s(?:큰\s?거|작은\s?거|큰\s?것|작은\s?것|대자|중자|소자|대|중|소|보통))$/;
/** 이름을 못 찾았을 때만 떼어 보는 머리("점심에 김치찌개" · "아침: 계란") — '아침햇살' · '오늘의 커피'는 붙어 있어 안 걸린다 */
const SOFT_HEAD = /^(?:(?:오늘|어제|아까|방금|아침|점심|저녁|간식|야식|새벽|브런치|아점|점저)(?:에는|에|엔|은|는|으로|:)?|(?:편의점|피엑스|px|마트|회사|학교|집|식당|배달)(?:에서)?)\s+/i;

export function stripSoft(name: string): string {
  let s = name.trim();
  for (let i = 0; i < 3; i++) {
    const t = s.replace(SOFT_HEAD, '').replace(SOFT_END, '').trim();
    if (!t || t === s) break;
    s = t;
  }
  return s;
}

/** 여러 음식을 한 줄에 적었을 때 음식이 아닌 낱말 — 시간 · 끼니 · "넣고 · 같이 · 추가" */
const STOP_WORD = /^(?:(?:오늘|어제|아까|방금|지금|아침|점심|저녁|간식|야식|새벽|브런치|아점|점저|오전|오후)(?:에는|에|엔|은|는|으로|:)?|먹음|먹었[가-힣]{0,4}|먹고|먹어|먹다|마심|마셨[가-힣]{0,4}|마시고|넣고|넣어[가-힣]{0,3}|넣은|말아[가-힣]{0,4}|비벼[가-힣]{0,4}|찍어[가-힣]{0,4}|곁들여[가-힣]{0,3}|같이|함께|추가|추가해서|시켜[가-힣]{0,4}|해서|해먹[가-힣]{0,3}|올려[가-힣]{0,3}|뿌려[가-힣]{0,3}|섞어[가-힣]{0,3}|조금|조금만|약간|살짝|많이|좀|더|반찬|반찬으로|메뉴|맛있[가-힣]{0,4}|맛나[가-힣]{0,3}|존맛[가-힣]{0,2}|꿀맛|굿|냠냠|끝)$/;
export const isStopWord = (w: string) => STOP_WORD.test(w);
/** 음식 사이를 잇는 낱말 */
export const isJoinWord = (w: string) => /^(?:그리고|하고|랑|이랑|와|과|및|에다|에다가|플러스|and|with)$/i.test(w);
/** 낱말 끝에 붙어 다음 음식으로 넘어가는 말("김치찌개랑" · "밥과" · "라면에") */
export const JOIN_TAILS = ['에다가', '이랑', '하고', '에다', '랑', '와', '과', '에', '도'];
/** 낱말 끝에 붙지만 음식을 잇지는 않는 말("계란은" · "밥을") */
export const PLAIN_TAILS = ['까지', '은', '는', '을', '를', '이', '가', '만'];
/** 낱말 속에서 두 음식을 잇는 말("김치찌개와밥") */
export const JOIN_INNER = ['이랑', '하고', '랑', '와', '과'];

/**
 * 띄어 쓴 두 낱말이 한 음식일 수 있는 뒷말 — 요리 이름(계란 볶음밥 · 소고기 미역국)과 앞말이 맛 · 재료인 상품(딸기 우유 · 감자 칩).
 * 앞이 재료이고 뒤가 이런 말이면 나누지 않는다.
 */
export const DISH_HEAD = /(찌개|전골|탕|국|국밥|볶음밥|덮밥|비빔밥|주먹밥|김밥|초밥|볶음|구이|찜|조림|무침|전|튀김|파스타|스파게티|피자|버거|샌드위치|샐러드|라면|국수|우동|죽|카레|커리|스튜|스프|수프|토스트|롤|말이|쌈|오믈렛|그라탕|리조또|스테이크|꼬치|강정|까스|가스|커틀릿|샤브샤브|만두|전병|부침개)$/;
export const PRODUCT_HEAD = /(마요|소스|드레싱|우유|두유|요거트|요구르트|라떼|차|티|에이드|주스|스무디|쉐이크|셰이크|아이스크림|바|칩|스낵|과자|쿠키|시리얼|그래놀라|잼|버터|크림|케이크|빵|파이|떡)$/;

/**
 * 띄어쓰기만으로 늘어놓은 줄("밥 계란 김치")에서 음식 하나로 치는 낱말 — 늘 먹는 기본 음식만(과일 · 고기 · 생선 · 채소는 음식표의 원재료 표시로 따로 본다).
 * 여기 없는 낱말이 끼면 나누지 않는다 — 띄어 쓴 메뉴 이름(와플 치킨 · 인절미 치즈볼)을 두 음식으로 쪼개지 않으려고.
 */
export const BASIC_FOOD = new RegExp(`^(${[
  '밥|쌀밥|흰밥|현미밥|잡곡밥|공기밥|햇반|즉석밥|보리밥|흑미밥|콩밥|볶음밥|김치볶음밥|비빔밥|주먹밥|삼각김밥|김밥|유부초밥|초밥|죽|누룽지',
  '국|미역국|된장국|콩나물국|계란국|떡국|북엇국|무국|김치찌개|된장찌개|순두부찌개|부대찌개|육개장|갈비탕|설렁탕|곰탕|삼계탕',
  '김치|깍두기|배추김치|총각김치|나물|콩나물|시금치나물|멸치볶음|계란말이|계란후라이|계란프라이|삶은계란|계란찜|두부|두부조림|김|조미김|어묵볶음|장조림',
  '제육|제육볶음|불고기|잡채|생선구이|고등어구이|스팸|소시지|햄|베이컨|참치캔|단무지|쌈장|상추',
  '라면|컵라면|우동|국수|칼국수|냉면|짜장면|짬뽕|탕수육|군만두|만두|떡볶이|순대|튀김|어묵|오뎅|핫도그|토스트|샌드위치',
  '햄버거|치즈버거|감자튀김|치킨|후라이드치킨|양념치킨|피자|치킨너겟|돈까스|돈가스|파스타|스파게티|샐러드|스테이크|카레|족발|보쌈|삼겹살|갈비|곱창|회',
  '우유|두유|콜라|제로콜라|사이다|주스|오렌지주스|커피|아메리카노|라떼|카페라떼|물|생수|맥주|소주|막걸리|요거트|요구르트|프로틴',
  '빵|식빵|베이글|크로와상|도넛|케이크|쿠키|과자|초콜릿|아이스크림|시리얼|그래놀라|오트밀|떡|견과류|아몬드|호두|고구마|감자|옥수수|단호박|바나나|사과|귤|계란|달걀|닭가슴살',
].join('|')})$`);
/** 요리 이름 앞에 붙어 그 요리의 재료 · 맛이 되는 말(돈까스 카레 · 치킨 피자 · 만두 라면) — 뒤가 요리 이름이면 한 음식으로 둔다 */
export const TOPPING_WORD = /^(치즈|김치|참치|새우|계란|달걀|고기|소고기|돼지고기|닭고기|치킨|불고기|제육|제육볶음|돈까스|돈가스|야채|채소|버섯|감자|고구마|만두|떡|튀김|해물|스팸|햄|베이컨|소시지|카레|짜장|크림|토마토|어묵|오뎅|두부|순대|콩나물|미역|된장|고추장|갈비|삼겹살|곱창)$/;

/** 낱개 무게를 모르는데 한 개가 아주 작은 음식 — "딸기 5개"에 기본 양을 5번 곱하지 않는다 */
export const SMALL_GRAIN = /(딸기|방울토마토|체리|블루베리|포도|견과|견과류|아몬드|호두|땅콩|캐슈넛|피스타치오|젤리|쿠키|과자|초콜릿|껌|멸치|대추|밤|은행|메추리알|콩|마늘|올리브)$/;
/** 조각으로 세는 구운 것 — 조각 수만큼 기본 양을 곱한다(케이크 2조각) */
export const BAKED = /(케이크|파이|타르트|브라우니|카스테라|빵|떡|부침개|전)$/;
/**
 * 알류 — 낱개 무게를 표가 몰라도 계란 1개 무게로 센다(반숙란 · 구운란 · 훈제란 · 삶은 달걀).
 * 명란 · 토란은 알이 아니고, 계란말이 · 계란찜 같은 요리는 '란 · 계란 · 달걀'로 끝나지 않아 안 걸린다.
 */
export const EGG = /(계란|달걀|(?<![명토])란|스크램블드에그)$/;
/** 크기를 모르는 묶음 — 한 봉지 · 한 팩 · 한 통에 몇 개가 들었는지 알 수 없다 */
export const BUNDLE_UNITS = ['봉지', '팩', '통', '박스', '판'];

// ───────────────────────── 작은 표 ─────────────────────────

export interface UnitRow {
  /** 띄어쓰기를 뺀 음식 이름에 맞추는 식 */
  re: RegExp;
  unit: string;
  q: number;
  u: 'g' | 'ml' | '개';
  /** 값이 규격으로 정해져 있다(소주 1병 360ml). 없으면 어림 — 확인 카드에 '양은 어림한 기본값' 안내가 뜬다 */
  firm?: boolean;
  src: string;
}

/**
 * 단위 1 의 무게 — 음식표(조각 무게) · 식품표(1개 값)가 모르는 것만.
 * 근거는 앱에 든 표(src/data/eatGuide.json)와 음식표 값을 먼저 쓰고, 없을 때만 규격 · 통상 값(src 에 '일반값' 표시).
 */
export const UNIT_TABLE: UnitRow[] = [
  // 술
  { re: /소주$/, unit: '잔', q: 50, u: 'ml', firm: true, src: '앱 표(eatGuide dishes) 소주 1잔 50ml 45kcal' },
  { re: /소주$/, unit: '병', q: 360, u: 'ml', firm: true, src: '앱 표 소주 1병 360ml · 음식표 소주 1개 360ml' },
  { re: /막걸리$/, unit: '병', q: 750, u: 'ml', firm: true, src: '앱 표 막걸리 1병 750ml' },
  { re: /(청주|사케|고량주)$/, unit: '잔', q: 50, u: 'ml', src: '일반값 — 소주잔과 같은 잔(앱 표 소주 1잔 50ml)' },
  { re: /(와인|포도주)$/, unit: '잔', q: 150, u: 'ml', src: '일반값 — 와인 1잔 150ml' },
  { re: /(와인|포도주)$/, unit: '병', q: 750, u: 'ml', firm: true, src: '규격 — 와인 1병 750ml' },
  { re: /(위스키|양주|보드카|브랜디|데킬라|코냑|꼬냑)$/, unit: '잔', q: 30, u: 'ml', src: '일반값 — 양주 1샷 30ml' },
  // 마실 것
  { re: /두유$/, unit: '팩', q: 190, u: 'ml', src: '앱 표(eatGuide staples) 두유 190ml' },
  // 밥 · 고기 · 반찬
  { re: /(치킨|통닭|후라이드)$/, unit: '마리', q: 880, u: 'g', src: '앱 표 치킨 브랜드 한 마리 메뉴 8개의 무게 중앙값 880g' },
  { re: /(치킨|통닭)$/, unit: '조각', q: 90, u: 'g', src: '음식표 치킨 1조각 90g' },
  { re: /피자$/, unit: '판', q: 960, u: 'g', src: '음식표 피자 1조각 120g × 8조각 = 앱 표 피자 (L) 2,018개 중앙값 958g' },
  { re: /피자$/, unit: '조각', q: 120, u: 'g', src: '음식표 · 앱 표 피자 1조각 120g' },
  { re: /(계란|달걀)$/, unit: '판', q: 30, u: '개', firm: true, src: '일반값 — 계란 한 판 30개(규격)' },
  { re: /두부$/, unit: '모', q: 300, u: 'g', src: '일반값 — 시판 두부 1모 300g 안팎(앱 표 두부 1회 150g = 반 모)' },
  { re: /닭가슴살$/, unit: '팩', q: 100, u: 'g', src: '앱 표 닭가슴살 1회 100g' },
  { re: /닭가슴살$/, unit: '덩이', q: 100, u: 'g', src: '앱 표 닭가슴살 1회 100g' },
  { re: /닭가슴살$/, unit: '개', q: 100, u: 'g', src: '앱 표 닭가슴살 1회 100g' },
  { re: /(참치캔|참치)$/, unit: '캔', q: 100, u: 'g', src: '앱 표 참치캔 100g' },
  { re: /김밥$/, unit: '줄', q: 230, u: 'g', src: '음식표 · 앱 표 김밥 1줄 230g' },
  { re: /초밥$/, unit: '인분', q: 300, u: 'g', src: '앱 표 모둠초밥 · 광어초밥 1인분 300g' },
  { re: /초밥$/, unit: '접시', q: 2, u: '개', src: '일반값 — 회전초밥 한 접시 2개' },
  { re: /만두$/, unit: '인분', q: 150, u: 'g', src: '앱 표 만두 5개 150g' },
  { re: /밥$/, unit: '공기', q: 210, u: 'g', firm: true, src: '앱 표 쌀밥 · 현미밥 · 잡곡밥 1공기 210g(즉석밥 1개 210g)' },
  { re: /^(햇반|즉석밥|오뚜기밥)$/, unit: '개', q: 210, u: 'g', firm: true, src: '앱 표 즉석밥 1개 210g' },
  { re: /^(슬라이스|체다)?치즈$/, unit: '장', q: 20, u: 'g', src: '일반값 — 시판 슬라이스 치즈 1장 18~20g' },
  { re: /(고구마|감자)$/, unit: '개', q: 150, u: 'g', src: '앱 표 고구마 · 감자 1회 150g' },
  { re: /귤$/, unit: '개', q: 100, u: 'g', src: '앱 표 귤 1회 100g' },
  { re: /(견과|견과류|믹스넛|아몬드|호두|땅콩|캐슈넛)$/, unit: '줌', q: 25, u: 'g', src: '앱 표 견과류 · 아몬드 1회 25g' },
  // 계량 숟가락 — 규격은 부피(15ml · 5ml)라 무게는 어림
  { re: /./, unit: '큰술', q: 15, u: 'g', src: '일반값 — 계량 1큰술 15ml' },
  { re: /./, unit: '작은술', q: 5, u: 'g', src: '일반값 — 계량 1작은술 5ml' },
];

export function unitRow(nameNoSpace: string, unit: string): UnitRow | undefined {
  return UNIT_TABLE.find((r) => r.unit === unit && r.re.test(nameNoSpace));
}

/**
 * 양을 안 적었을 때의 기본 양 — 종류별 기본 무게(150g · 마실 것 250ml)를 쓰면 터무니없는 음식만.
 * (김 150g = 795kcal, 아몬드 150g = 891kcal, 위스키 250ml = 710kcal, 12/24 대량 시험)
 */
export const SMALL_DEFAULT: { re: RegExp; q: number; u: 'g' | 'ml'; src: string }[] = [
  { re: /^(조미|도시락|돌|파래|곱창|재래|구운|맛)?김$|^김자반$/, q: 5, u: 'g', src: '앱 표 조미김 1회 5g' },
  { re: /^(구운|볶은|생|무염|가염|허니버터|믹스|하루)?(견과|견과류|믹스넛|아몬드|호두|땅콩|캐슈넛|피스타치오|하루견과)$/, q: 25, u: 'g', src: '앱 표 견과류 · 아몬드 1회 25g' },
  { re: /^[가-힣a-z]{0,6}(프로틴바|단백질바|에너지바)$/, q: 50, u: 'g', src: '앱 표 단백질바 1회 50g' },
  { re: /^(슬라이스|체다|스트링)?치즈$/, q: 20, u: 'g', src: '일반값 — 시판 슬라이스 치즈 1장 18~20g' },
  { re: /^[가-힣a-z]{0,8}(위스키|양주|보드카|브랜디|데킬라|코냑|꼬냑|고량주)$/, q: 30, u: 'ml', src: '일반값 — 양주 1샷 30ml' },
  { re: /^(알|박하|막대|누룽지|목)?(사탕|캔디)$|^(밀크|소금)?(캐러멜|카라멜)$/, q: 5, u: 'g', src: '일반값 — 사탕 1알 4~6g' },
  {
    re: /^(엑스트라버진)?(참기름|들기름|식용유|올리브유|올리브오일|카놀라유|포도씨유|아보카도오일|코코넛오일|mct오일)$|^(무염|가염)?버터$|^(마가린|마요네즈|케첩|케찹|머스타드|[가-힣]{0,6}꿀|올리고당|쌈장|고추장|된장|간장)$|^(메이플)?시럽$|^(딸기|포도|사과|블루베리)?잼$|^(흑|백|황)?설탕$/i,
    q: 15, u: 'g', src: '일반값 — 계량 1큰술 15ml(기름 · 양념 · 잼은 한 번에 한 큰술 안팎)',
  },
];

/**
 * 작은 기본 양 — 이름이 딱 그 음식일 때만. 이름 끝으로 맞은 음식은 맞은 표 이름(tailKey)으로 본다(허니버터아몬드 → 아몬드).
 * 브랜드 메뉴 이름이 이런 말로 끝날 뿐인 것(배스킨라빈스 피스타치오 아몬드 = 아이스크림)은 걸리지 않는다.
 */
export function smallDefault(nameNoSpace: string, tailKey?: string): { q: number; u: 'g' | 'ml' } | undefined {
  const core = tailKey ?? nameNoSpace.toLowerCase();
  const r = SMALL_DEFAULT.find((x) => x.re.test(core));
  return r && { q: r.q, u: r.u };
}

/**
 * 양을 안 적은 요리의 1인분 무게(g) — '골라 담기'의 식당 메뉴 값(앱 표 eatGuide dishes)과 같은 열량이 나오게 맞췄다(12/25 엣지 점검).
 * 전에는 종류별 기본 무게(탕 500 · 국 300 · 나머지 150g)라 육개장 38kcal · 카레라이스 162kcal · 쫄면 194kcal · 짬뽕밥 151kcal 처럼
 * 실제의 1/5 로 적혔고, 같은 음식인데 골라 담기와 글로 적기의 값이 달랐다.
 * 무게 = 앱 표 열량 ÷ 음식표 100g 값. 앱 표 1인분 무게의 0.6~1.25배 안에서만(테스트 dietPortion1225 가 어긋나면 알린다).
 */
export const SERVE: Record<string, number> = {
  된장찌개: 320, 부대찌개: 420, 육개장: 750, 갈비탕: 720, 곰탕: 810, 삼계탕: 780, 순대국: 720, 돼지국밥: 1220, 콩나물국밥: 730, 굴국밥: 650, 뼈해장국: 1200, 선지해장국: 1030, 황태해장국: 600,
  추어탕: 740, 동태찌개: 370, 닭볶음탕: 300, 소고기샤브샤브: 610, 떡국: 620, 만두국: 590, 떡만두국: 620, 비빔밥: 500, 돌솥비빔밥: 580, 육회비빔밥: 550, 김치볶음밥: 250, 오므라이스: 300, 카레라이스: 600,
  회덮밥: 490, 참치덮밥: 470, 제육덮밥: 580, 불고기덮밥: 440, 닭고기덮밥: 510, 낙지덮밥: 440, 참치죽: 800, 게살죽: 800, 전복죽: 560, 호박죽: 710, 제육볶음: 270, 닭갈비: 400, 족발: 260, 소갈비찜: 310,
  돼지등갈비찜: 450, 육회: 360, 아귀찜: 390, 해물찜: 500, 물회: 740, 물냉면: 980, 열무냉면: 800, 해물칼국수: 810, 닭칼국수: 850, 잔치국수: 760, 수제비: 650, 콩국수: 780, 막국수: 600, 쫄면: 670,
  쌀국수: 600, 우동: 610, 메밀소바: 240, 참치김밥: 300, 치즈김밥: 290, 소고기김밥: 240, 돈가스김밥: 290, 순대: 300, 순대볶음: 340, 군만두: 280, 어묵탕: 380, 치즈라면: 600, 떡라면: 760, 만두라면: 700,
  짜장면: 750, 짬뽕: 1160, 삼선짬뽕: 900, 새우볶음밥: 290, 잡채밥: 430, 깐풍기: 220, 중식우동: 1000, 모둠초밥: 280, 광어초밥: 300, 연어롤: 300, 등심돈가스: 230, 안심돈가스: 210, 치즈돈가스: 250,
  크림스파게티: 500,
};
/** 위 표에 없는 이름은 끝말로 — 같은 표의 비슷한 메뉴 무게 */
const SERVE_TAIL: { re: RegExp; q: number; src: string }[] = [
  { re: /^제육$/, q: 270, src: '앱 표 제육볶음(열량에 맞춘 270g)' },
  { re: /해장국$/, q: 900, src: '앱 표 뼈 · 선지 · 황태해장국 600~1000g' },
  { re: /국밥$/, q: 700, src: '앱 표 굴 · 콩나물 · 소고기국밥 650~830g' },
  { re: /찌개$/, q: 400, src: '앱 표 김치찌개 · 된장찌개 380~400g' },
  { re: /(?<!비빔)냉면$/, q: 800, src: '앱 표 물냉면 · 열무냉면 780~800g' },
  { re: /갈비찜$/, q: 250, src: '앱 표 소갈비찜 250g' },
  { re: /칼국수$/, q: 830, src: '앱 표 해물 · 닭칼국수 900g' },
  { re: /(덮밥|규동|가츠동|사케동|부타동|오야코동)$/, q: 420, src: '앱 표 덮밥 350~500g' },
  { re: /하이라이스$/, q: 550, src: '앱 표 카레라이스 572g' },
  { re: /(까스|가스|카츠|커틀릿)$/, q: 210, src: '앱 표 등심 · 안심돈가스 200g' },
  { re: /(파스타|스파게티)$/, q: 400, src: '앱 표 스파게티 400~500g' },
  { re: /샤브샤브$/, q: 600, src: '앱 표 소고기 샤브샤브 600g' },
  { re: /포케$/, q: 400, src: '일반값 — 덮밥 한 그릇과 같은 양' },
  { re: /(훠궈|마라샹궈)$/, q: 400, src: '일반값 — 1인분 400g 안팎' },
];
/** 한 번 먹는 양이 작은 것 — 종류별 기본 무게(150g · 80g · 볶음 200g)로 적으면 몇 배가 되는 음식 */
const SERVE_SMALL: { re: RegExp; q: number; src: string }[] = [
  { re: /^(퀵|압착|인스턴트|볶은)?(오트밀|오트|귀리)$|(시리얼|그래놀라|그라놀라|뮤즐리|콘푸로스트|콘플레이크|첵스|후레이크)$/, q: 40, src: '앱 표 오트밀 · 시리얼 1회 40g' },
  { re: /(멸치|진미채|오징어채|쥐포|건새우|새우|잔멸치)볶음$|(진미채|콩자반|장조림|젓갈|명란젓|오징어젓)$/, q: 30, src: '일반값 — 마른반찬 · 젓갈 한 번 집는 양 30g 안팎' },
  { re: /(어묵|감자채?|호박|애호박|버섯|가지|마늘쫑|마늘종|미역줄기|고사리|소시지야채|햄|양파|피망)볶음$/, q: 50, src: '앱 표 나물 · 무침 1회 50g' },
  { re: /(깍두기|단무지|피클|오이소박이|동치미|락교|석박지|섞박지|겉절이|쌈무)$/, q: 50, src: '앱 표 배추김치 1회 40g · 종류별 기본 김치 50g' },
  { re: /^(비엔나|프랑크|후랑크|수제|구운|줄줄이)?(비엔나|프랑크|후랑크)?소시지$|^(비엔나|프랑크|후랑크)$|^(통조림|캔|슬라이스|통)?햄(구이)?$|^(스팸|스팸클래식|런천미트)(구이)?$|^베이컨(구이)?$/, q: 60, src: '일반값 — 소시지 · 통조림 햄 2~3조각 60g 안팎' },
  { re: /닭가슴살(소시지|소세지|핫바)$/, q: 70, src: '앱 표 닭가슴살 소시지 1개 70g' },
  { re: /핫바$/, q: 90, src: '일반값 — 편의점 핫바 1개 80~100g' },
  { re: /^[가-힣a-z]{0,6}닭가슴살$/, q: 100, src: '앱 표 닭가슴살 1회 100g' },
  { re: /^(동원|사조|오뚜기)?참치캔$|^캔참치$/, q: 100, src: '앱 표 참치캔 1개 100g' },
  { re: /^(밀크|다크|화이트|아몬드)?초콜릿$/, q: 40, src: '일반값 — 판 초콜릿 1개 35~50g' },
  { re: /^[가-힣]{0,4}젤리$/, q: 50, src: '일반값 — 작은 봉지 젤리 1개 50g' },
  { re: /육포$/, q: 40, src: '일반값 — 육포 작은 봉지 1개 30~50g' },
  { re: /팝콘$/, q: 70, src: '일반값 — 봉지 팝콘 1개 60~80g' },
  { re: /나초(칩)?$/, q: 60, src: '일반값 — 나초 작은 봉지 1개 50~60g' },
  { re: /약과$/, q: 40, src: '일반값 — 약과 1개 30~40g' },
  { re: /맛밤$/, q: 80, src: '일반값 — 맛밤 1봉 80g' },
  { re: /(기름|오일|올리브유|식용유|카놀라유|포도씨유|아마씨유|아몬드유|면실유|전용유)\d{0,3}$/, q: 15, src: '일반값 — 계량 1큰술 15ml' },
  { re: /피자$/, q: 240, src: '앱 표 피자 1조각 120g × 2 — 조각 무게를 아는 피자는 1조각으로 적힌다' },
  { re: /^(적|레드|화이트|스파클링)?(와인|포도주)$/, q: 150, src: '일반값 — 와인 1잔 150ml' },
];
/** 이미 작은 상품 이름 — 식당 1인분 무게를 붙이지 않는다(육개장 사발면 · 컵우동 · 미니우동) */
const SMALL_PACK = /(컵|사발|미니|한입|꼬마)/;

/** 양을 안 적은 음식의 한 번 먹는 양(g) — 이름 끝이 표의 요리면 그 1인분(소고기육개장 → 육개장). 모르면 undefined */
export function serveOf(nameNoSpace: string, tailKey?: string): number | undefined {
  const k = nameNoSpace.toLowerCase();
  const small = SERVE_SMALL.find((x) => x.re.test(k));
  if (small) return small.q;
  if (/비빔막국수$/.test(k)) return 400; // 끝말 '막국수'(국물 포함 600g)보다 먼저
  if (SMALL_PACK.test(k)) return undefined;
  for (let i = 0; i < k.length - 1; i++) {
    const q = own(SERVE, k.slice(i));
    if (q) return q;
  }
  const t = tailKey ? own(SERVE, tailKey) : undefined;
  return t ?? SERVE_TAIL.find((x) => x.re.test(k))?.q;
}

/** 사전 열쇠 — 소문자, 한글 · 영문 · 숫자만 */
export const aliasKey = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');

/**
 * 다른 이름 → 표에 '이미 있는' 음식. 새 음식 · 새 숫자를 만들지 않는다 — 값은 전부 표의 그 줄 것이다.
 * [표에서 찾을 이름, 화면에 보일 이름(없으면 찾을 이름 그대로, '=' 이면 적은 그대로)]
 * 표에 없는 이름으로 이은 줄이 생기지 않게 테스트(dietText1224)가 이 표의 대상이 전부 표에 있는지 본다.
 */
export const ALIAS: Record<string, [string, string?]> = {
  // 줄임말
  아아: ['아메리카노', '아이스 아메리카노'], 뜨아: ['아메리카노', '따뜻한 아메리카노'], 아메: ['아메리카노'],
  아이스아메리카노: ['아메리카노', '아이스 아메리카노'], 아이스아메: ['아메리카노', '아이스 아메리카노'],
  아라: ['카페라떼', '아이스 카페라떼'], 아이스라떼: ['카페라떼', '아이스 카페라떼'],
  감튀: ['감자튀김'], 김찌: ['김치찌개'], 된찌: ['된장찌개'], 부찌: ['부대찌개'], 삼김: ['삼각김밥'],
  닭가: ['닭가슴살'], 닭가슴: ['닭가슴살'], 물냉: ['물냉면'], 비냉: ['비빔냉면'],
  엽떡: ['떡볶이', '엽기떡볶이'], 황올: ['황금올리브'], 김볶: ['김치볶음밥'], 김볶밥: ['김치볶음밥'], 볶밥: ['볶음밥'],
  탕슉: ['탕수육'], 삼겹: ['삼겹살'], 제육: ['제육볶음'],
  프로틴쉐이크: ['단백질 쉐이크', '프로틴 쉐이크'], 프로틴셰이크: ['단백질 쉐이크', '프로틴 쉐이크'], 단백질셰이크: ['단백질 쉐이크'],
  단백질보충제: ['단백질 쉐이크', '단백질 보충제'], 웨이프로틴: ['단백질 쉐이크', '웨이 프로틴'], 프로틴파우더: ['단백질 쉐이크', '프로틴 파우더'],
  // 표에 이 이름 그대로는 없는 흔한 음식(12/25)
  스팸: ['스팸클래식', '스팸'], 스팸구이: ['스팸클래식', '스팸 구이'], 와인: ['적포도주', '='], 레드와인: ['적포도주', '='], 포도주: ['적포도주', '='],
  스크램블에그: ['스크램블드에그', '='], 스크램블: ['스크램블드에그', '='], 에그스크램블: ['스크램블드에그', '='], 계란스크램블: ['스크램블드에그', '='], 버섯: ['새송이버섯', '='],
  나초: ['나초칩', '나초'], 꿀: ['자연아카시아꿀', '='], 벌꿀: ['자연아카시아꿀', '='], 게토레이: ['게토레이오렌지향', '게토레이'],
  단백질음료: ['프로틴음료', '단백질 음료'], 단백질드링크: ['프로틴음료', '단백질 드링크'], 프로틴드링크: ['프로틴음료', '프로틴 드링크'],
  // 물 — 표의 0kcal 줄(탄산수)로 잇는다
  물: ['탄산수', '='], 생수: ['탄산수', '='], 얼음물: ['탄산수', '='], 맹물: ['탄산수', '='], water: ['탄산수', '물'],
  // 영어
  americano: ['아메리카노'], icedamericano: ['아메리카노', '아이스 아메리카노'], iceamericano: ['아메리카노', '아이스 아메리카노'],
  latte: ['카페라떼'], cafelatte: ['카페라떼'], caffelatte: ['카페라떼'],
  coke: ['콜라'], cola: ['콜라'], cocacola: ['콜라'], zerocoke: ['제로콜라'], cokezero: ['제로콜라'], dietcoke: ['제로콜라'],
  pizza: ['피자'], burger: ['햄버거'], hamburger: ['햄버거'], cheeseburger: ['치즈버거'], bigmac: ['빅맥'],
  ramen: ['라면'], ramyun: ['라면'], ramyeon: ['라면'], kimchi: ['김치'], bibimbap: ['비빔밥'], bulgogi: ['불고기'],
  kimbap: ['김밥'], gimbap: ['김밥'], tteokbokki: ['떡볶이'], topokki: ['떡볶이'], friedchicken: ['후라이드치킨'],
  steak: ['스테이크'], salad: ['샐러드'], sandwich: ['샌드위치'], pasta: ['파스타'], spaghetti: ['스파게티'],
  beer: ['맥주'], soju: ['소주'], coffee: ['커피'], juice: ['주스'], orangejuice: ['오렌지주스'], toast: ['토스트'],
  sushi: ['초밥'], fries: ['감자튀김'], frenchfries: ['감자튀김'], donut: ['도넛'], doughnut: ['도넛'],
  icecream: ['아이스크림'], cake: ['케이크'], cookie: ['쿠키'], cookies: ['쿠키'], yogurt: ['요거트'], yoghurt: ['요거트'],
  cheese: ['치즈'], dumpling: ['만두'], dumplings: ['만두'], mandu: ['만두'], kimchijjigae: ['김치찌개'], kimchistew: ['김치찌개'],
  porkbelly: ['삼겹살'], samgyeopsal: ['삼겹살'], hotdog: ['핫도그'], bagel: ['베이글'], pancake: ['팬케이크'], waffle: ['와플'],
};
/** 줄임말 표에서 찾기 — 사용자 글이 열쇠라 객체에 원래 있는 이름(constructor)은 건너뛴다 */
export const aliasOf = (name: string): [string, string?] | undefined => own(ALIAS, aliasKey(name));

/**
 * 표에 이름이 있어도 그 줄이 엉뚱한 음식인 것 — 표보다 먼저 본다(12/25).
 * '채소' · '야채' 줄은 채소 과자 · 가공품의 중앙값(506 · 192kcal/100g)이라 "채소"라고 적으면 759kcal 이 됐다.
 */
const ALIAS_FIRST: Record<string, [string, string?]> = {
  채소: ['쌈채소', '='], 야채: ['쌈채소', '='], 생야채: ['쌈채소', '='], 생채소: ['쌈채소', '='], 모둠채소: ['쌈채소', '='], 쌈야채: ['쌈채소', '='],
  채소반찬: ['나물', '='], 야채반찬: ['나물', '='], 나물반찬: ['나물', '='],
};
export const aliasFirst = (name: string): [string, string?] | undefined => own(ALIAS_FIRST, aliasKey(name));

/** 흔한 오타 · 다른 표기 → 표의 표기. 바꾼 이름이 표에 있을 때만 쓴다 */
export const TYPO: [RegExp, string][] = [
  [/찌게/g, '찌개'], [/떡볶기|떡뽁이|떡복이|떡뽀끼|떡볶끼|떡뽂이/g, '떡볶이'], [/육계장|육게장/g, '육개장'], [/설농탕/g, '설렁탕'],
  [/깍뚜기|깎두기|깍둑이|깎뚜기/g, '깍두기'], [/케익|케잌/g, '케이크'], [/쥬스/g, '주스'], [/도너츠|도나츠|도우넛|도넛츠/g, '도넛'],
  [/초콜렛|쵸콜릿|쵸콜렛/g, '초콜릿'], [/쵸코/g, '초코'], [/비빕밥|비빔빱/g, '비빔밥'], [/부침게/g, '부침개'],
  [/닭도리탕/g, '닭볶음탕'], [/오뎅/g, '어묵'], [/돈까쓰|돈카츠|돈가츠|돈까츠/g, '돈가스'], [/스시/g, '초밥'],
  [/쏘세지/g, '소시지'], [/라뗴|라때/g, '라떼'], [/셀러드|샐러두/g, '샐러드'], [/샌드위취|샌드위찌/g, '샌드위치'],
  [/곱배기/g, '곱빼기'], [/후렌치후라이|프렌치프라이/g, '감자튀김'], [/계란후라이|계란프라이|달걀후라이|달걀프라이/g, '계란후라이'],
];

export function fixTypo(name: string): string {
  let s = name;
  for (const [re, to] of TYPO) s = s.replace(re, to);
  return s;
}

/** 브랜드 줄임말 · 다른 표기(이름 맨 앞에서만) → 표의 브랜드 이름 */
export const BRAND_ALIAS: [RegExp, string][] = [
  [/^스벅\s*/, '스타벅스 '], [/^맥날\s*/, '맥도날드 '], [/^롯리\s*/, '롯데리아 '], [/^파바\s*/, '파리바게뜨 '],
  [/^배라\s*/, '배스킨라빈스 '], [/^투썸(?!플레이스)\s*/, '투썸플레이스 '], [/^써브웨이\s*/, '서브웨이 '], [/^맘터\s*/, '맘스터치 '],
  [/^bbq\s*/i, '비비큐 '], [/^mcdonald'?s?\s*/i, '맥도날드 '], [/^starbucks\s*/i, '스타벅스 '], [/^subway\s*/i, '서브웨이 '],
  [/^burger\s?king\s*/i, '버거킹 '],
];

export function fixBrand(name: string): string {
  for (const [re, to] of BRAND_ALIAS) if (re.test(name)) return name.replace(re, to).trim();
  return name;
}
