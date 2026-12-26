/**
 * 글로 적은 브랜드 메뉴를 골라 담기의 표(eatGuide.json)에서 찾는다(12/25).
 *
 * 서버 음식표에는 식약처에 올라온 브랜드만 있어 'BHC 치즈볼' · '이삭토스트 햄치즈'가 0kcal 로 적혔는데, 앱의 골라 담기에는 그 메뉴가 있다.
 * 서버가 못 찾은 줄(miss)만 본다. 이름이 통째로 같을 때만 — 비슷한 메뉴로 바꿔 적지 않는다.
 * 순수 함수만 둔다(npm test 로 돈다).
 */
import type { MealEntryItem } from '../types';
import { toItem, toMealItems, wholeBird, type EatData } from './eatGuide';
import { BRAND_ALIAS, brandKeys, splitBrand } from './eatSearch';
import { switchUnit } from './mealUnit';
import { findKey } from './foodFind';

/** 이름 끝의 양 — 숫자 · 한글 수 + 세는 말 */
const QTY = /\s*(\d+(?:\.\d+)?|한|두|세|네|반)\s*(g|그램|ml|개|조각|마리|판|잔|컵|인분|세트|줄|봉지)?$/i; // i18n-skip
const KO: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 반: 0.5 }; // i18n-skip

/** 샌드위치 길이 — 표의 값은 15cm 하나 기준이라 30cm 는 두 개로 센다('서브웨이 에그마요 15cm' 를 못 찾았다, 12/26) */
const CM = /\s*(15|30)\s?(?:cm|센티|센치)$/i; // i18n-skip

function split(text: string): { name: string; n?: number; u?: string } {
  const s = text.trim();
  const cm = CM.exec(s);
  if (cm && s.slice(0, cm.index).trim()) return { name: s.slice(0, cm.index).trim(), n: cm[1] === '30' ? 2 : 1, u: '개' }; // i18n-skip
  const m = QTY.exec(s);
  const name = m ? s.slice(0, m.index).trim() : s;
  if (!m || !name || (!m[2] && !/^\d/.test(m[1]))) return { name: s };
  return { name, n: KO[m[1]] ?? Number(m[1]), u: m[2] };
}

/** 자주 찾는 브랜드 이름으로 시작하는 줄인가 — 그러면 서버의 이름 끝 맞춤('BHC 콜팝치킨' → 치킨 반 마리)보다 그 메뉴의 값이 낫다 */
const LIGHT = brandKeys(Object.keys(BRAND_ALIAS));
export const saysBrand = (text: string): boolean => { const h = splitBrand(LIGHT, text); return !!h && h.rest.length > 0; };

/** 한 줄 → 그 브랜드 메뉴의 기록 한 줄. 표에 그 이름이 없으면 null */
export function guideItem(data: EatData, text: string): MealEntryItem | null {
  const tries = [{ name: text.trim() } as ReturnType<typeof split>, split(text)];
  for (const t of tries) {
    const k = findKey(t.name);
    if (k.length < 3) continue;
    const hit = splitBrand(brandKeys(data.brands.map((b) => b.n)), t.name);
    for (const b of data.brands) {
      if (hit && b.n !== hit.brand) continue;
      const r = b.i.find((x) => { const nk = findKey(x[0]); return hit ? hit.rest.length > 0 && nk === hit.rest || nk === k : nk === k; });
      if (!r) continue;
      const it = toItem(r);
      const chicken = b.c === 'chicken' && wholeBird(it, true);
      const n = t.n && t.n > 0 ? t.n : undefined;
      // 이름만 적었으면 한 판 · 한 마리는 절반(피자는 두 조각), 100g당 값뿐인 치킨은 반 마리(440g), 닭가슴살 같은 포장 식품은 100g(한 팩)
      let q = it.whole ? (/피자/.test(it.n) || b.c === 'pizza' ? 0.25 : 0.5) : it.per100 ? (chicken ? 4.4 : it.k === 'm' && b.c !== 'pack' ? 2 : 1) : 1; // i18n-skip — 메뉴 이름에서 찾는 말
      if (n && t.u && /^(g|그램|ml)$/i.test(t.u) && it.g > 0) q = n / it.g; // i18n-skip
      else if (n && it.whole) q = t.u === '조각' ? n / 8 : n; // i18n-skip
      else if (n && it.per100) q = chicken && t.u === '마리' ? n * 8.8 : chicken && t.u === '조각' ? n * 0.9 : n; // i18n-skip
      else if (n && n <= 20) q = n;
      const [item] = toMealItems([{ it, q }], b.n, data.micro);
      if (!item) return null;
      const out: MealEntryItem = { ...item, sure: n ? 'mid' : 'low' };
      // 100g당 값뿐인 치킨도 조각 · 마리로 고칠 수 있게(한 마리 880g · 한 조각 90g — 서버와 같은 값)
      return chicken && it.per100 && !(t.u && /^(g|그램)$/i.test(t.u)) ? switchUnit({ ...out, us: { 조각: 90, 마리: 880, g: 1 } }, t.u === '조각' ? '조각' : '마리') : out; // i18n-skip
    }
  }
  return null;
}
