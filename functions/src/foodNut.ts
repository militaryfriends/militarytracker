/**
 * 영양 성분 곁표(12/23) — 음식표(foodDb)의 열쇠마다 탄수화물 · 지방 · 당류 · 나트륨 · 무기질 · 비타민 값.
 *
 * 음식표가 열량 · 단백질을 고른 바로 그 줄들에서 같은 방식으로 뽑았다(scripts/food-db/nut_sidecar.py).
 * 100g(ml) 당 값이고, 공식 자료에 없는 성분은 '없음'(undefined)이다 — 0 과 다르다.
 * 프랜차이즈 메뉴의 탄수화물 · 지방은 표시 의무가 없어 대부분 비어 있다. 그때는 열량에서 어림한다.
 * 브랜드 메뉴 · 상품의 무기질 · 비타민도 거의 없어, 같은 종류 일반 음식의 값으로 어림한다(12/24).
 * 어림한 성분은 est 에 이름을 적는다 — 화면은 공식 값과 구분해 보여야 한다.
 *
 * 음식표와 따로 둔 까닭: 사진 기록 · 코치가 켜질 때마다 읽는 음식표를 무겁게 하지 않으려고. 처음 쓸 때 한 번 읽는다(약 10MB).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import { foodDbKeySig, type DbFood } from './foodDb';

export const NUT_KEYS = ['c', 'f', 'su', 'fb', 'sf', 'tf', 'na', 'ch', 'ca', 'fe', 'ph', 'k', 'va', 'rt', 'bc', 'b1', 'b2', 'b3', 'vc', 'vd'] as const;
export type NutKey = (typeof NUT_KEYS)[number];
/** 성분 값 묶음 — 없는 성분은 열쇠가 없다 */
export type NutVals = Partial<Record<NutKey, number>>;

export interface FoodNut {
  /** 100g(ml) 당 */
  v: NutVals;
  /** 공식 값이 아니라 어림한 성분들 */
  est?: NutKey[];
  /** 자료 종류 — 분석 · 표시 · 재료표 계산 */
  gen?: 'lab' | 'label' | 'recipe';
}

interface Table {
  n: number;
  scale: number[];
  cols: Uint16Array[];
  flags: Uint8Array;
  /** 열쇠마다 어림 표시 — i 번째 비트 = NUT_KEYS[i] 가 어림 */
  est: Uint32Array;
  none: number;
}

let cache: Table | null | undefined;

function load(): Table | null {
  if (cache !== undefined) return cache;
  try {
    const dir = join(__dirname, '..', 'data');
    const head = JSON.parse(readFileSync(join(dir, 'foodNut.json'), 'utf8')) as {
      v: number; nRep: number; nEx: number; keys: string; none: number; nut: { k: string; scale: number }[];
    };
    if (head.v !== 2) throw new Error(`foodNut version ${head.v}`);
    const sig = foodDbKeySig();
    // 음식표만 새로 만들고 곁표를 안 만들면 줄 번호가 어긋난다 — 그때는 틀린 값을 주느니 없는 것으로
    if (!sig || sig.nRep !== head.nRep || sig.nEx !== head.nEx || sig.sig !== head.keys) throw new Error('foodNut keys do not match foodDb');
    if (head.nut.length !== NUT_KEYS.length || head.nut.some((x, i) => x.k !== NUT_KEYS[i])) throw new Error('foodNut nutrient list changed');
    const bin = gunzipSync(readFileSync(join(dir, 'foodNut.bin.gz')));
    const n = head.nRep + head.nEx;
    if (bin.length !== n * 2 * head.nut.length + n + n * 4) throw new Error(`foodNut size ${bin.length}`);
    const cols = head.nut.map((_, i) => {
      const a = new Uint16Array(n);
      const at = i * n * 2;
      for (let j = 0; j < n; j++) a[j] = bin.readUInt16LE(at + j * 2);
      return a;
    });
    const fAt = n * 2 * head.nut.length;
    const est = new Uint32Array(n);
    for (let j = 0; j < n; j++) est[j] = bin.readUInt32LE(fAt + n + j * 4);
    cache = { n, scale: head.nut.map((x) => x.scale), cols, flags: new Uint8Array(bin.subarray(fAt, fAt + n)), est, none: head.none };
  } catch (e) {
    console.error('foodNut load failed', e);
    cache = null;
  }
  return cache;
}

const GEN = [undefined, 'lab', 'label', 'recipe'] as const;

/**
 * 원본 표의 값이 틀린 것 — 회덮밥 · 마파두부 같은 15가지의 비타민 B1 이 100g 에 3mg 을 넘어 한 끼에 하루치의 6배로 보였다(12/31).
 * 가장 많은 축인 돼지고기가 1mg 안팎이다. 넘는 값은 '모름'으로 둔다
 */
const TOO_MUCH: Partial<Record<NutKey, number>> = { b1: 3 };

/** 음식표에서 찾은 음식의 나머지 성분(100g 당). 곁표가 없거나 이 음식에 아무 값도 없으면 undefined */
export function foodNut(d: Pick<DbFood, 'i'> | undefined): FoodNut | undefined {
  const i = d?.i;
  if (i == null) return undefined;
  const t = load();
  if (!t || i < 0 || i >= t.n) return undefined;
  const v: NutVals = {};
  let any = false;
  for (let c = 0; c < NUT_KEYS.length; c++) {
    const raw = t.cols[c][i];
    if (raw === t.none) continue;
    if (raw / t.scale[c] > (TOO_MUCH[NUT_KEYS[c]] ?? Infinity)) continue;
    v[NUT_KEYS[c]] = raw / t.scale[c];
    any = true;
  }
  if (!any) return undefined;
  const fl = t.flags[i];
  const gen = GEN[(fl >> 4) & 3];
  const m = t.est[i];
  const est = m ? NUT_KEYS.filter((k, c) => (m >>> c) & 1 && v[k] != null) : [];
  return { v, ...(est.length ? { est } : {}), ...(gen ? { gen } : {}) };
}

/** 100g 당 값 × (단위 1 의 무게 ÷ 100) — 기록 항목에 넣는 '단위 1 당' 묶음. 유효 숫자 4자리 */
export function nutPerUnit(nut: FoodNut | undefined, gramsPerUnit: number): NutVals | undefined {
  if (!nut || !Number.isFinite(gramsPerUnit) || gramsPerUnit <= 0) return undefined;
  const out: NutVals = {};
  for (const k of NUT_KEYS) {
    const x = nut.v[k];
    if (x == null) continue;
    out[k] = Number(((x * gramsPerUnit) / 100).toPrecision(4));
  }
  return out;
}
