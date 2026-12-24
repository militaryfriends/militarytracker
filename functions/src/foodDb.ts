/**
 * 음식표 — 식약처 식품영양성분 데이터베이스로 만든 표(2026-12-19, 노션 '프롬프트 정리 2' 1번 "음식 DB 미리 쌓기").
 *
 * 만든 곳: scripts/food-db/build_food_db.py(쓰는 법은 그 폴더 README.md) → functions/data/foodDb.json.gz (공공데이터포털 통합식품영양성분정보,
 * 음식 19,669 · 가공식품 335,162 중 산 그대로 먹는 것 · 원재료성 3,704, 2026-11-30 등록본).
 *  - rep: 일반 이름(김치찌개 · 불고기버거 · 삼각김밥 · 닭가슴살 …) → 100g(ml) 당 kcal · 단백질(공식 자료 중앙값), 조각 단위 · 무게
 *  - exk/exv: 브랜드 메뉴 · 상품 이름 그대로(맥도날드빅맥 · 비비고왕교자 …) → 그 값
 * 숫자를 고치려면 표를 손으로 고치지 말고 생성 스크립트를 고쳐 다시 만든다.
 *
 * 사진으로 기록(photo · mealLookup)이 처음 부를 때 한 번 읽는다(압축 2.3MB → 풀면 9MB).
 * 파일이 없거나 깨졌으면 undefined 를 돌려 — 부르는 쪽이 식품표(coachMeal) → AI 어림으로 넘어간다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';

export interface DbFood {
  /** 맞은 열쇠(정규화된 이름) */
  key: string;
  /** 100g(ml) 당 */
  kcal: number;
  p: number;
  /** 마실 것(ml) */
  ml?: boolean;
  /** 조각 단위와 그 1 의 무게(g · ml) */
  piece?: { u: string; g: number };
  /** 이름 전체가 열쇠와 같았나(아니면 이름 끝부분만 맞음 — 조각 무게는 쓰지 않는다: 컵라면 ≠ 라면 1개 500g) */
  exact?: boolean;
  /** 마른 면(봉지 · 컵라면 상품) — 100g 값이 마른 면 기준이라 1개 단위로만 쓴다 */
  dry?: boolean;
  /** 곁표(foodNut — 탄수화물 · 지방 · 나트륨 …)의 줄 번호: 일반 이름은 표 순서, 이름 그대로는 그 뒤(12/23) */
  i?: number;
}

interface Db {
  rep: Map<string, DbFood>;
  /** 원재료 열쇠(과일 · 생선 · 고기 · 채소) — 이름 끝 찾기는 앞말이 짧을 때만(삶은 계란 · 구운 고구마) */
  raw: Set<string>;
  /** 원재료인데 값이 익힌 줄(고기 · 생선 구운것) — '생' 앞말로는 맞추지 않는다(생오징어 → 구운 오징어 150 · 단백질 30, 12/21) */
  cooked: Set<string>;
  /** 이름이 딱 이것일 때만 쓰는 열쇠(스테이크 · 수육 · 마요) — 이름 끝 찾기에서 뺀다 */
  exactOnly: Set<string>;
  /** 이름 그대로 열쇠를 '\n' 으로 이은 한 문자열과 각 열쇠의 시작 위치(문자열 20만 개를 따로 만들지 않으려고) */
  exk: string;
  exAt: Int32Array;
  /** 열쇠마다 4칸: kcal · 단백질×10 · 1개 무게(g, 없으면 0) · 1 마실 것 / 2 마른 면 / 0 */
  exv: Uint16Array;
  /** 일반 이름 열쇠 수 — 이름 그대로 열쇠의 곁표 줄 번호는 여기서부터 */
  nRep: number;
}

let cache: Db | null | undefined;

/** 생성 스크립트의 norm() 과 똑같이: NFKC → 소문자 → 한글 · 영소문자 · 숫자만 */
export function normFood(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
}

function load(): Db | null {
  if (cache !== undefined) return cache;
  try {
    const raw = JSON.parse(gunzipSync(readFileSync(join(__dirname, '..', 'data', 'foodDb.json.gz'))).toString('utf8')) as {
      rep: [string, number, number, number, string, number, number?][];
      exk: string;
      /** Uint16 리틀엔디언 이진의 base64 */
      exv: string;
    };
    const rep = new Map<string, DbFood>();
    const rawKeys = new Set<string>();
    const exactOnly = new Set<string>();
    const cooked = new Set<string>();
    let ri = 0;
    for (const [key, kcal, p, ml, pu, pg, kind] of raw.rep) {
      rep.set(key, { key, kcal, p, i: ri++, ...(ml ? { ml: true } : {}), ...(pu && pg > 0 ? { piece: { u: pu, g: pg } } : {}) });
      if (kind === 1 || kind === 3) rawKeys.add(key);
      if (kind === 3) cooked.add(key);
      if (kind === 2) exactOnly.add(key);
    }
    const n = raw.exk ? raw.exk.split('\n').length : 0;
    const exAt = new Int32Array(n + 1);
    for (let i = 0, at = 0; i < n; i++) {
      exAt[i] = at;
      const nl = raw.exk.indexOf('\n', at);
      at = nl < 0 ? raw.exk.length + 1 : nl + 1;
      exAt[i + 1] = at;
    }
    const bin = Buffer.from(raw.exv, 'base64');
    const exv = new Uint16Array(bin.length >> 1);
    for (let i = 0; i < exv.length; i++) exv[i] = bin.readUInt16LE(i * 2);
    if (exv.length !== n * 4) throw new Error(`foodDb exv ${exv.length} != ${n * 4}`);
    cache = { rep, raw: rawKeys, cooked, exactOnly, exk: raw.exk, exAt, exv, nRep: raw.rep.length };
  } catch (e) {
    console.error('foodDb load failed', e);
    cache = null;
  }
  return cache;
}

/** 이름 그대로 표 — 열쇠는 생성 때 코드포인트 순으로 정렬돼 있다(한글 · 영숫자뿐이라 JS 문자열 비교와 같다) */
function exact(db: Db, k: string): DbFood | undefined {
  let lo = 0;
  let hi = db.exAt.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = db.exk.slice(db.exAt[mid], db.exAt[mid + 1] - 1);
    if (v === k) {
      const o = mid * 4;
      const g = db.exv[o + 2];
      const fl = db.exv[o + 3];
      return { key: k, kcal: db.exv[o], p: db.exv[o + 1] / 10, i: db.nRep + mid, ...(fl === 1 ? { ml: true } : {}), ...(fl === 2 ? { dry: true } : {}), ...(g > 0 ? { piece: { u: '개', g } } : {}) };
    }
    if (v < k) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

/** 한 글자 열쇠는 이것만(밥 · 떡 · 빵 …) — 다른 한 글자는 이름 속에서 엉뚱하게 맞는다.
 *  떡은 12/21 뺌(빈대떡 → 떡 가공품 중앙값). 회는 '숙회'(익힌 문어 · 주꾸미)에는 안 맞춘다(생선회 중앙값의 2배) */
const ONE = new Set(['빵', '회', '죽', '밥', '국', '탕', '전', '묵', '귤']);
/** 이름 끝의 크기 · 세트 말(빅맥 세트 · 아메리카노 L) */
const TAIL = /((\d+|한|두|세|네|반)(마리|판|캔|병|봉지|봉|팩|인분|그릇|공기|접시|잔|컵|토막|줄|장|조각|개|사발)|세트|라지|레귤러|미디움|미디엄|스몰|점보|사이즈|hot|iced|ice)$|(?<=[가-힣])(xl|l|m|r|s|j)$/;
/** 원재료(과일 · 생선 · 고기 · 채소) 열쇠 앞에 와도 되는 말 — 이 말만(삶은 계란 · 군고구마 · 통새우). '아이스 헤이즐넛' → 볶은 개암,
 *  '황금올리브' → 올리브 열매, '크림새우' → 삶은 새우 같은 오답을 막는다(12/19 독립 검수) */
const RAW_OK = /^(삶은|찐|구운|군|생|데친|볶은|익힌|냉동|깐|껍질깐|다진|국산|수입|유기농|햇|제철|손질|슬라이스|통|큰|작은|미니|알|방울|맥반석)$/;
/** 앞말이 무엇이든 같은 것 — 브랜드 닭가슴살(아임닭 · 허닭 닭가슴살) */
const RAW_ANY = new Set(['닭가슴살', '닭안심', '닭안심살']);
/** 제로 · 다이어트 · 무알콜 — 이름 끝(콜라 · 맥주)으로 찾으면 일반 음료 값이 된다. 이름이 딱 맞을 때만 */
const ZERO = /(제로|다이어트|라이트|무설탕|무가당|슈가프리|슈거프리|zero|0kcal|무알콜|논알콜|무알코올|논알코올|비알콜)/;
/** 맛 · 성분을 바꾸는 앞말 — 이름에 있는데 맞은 열쇠에 없으면 일반 값이 된다(저지방 마요네즈 → 마요네즈 619, 더단백 초코 → 초코 라떼,
 *  프로틴 아이스크림 → 아이스크림). 열쇠에도 같은 말이 있으면 괜찮다(초코 프로틴바 → 프로틴바). 12/21 */
const MOD = /(저지방|무지방|저칼로리|저당|하프|단백|프로틴|파우더|가루|분말|그래놀라)/g;
/** 메뉴가 표에 없으면 이름 끝으로 찾지 않을 곳 — 서브웨이 로티세리 바비큐 '치킨'은 튀김 치킨이 아니고, 일반 샌드위치 값보다 가볍다. AI 어림으로 */
const NO_TAIL_BRAND = /^(서브웨이|써브웨이)/;
/** 말린 것 — 이름 끝 생과 · 생물 열쇠로 찾으면 안 된다(건포도 ≠ 포도, 마른오징어 ≠ 오징어) */
const DRIED = /^(말린|마른|반건조|건조|건(?!강|더기))/;

function stripTail(k: string): string {
  let s = k;
  for (let i = 0; i < 3; i++) {
    const t = s.replace(TAIL, '');
    if (t === s || t.length < 2) break;
    s = t;
  }
  return s;
}

/**
 * 이름 → 표의 한 줄. 순서: 이름 그대로(일반 이름 → 브랜드 메뉴 · 상품) → 크기 · 세트 말 뗀 이름 →
 * 이름 '끝부분'과 같은 일반 이름 열쇠 중 가장 긴 것.
 * 한국어 음식 이름은 뒤가 본체라(치킨버거 = 버거, 참치김밥 = 김밥, 엽기떡볶이 = 떡볶이).
 * 이름 가운데에서만 맞는 열쇠는 쓰지 않는다 — 청국장 → 국, 훈제란 → 훈제, 붕어싸만코 → 붕어 같은 오답이 나서(12/19 시험).
 * 끝부분 찾기는 일반 이름 표만 본다 — 상품 이름 23만 개까지 보면 '푸라닭 블랙알리오' → 마늘 음료 '알리오' 같은 오답(12/19 독립 검수).
 */
export function findFood(name: string, opts?: { tailOnly?: boolean }): DbFood | undefined {
  const k0 = normFood(name);
  if (!k0) return undefined;
  const db = load();
  if (!db) return undefined;
  const k = stripTail(k0);
  if (!opts?.tailOnly) {
    for (const c of k === k0 ? [k0] : [k0, k]) {
      const r = db.rep.get(c) ?? exact(db, c);
      if (r) return { ...r, exact: true };
    }
  }
  if (DRIED.test(k) || ZERO.test(k) || NO_TAIL_BRAND.test(k)) return undefined;
  const mods = k.match(MOD) ?? [];
  for (let start = 1; start < k.length; start++) {
    const sub = k.slice(start);
    if (sub.length < 2 && !ONE.has(sub)) continue;
    const r = db.rep.get(sub);
    if (!r || db.exactOnly.has(sub)) continue;
    if (!RAW_ANY.has(sub) && mods.some((m) => !sub.includes(m))) continue;
    // 원재료 열쇠는 앞말이 정해 둔 말일 때만 — '에너지볼 블루베리'(과자) · '아이스 헤이즐넛'(음료)을 생것으로 잡지 않게
    if (db.raw.has(sub) && !RAW_ANY.has(sub) && !RAW_OK.test(k.slice(0, start))) continue;
    if (db.cooked.has(sub) && !RAW_ANY.has(sub) && k.slice(0, start) === '생') continue;
    if (sub === '회' && k.endsWith('숙회')) continue;
    if (sub === '밥' && k.endsWith('케밥')) continue; // 케밥은 밥이 아니다(12/25)
    return r;
  }
  return undefined;
}

/** 이름이 통째로(크기 · 세트 말을 떼지 않고) 표의 열쇠인가 — "맥너겟 4조각"처럼 메뉴 이름 안에 수량이 든 것을 가린다(12/24) */
export function hasFoodKey(name: string): boolean {
  const k = normFood(name);
  if (!k) return false;
  const db = load();
  return !!db && (db.rep.has(k) || !!exact(db, k));
}

/** 원재료 이름인가(과일 · 생선 · 고기 · 채소) — 띄어 쓴 '재료 + 요리 이름'(소고기 미역국)을 한 음식으로 볼 때 쓴다(12/24) */
export function isRawKey(name: string): boolean {
  const k = normFood(name);
  return !!k && !!load()?.raw.has(k);
}

/** 일반 이름 표(상품 · 브랜드 메뉴가 아닌 음식 이름 1만여 개)에 그대로 있는 이름인가 — 띄어 쓴 낱말을 따로 된 음식으로 볼 때 쓴다(12/24) */
export function isGenericKey(name: string): boolean {
  const k = normFood(name);
  return !!k && !!load()?.rep.has(k);
}

const seenMemo = new Map<string, boolean>();
/**
 * 이 이름으로 '끝나는' 음식 이름이 표에 있는가(상품 · 메뉴 이름 포함) — 띄어 쓴 두 낱말이 한 음식인지 가린다(12/24).
 * "치킨 마요"는 '…치킨마요' 메뉴가 있어 한 음식, "밥 김치"는 '…밥김치'로 끝나는 이름이 없어 두 음식.
 */
export function seenAsFoodTail(name: string): boolean {
  const k = normFood(name);
  if (!k) return false;
  const hit = seenMemo.get(k);
  if (hit !== undefined) return hit;
  const db = load();
  let seen = false;
  if (db) {
    seen = db.exk.endsWith(k) || db.exk.includes(`${k}\n`);
    if (!seen) for (const key of db.rep.keys()) if (key.endsWith(k)) { seen = true; break; }
  }
  if (seenMemo.size > 5000) seenMemo.clear();
  seenMemo.set(k, seen);
  return seen;
}

/** 시험 · 로그용: 표 크기 */
export function foodDbSize(): { rep: number; exact: number } | null {
  const db = load();
  return db ? { rep: db.rep.size, exact: db.exAt.length - 1 } : null;
}

/** 곁표가 이 음식표와 같은 열쇠로 만들어졌는지 보는 지문(생성 스크립트 nut_sidecar.py 와 같은 식) */
export function foodDbKeySig(): { nRep: number; nEx: number; sig: string } | null {
  const db = load();
  if (!db) return null;
  const { createHash } = require('crypto') as typeof import('crypto');
  const sig = createHash('sha256').update([...db.rep.keys()].join('\n') + '\n\n' + db.exk, 'utf8').digest('hex').slice(0, 16);
  return { nRep: db.nRep, nEx: db.exAt.length - 1, sig };
}
