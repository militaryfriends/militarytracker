/**
 * 바코드로 상품 찾기 콜러블(2026-12-24) — 식단 기록의 '바코드로 담기'.
 *
 * 기본은 꺼짐 — Firestore serverConfig/barcode { enabled: true } 문서가 있어야 켜진다.
 * 꺼져 있으면 { enabled: false } 만 돌려주고 앱은 들어가는 버튼을 보이지 않는다(폰 확인 뒤 대표가 켠다).
 *
 * 표: functions/data/barcode.tsv.gz (scripts/food-db/barcode/build_barcode.py) — '바코드 → 상품 이름'만 담는다.
 * 숫자(열량 · 단백질 · 나머지 성분)는 사진 기록과 같은 음식표(foodDb · foodNut)에서 읽는다 — AI 를 부르지 않는다.
 *  · 바코드: 상품 이름이 음식표에 '그대로' 있을 때만 값을 준다(이름 끝만 맞는 값은 쓰지 않는다 — 같은 말로 끝나는 다른 상품).
 *  · 이름으로 찾기(name): 음식표 찾기 그대로(이름 그대로 → 이름 끝). 그대로가 아니면 exact: false 로 알린다.
 * 표에 없는 바코드 · 값이 없는 상품은 앱이 이름으로 찾기 · 직접 적기로 넘긴다.
 */
import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { join } from 'path';
import { db, requireAuth } from './entitlement';
import { findFood, DbFood } from './foodDb';
import { foodNut, nutPerUnit, NutKey, NutVals } from './foodNut';

const opts = { region: 'asia-northeast3', maxInstances: 10, timeoutSeconds: 20, memory: '512MiB' as const };

/** 8 · 12 · 13자리(와 0으로 시작하는 14자리) 바코드 → 13자리. 검증 숫자가 틀리면 null */
export function gtin13(raw: string): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return null;
  let sum = 0;
  for (let i = d.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += (d.charCodeAt(i) - 48) * w;
  if ((10 - (sum % 10)) % 10 !== d.charCodeAt(d.length - 1) - 48) return null;
  if (d.length === 14) {
    if (d[0] !== '0') return null; // 묶음 단위(박스) 바코드
    d = d.slice(1);
  }
  return d.padStart(13, '0');
}

export interface BarHit {
  code: string;
  name: string;
  maker: string;
  /** 음식표에서 찾을 이름(상품 이름과 다를 때만) */
  look: string;
  /** 음식표에 이름은 있지만 같은 이름 다른 상품이라 값을 쓰지 않는다 */
  skip: boolean;
}

interface Table { text: string; at: Int32Array }
let table: Table | null | undefined;

function load(): Table | null {
  if (table !== undefined) return table;
  try {
    const text = gunzipSync(readFileSync(join(__dirname, '..', 'data', 'barcode.tsv.gz'))).toString('utf8');
    const at: number[] = [];
    for (let i = 0; i < text.length; i = text.indexOf('\n', i) + 1) {
      at.push(i);
      if (text.indexOf('\n', i) < 0) break;
    }
    table = { text, at: Int32Array.from(at) };
  } catch {
    table = null;
  }
  return table;
}

/** 표 크기(시험 · 로그용) */
export function barcodeTableSize(): number {
  return load()?.at.length ?? 0;
}

/** 13자리 바코드 → 표의 줄. 줄은 바코드 순이라 반씩 좁혀 찾는다 */
export function findBarcode(code: string): BarHit | undefined {
  const t = load();
  if (!t || code.length !== 13) return undefined;
  let lo = 0, hi = t.at.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = t.at[mid];
    const c = t.text.slice(s, s + 13);
    if (c === code) {
      const end = t.text.indexOf('\n', s);
      const f = t.text.slice(s, end < 0 ? undefined : end).split('\t');
      // 표의 이름 끝에 붙은 '(생산중단)' 은 보이지 않는다 — 매대에는 아직 있을 수 있다
      return { code, name: (f[1] ?? '').replace(/\s*\(생산중단\)\s*/g, ' ').trim(), maker: f[2] ?? '', look: f[3] ?? '', skip: f[4] === '1' };
    }
    if (c < code) lo = mid + 1; else hi = mid - 1;
  }
  return undefined;
}

/** 기록에 담을 한 줄 — 단위 1 당 값. 앱이 양을 곱한다 */
export interface BarItem {
  n: string;
  u: string;
  /** 처음 보여 줄 양(1개 · 100g) */
  q: number;
  k1: number;
  p1: number;
  /** 단위 1 의 무게(g · ml) — 개 단위일 때만 */
  g1?: number;
  /** 마실 것(g1 이 ml) */
  ml?: boolean;
  x?: NutVals;
  xe?: NutKey[];
}

/** 음식표 줄 → 기록 한 줄. 1개 무게를 아는 상품은 '개', 모르면 100g(ml) 기준. 마른 면인데 1개 무게를 모르면 주지 않는다 */
export function itemOf(name: string, d: DbFood): BarItem | undefined {
  if (!(d.kcal >= 0) || !(d.p >= 0)) return undefined;
  const nut = foodNut(d);
  const more = (g: number) => {
    const x = nutPerUnit(nut, g);
    return x ? { x, ...(nut?.est ? { xe: nut.est } : {}) } : {};
  };
  if (d.exact && d.piece && d.piece.g > 0) {
    const g = d.piece.g;
    return { n: name, u: d.piece.u, q: 1, k1: (d.kcal * g) / 100, p1: (d.p * g) / 100, g1: g, ...(d.ml ? { ml: true } : {}), ...more(g) };
  }
  if (d.dry) return undefined;
  return { n: name, u: d.ml ? 'ml' : 'g', q: 100, k1: d.kcal / 100, p1: d.p / 100, ...more(1) };
}

export interface BarAnswer {
  enabled: boolean;
  /** 표에 있는 바코드인가 · 이름으로 찾았나 */
  found?: boolean;
  name?: string;
  maker?: string;
  item?: BarItem;
  /** 이름으로 찾기에서: 이름 그대로 맞았나(false 면 이름 끝이 같은 음식의 값) */
  exact?: boolean;
}

/** 바코드 → 답(순수 함수 — 시험용) */
export function answerCode(raw: string): Omit<BarAnswer, 'enabled'> {
  const code = gtin13(raw);
  if (!code) return {};
  const hit = findBarcode(code);
  if (!hit) return { found: false };
  const d = hit.skip ? undefined : findFood(hit.look || hit.name);
  const item = d?.exact ? itemOf(hit.name, d) : undefined;
  return { found: true, name: hit.name, ...(hit.maker ? { maker: hit.maker } : {}), ...(item ? { item } : {}) };
}

/** 이름 → 답 */
export function answerName(raw: string): Omit<BarAnswer, 'enabled'> {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return {};
  const d = findFood(name);
  const item = d ? itemOf(name, d) : undefined;
  return item ? { found: true, name, item, exact: !!d?.exact } : { found: false, name };
}

export const barcodeLookup = onCall(
  opts,
  async (req: CallableRequest<{ code?: string; name?: string }>): Promise<BarAnswer> => {
    requireAuth(req);
    const cfg = (await db.collection('serverConfig').doc('barcode').get()).data();
    if (cfg?.enabled !== true) return { enabled: false };
    if (typeof req.data?.name === 'string' && req.data.name.trim()) return { enabled: true, ...answerName(req.data.name) };
    return { enabled: true, ...answerCode(String(req.data?.code ?? '')) };
  },
);
