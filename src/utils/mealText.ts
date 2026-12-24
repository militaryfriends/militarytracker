/**
 * 식단 기록에서 손으로 적은 글 · 숫자 읽기(2026-12-25 엣지 점검) — 화면 여러 곳이 같은 규칙을 쓴다.
 * 순수 함수만 둔다(npm test 로 돈다).
 */
import type { MealEntryItem } from '../types';

/** 한 끼에 기록되는 음식 수 — mealService cleanItems · firestore.rules validMeal 과 같은 값 */
export const MEAL_ITEMS_MAX = 12;
/** 한 끼 합계의 한도 — firestore.rules validMeal(kcal < 20000 · p < 2000)과 같은 값. 넘으면 서버가 저장을 거절한다 */
export const MEAL_KCAL_MAX = 20_000;
export const MEAL_P_MAX = 2_000;

/** 합계가 저장 한도를 넘는가 */
export const mealTooBig = (items: readonly Pick<MealEntryItem, 'kcal' | 'p'>[]): boolean =>
  items.reduce((a, b) => a + b.kcal, 0) >= MEAL_KCAL_MAX || items.reduce((a, b) => a + b.p, 0) >= MEAL_P_MAX;

const OPEN = '([{（［【';
const CLOSE = ')]}）］】';

/**
 * '김치찌개, 밥 1공기 그리고 계란' → 음식 이름 줄들(쉼표 · 가운뎃점 · + · 줄바꿈 · '그리고/하고/및'으로 나눈다).
 *  · 숫자 속 쉼표는 나누는 자리가 아니다 — '우유 1,000ml' 는 한 줄(1000ml)
 *  · 괄호 속은 나누지 않는다 — '편의점 도시락(닭 · 제육)' 은 한 줄. 닫지 않은 괄호는 괄호로 보지 않는다
 * 개수는 자르지 않는다 — 한 끼 한도(MEAL_ITEMS_MAX)를 넘으면 부르는 화면이 알린다(전에는 13번째부터 말없이 빠졌다).
 */
export function splitFoods(text: string): string[] {
  const s = text
    .replace(/(\d)[,，](?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d)[,，](?=\d)/g, '$1.');
  const opens = [...s].filter((c) => OPEN.includes(c)).length;
  const paired = opens > 0 && opens === [...s].filter((c) => CLOSE.includes(c)).length;
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (const c of s) {
    if (paired && OPEN.includes(c)) depth += 1;
    else if (paired && CLOSE.includes(c)) depth = Math.max(0, depth - 1);
    if (!depth && /[,，、\r\n·・+＋;；]/.test(c)) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out
    .flatMap((x) => (paired && /[([{（［【]/.test(x) ? [x] : x.split(/\s그리고\s|\s하고\s|\s및\s/)))
    .map((x) => x.trim().replace(/^(그리고|하고)\s+/, ''))
    .filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/**
 * 칸에 적은 숫자 읽기 — 숫자 아닌 글자는 버린다. 쉼표는 천 단위면 떼고(1,200), 아니면 소수점으로 본다(0,5 — 소수점 자판이 쉼표인 기기).
 * 전각 숫자(０-９)도 읽는다. 읽을 수 없으면 NaN, 빈 칸이면 undefined.
 */
export function readNum(text: string): number | undefined {
  const s = text.normalize('NFKC').replace(/\s/g, '')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/,/g, '.')
    .replace(/[^\d.]/g, '');
  if (!s) return undefined;
  const n = Number(s.endsWith('.') ? s.slice(0, -1) : s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
