/**
 * 2025 한국인 영양소 섭취기준(보건복지부 · 한국영양학회, 2025-12-31 고시 · 정오표 3차 2026-03-16 반영) — 성별 · 나이별 하루 기준.
 * 원문 요약표를 옮긴 값이다: https://www.kns.or.kr (국문 요약표 PDF). 앱이 기록하는 성분만 싣는다.
 *
 * 기준의 종류가 다르다 — 화면에서도 구분해 적는다.
 *  · rda 권장섭취량: 거의 모든 사람의 필요량을 채우는 양          · ai 충분섭취량: 필요량을 정할 자료가 모자라 건강한 사람이 먹는 양으로 정한 것
 *  · cdrr 만성질환위험감소섭취량(나트륨): 이보다 줄이면 좋은 양   · limit 권고 상한(콜레스테롤 · 포화지방 · 총당류)
 * 상한(ul)은 하루 넘었다고 탈이 나는 양이 아니라 '오래 이보다 많이 먹지 않는 것이 좋은 양'이다.
 * 비타민 A · 니아신의 상한은 레티놀 · 보충제 니아신에만 해당해 음식 합계와 견줄 수 없다 — 싣지 않는다.
 * 임신 · 수유 부가량은 앱이 묻지 않으므로 적용하지 않는다(화면에 적는다). 11세 아래는 앱 대상이 아니다.
 */
import type { NutKey } from './mealNut';

export type RefKind = 'rda' | 'ai' | 'cdrr' | 'limit';
export interface NutRef {
  /** 하루 기준량 — NUT_META 의 단위 */
  v: number;
  kind: RefKind;
  /** 상한섭취량(있는 것만) */
  ul?: number;
}
export interface Who { sex: 'male' | 'female'; age: number }

/** 나이 칸의 시작 나이 */
const BANDS = [12, 15, 19, 30, 50, 65, 75] as const;
type Row = readonly [number, number, number, number, number, number, number];
const all = (v: number): Row => [v, v, v, v, v, v, v];
interface Def { kind: RefKind; m: Row; f: Row; ulM?: Row; ulF?: Row }

export const KDRI: Partial<Record<NutKey, Def>> = {
  fb: { kind: 'ai', m: [25, 25, 30, 30, 30, 30, 30], f: [20, 20, 20, 20, 25, 25, 25] },
  va: { kind: 'rda', m: [750, 850, 800, 800, 750, 700, 700], f: [650, 650, 650, 650, 600, 600, 600] },
  vd: { kind: 'ai', m: [10, 10, 10, 10, 10, 15, 15], f: [10, 10, 10, 10, 10, 15, 15], ulM: all(100), ulF: all(100) },
  vc: { kind: 'rda', m: [90, 100, 100, 100, 100, 100, 100], f: [90, 100, 100, 100, 100, 100, 100], ulM: [1400, 1600, 2000, 2000, 2000, 2000, 2000], ulF: [1400, 1600, 2000, 2000, 2000, 2000, 2000] },
  b1: { kind: 'rda', m: [1.1, 1.3, 1.2, 1.2, 1.2, 1.1, 1.1], f: [1.1, 1.1, 1.1, 1.1, 1.1, 1.0, 0.8] },
  b2: { kind: 'rda', m: [1.5, 1.7, 1.5, 1.5, 1.5, 1.4, 1.4], f: [1.2, 1.2, 1.2, 1.2, 1.2, 1.1, 1.0] },
  b3: { kind: 'rda', m: [14, 16, 14, 14, 14, 13, 12], f: [14, 13, 13, 13, 13, 12, 11] },
  ca: { kind: 'rda', m: [950, 800, 800, 800, 800, 800, 800], f: [850, 700, 650, 650, 750, 750, 750], ulM: [3000, 3000, 3000, 2500, 2500, 2500, 2500], ulF: [2500, 2500, 2500, 2000, 2000, 2000, 2000] },
  ph: { kind: 'rda', m: [1200, 1100, 650, 650, 650, 650, 650], f: [1100, 1000, 650, 650, 650, 650, 650], ulM: [3500, 3500, 3500, 3500, 3500, 3500, 3000], ulF: [3500, 3500, 3500, 3500, 3500, 3500, 3000] },
  k: { kind: 'ai', m: all(3500), f: all(3500) },
  fe: { kind: 'rda', m: [11, 11, 8, 8, 8, 8, 7], f: [13, 12, 12, 12, 7, 6, 6], ulM: [40, 45, 45, 45, 45, 45, 45], ulF: [40, 45, 45, 45, 45, 45, 45] },
  na: { kind: 'cdrr', m: [2300, 2300, 2300, 2300, 2300, 1900, 1800], f: [2300, 2300, 2300, 2300, 2300, 1900, 1800] },
};

export function ageBand(age: number): number | null {
  if (!Number.isFinite(age) || age < BANDS[0]) return null;
  let i = 0;
  while (i + 1 < BANDS.length && age >= BANDS[i + 1]) i++;
  return i;
}

/**
 * 이 사람의 하루 기준. kcal = 하루 목표 열량 — 비율로 정해진 기준(당류 20% · 포화지방 7%)을 g 으로 바꿀 때만 쓴다.
 * 나이를 모르거나 기준이 없는 성분은 null.
 */
export function refOf(k: NutKey, who: Who, kcal: number): NutRef | null {
  const b = ageBand(who.age);
  if (b == null) return null;
  const adult = who.age >= 19;
  if (k === 'ch') return adult ? { v: 300, kind: 'limit' } : null; // 콜레스테롤 권고는 19세 이상만 있다
  if (k === 'su') return kcal > 0 ? { v: Math.round((kcal * 0.2) / 4), kind: 'limit' } : null;
  if (k === 'sf') return kcal > 0 ? { v: Math.round((kcal * (adult ? 0.07 : 0.08)) / 9), kind: 'limit' } : null;
  const d = KDRI[k];
  if (!d) return null;
  const ul = (who.sex === 'female' ? d.ulF : d.ulM)?.[b];
  return { v: (who.sex === 'female' ? d.f : d.m)[b], kind: d.kind, ...(ul ? { ul } : {}) };
}

/** 넘지 않는 쪽이 좋은 기준인가(나트륨 · 당류 …) — 막대 색과 문구가 반대가 된다 */
export const isCap = (kind: RefKind): boolean => kind === 'cdrr' || kind === 'limit';

export const REF_NAME: Record<RefKind, string> = {
  rda: '권장섭취량', ai: '충분섭취량', cdrr: '만성질환위험감소섭취량', limit: '권고 상한',
};
