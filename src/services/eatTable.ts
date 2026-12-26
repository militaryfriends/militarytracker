/**
 * 골라 담기의 표(12/26) — 첫째 표(eatGuide.json)와 더한 브랜드의 둘째 표(eatMore.json)를 한 벌로 이어 준다.
 *
 * 앱을 켤 때는 어느 것도 읽지 않는다. 골라 담기를 열면 브랜드 이름(eatKinds.json, 몇 KB)만 읽고,
 * 큰 두 표는 찾기 표를 만들 때나 글로 적은 음식을 서버가 못 찾았을 때 처음 한 번 읽는다.
 * 재료만 쓰는 곳(app/nutrition.tsx)은 첫째 표만 읽는다.
 */
import { joinTables, type BrandKind, type EatData, type EatMore } from '../utils/eatGuide';

/** 아직 읽지 않은 표 */
export const NO_TABLE: EatData = { v: '', brands: [], dishes: [], staples: {}, sets: { home: [], solo: [], cvs: [] }, micro: { k: [], t: [], n: [] } };

let table: EatData | null = null;
export function eatTable(): EatData {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  table ??= joinTables(require('../data/eatGuide.json') as EatData, require('../data/eatMore.json') as EatMore);
  return table;
}

/** 업종마다의 브랜드 이름 — 매장이 많은 곳부터 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const brandKinds = (): BrandKind[] => require('../data/eatKinds.json') as BrandKind[];
