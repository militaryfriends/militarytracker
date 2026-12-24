/**
 * 영양성분표 사진 읽기(12/25) — 포장지 '영양정보' 표의 숫자를 옮겨 적는다. 음식 사진 기록(photoMeal.ts)과 반대로, 여기서는 숫자가 사진에 인쇄돼 있다.
 *
 * AI 는 적힌 글자를 옮기기만 한다. 계산(100g당 → 1개) · 짐작 · 빈칸 채우기는 하지 않는다.
 * 옮긴 숫자는 코드가 견준다: 표에는 성분마다 '1일 영양성분 기준치에 대한 비율(%)'이 같이 적혀 있어, 값 ÷ 기준치와 % 가 맞지 않으면 잘못 읽은 것이다.
 * 맞지 않는 줄은 지우지 않고 어느 줄인지 앱에 알린다(check) — 회원이 포장지와 견줘 고친 뒤에만 저장된다.
 * 사진은 저장하지 않는다. 기본은 꺼짐 — Firestore serverConfig/labelPhoto { enabled: true } (사진을 이 용도로 AI 에 보내는 것이 개인정보처리방침에 적힌 뒤 켠다).
 * 순수 함수만 둔다(시험: src/utils/__tests__/labelPhoto.test.ts).
 */

/** 성분 열쇠 — 앱 utils/mealNut NUT_KEYS 와 같은 이름(p 는 단백질) */
export const LABEL_ROWS = ['na', 'c', 'su', 'fb', 'f', 'tf', 'sf', 'ch', 'p'] as const;
export type LabelRow = (typeof LABEL_ROWS)[number];

/** 1일 영양성분 기준치(식품 등의 표시 · 광고에 관한 법률 시행규칙) — 표의 % 를 검산할 때만 쓴다. 트랜스지방은 기준치가 없다 */
export const DAILY_REF: Partial<Record<LabelRow, number>> = { na: 2000, c: 324, su: 100, fb: 25, f: 54, sf: 15, ch: 300, p: 55 };
const MAX: Record<LabelRow, number> = { na: 20_000, c: 1000, su: 1000, fb: 300, f: 1000, tf: 100, sf: 500, ch: 5000, p: 500 };

export interface LabelResult {
  found: boolean;
  name?: string;
  /** 숫자가 이만큼(g · ml)당 — 모르면 없음(1개 통째) */
  basis?: number;
  ml?: boolean;
  /** 한 봉지 · 한 개의 무게(총 내용량을 개수로 나눈 것) */
  unitG?: number;
  kcal?: number;
  v: Partial<Record<LabelRow, number>>;
  /** 표의 % 와 맞지 않는 줄 — 포장지와 견줘 달라고 한다 */
  check: LabelRow[];
}

const numOr = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);

/** 값과 % 가 맞는가 — 표의 % 는 정수로 반올림돼 있고, 값도 반올림돼 있어 여유를 둔다 */
export function pctAgrees(row: LabelRow, value: number, pct: number): boolean {
  const ref = DAILY_REF[row];
  if (!ref) return true;
  const calc = (value / ref) * 100;
  return Math.abs(calc - pct) <= Math.max(1.6, calc * 0.06);
}

export function normalizeLabel(raw: unknown): LabelResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const none: LabelResult = { found: false, v: {}, check: [] };
  if (r.found !== true) return none;
  const kcal = numOr(r.kcal);
  if (kcal == null || kcal > 20_000) return none;
  const rows = (r.rows && typeof r.rows === 'object' ? r.rows : {}) as Record<string, unknown>;
  const pct = (r.pct && typeof r.pct === 'object' ? r.pct : {}) as Record<string, unknown>;
  const v: LabelResult['v'] = {};
  const check: LabelRow[] = [];
  for (const k of LABEL_ROWS) {
    const x = numOr(rows[k]);
    if (x == null || x > MAX[k]) continue;
    v[k] = x;
    const pc = numOr(pct[k]);
    if (pc != null && pc <= 2000 && !pctAgrees(k, x, pc)) check.push(k);
  }
  const unit = r.unit === 'ml' ? 'ml' : r.unit === 'g' ? 'g' : null;
  const basis = unit ? numOr(r.basis) : null;
  const total = unit ? numOr(r.total) : null;
  const count = numOr(r.count);
  // 한 봉지에 여러 개(40g × 5봉)면 하나의 무게 — 나눈 값이 말이 될 때만
  const unitG = total ? (count && count >= 2 && count <= 100 ? total / count : total) : null;
  const name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return {
    found: true, ...(name ? { name } : {}), ...(unit === 'ml' ? { ml: true } : {}),
    ...(basis && basis > 0 && basis <= 5000 ? { basis: Math.round(basis * 10) / 10 } : {}),
    ...(unitG && unitG > 0 && unitG <= 5000 ? { unitG: Math.round(unitG * 10) / 10 } : {}),
    kcal, v, check,
  };
}

const n = { type: ['number', 'null'] };
const rowsOf = () => ({ type: 'object', properties: Object.fromEntries(LABEL_ROWS.map((k) => [k, n])), required: [...LABEL_ROWS], additionalProperties: false });
export const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    name: { type: ['string', 'null'] },
    basis: n, unit: { type: ['string', 'null'] }, total: n, count: n, kcal: n,
    rows: rowsOf(), pct: rowsOf(),
  },
  required: ['found', 'name', 'basis', 'unit', 'total', 'count', 'kcal', 'rows', 'pct'],
  additionalProperties: false,
};

export const LABEL_SYSTEM = `너는 식품 포장지의 '영양정보' 표를 보고 적힌 글자를 그대로 옮긴다. JSON 만 낸다.

규칙
- 적힌 것만 옮긴다. 계산하지 않고, 다른 줄에서 짐작하지 않고, 흐리거나 가려서 안 보이는 숫자는 null. 표에 없는 줄도 null. 0 이라고 적혀 있을 때만 0.
- found: 영양정보 표(열량과 성분 숫자)가 보이면 true. 음식 사진 · 원재료명만 있으면 false 에 나머지는 null.
- name: 같은 사진에 상품 이름이 보이면 그대로, 없으면 null.
- basis · unit: 옮긴 숫자가 몇 g(ml)당인지. "100g당" 이면 100 과 "g", "1회 제공량(30g)" 이면 30 과 "g", "총 내용량 500ml" 전체의 값이면 500 과 "ml". 표에 100g당 열과 총 내용량당 열이 둘 다 있으면 총 내용량당 열을 옮긴다. 무게가 안 적혀 있으면 둘 다 null.
- total: 총 내용량의 g(ml) 숫자. "총 내용량 200g(40g × 5개)" 이면 200. count: 그 안에 든 개수가 적혀 있으면(위의 예는 5) 그 수, 아니면 null.
- kcal: 열량. rows: 나트륨 na(mg) · 탄수화물 c · 당류 su · 식이섬유 fb · 지방 f · 트랜스지방 tf · 포화지방 sf(g) · 콜레스테롤 ch(mg) · 단백질 p(g). 열량 옆의 kJ 는 옮기지 않는다.
- pct: 같은 줄에 적힌 %(1일 영양성분 기준치에 대한 비율). 없으면 null.
- "1g 미만" 은 null, "0.5g 미만" 도 null.`;
