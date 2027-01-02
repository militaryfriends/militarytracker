/**
 * 부대 식단 — 이름 다듬기 · 읽기 · 성분 붙이기(순수 함수, npm test 로 돈다). 받기 · 저장 · 콜러블은 mess.ts. (2026-12-25)
 */
import { findFood } from './foodDb';
import { foodNut, nutPerUnit, NUT_KEYS, NutKey, NutVals } from './foodNut';

/** 시트를 받고 읽는 것은 앱과 같은 파일(src/utils/messSheet.ts) */
export * from './engine/messSheet';

export interface MessItem { n: string; kcal: number; /** 추정 단백질(g) — 같은 이름 음식을 못 찾으면 없다 */ p?: number; x?: NutVals; xe?: NutKey[] }

/**
 * 급식에만 쓰는 이름 → 같은 음식. 이름 그대로 맞는 음식이 없을 때만 본다 —
 * '우삼겹버섯볶음'이 이름 끝의 '버섯볶음' 값(단백질 적음)이 되거나, '돈육마늘간장볶음'이 아예 비지 않게.
 */
const SAME: [RegExp, string][] = [
  [/(소시지|비엔나|프랑크).*(볶음|조림|구이)/, '소시지볶음'],
  [/스크램블|오믈렛/, '스크램블드에그'],
  [/(우삼겹|쇠고기|소고기|우육|차돌).*볶음/, '소고기볶음'],
  [/(돈육|돼지고기|제육|대패).*(볶음|불고기|조림)/, '제육볶음'],
  [/(닭|치킨).*(볶음|조림)|닭꼬치/, '닭갈비'],
  [/떡갈비/, '떡갈비'], [/너비아니/, '너비아니'], [/랑땡/, '동그랑땡'], [/미트볼/, '미트볼'], [/(오징어|주꾸미|쭈꾸미|낙지).*볶음/, '오징어볶음'],
  [/어묵.*(볶음|조림)/, '어묵볶음'], [/연두부/, '연두부'], [/두부.*(양념|구이|부침)/, '두부'], [/콘치즈/, '콘치즈'], [/청포묵/, '청포묵무침'], [/도토리묵/, '도토리묵'],
  [/^맛김/, '조미김'], [/[사샤]인머스[켓캣]/, '샤인머스캣'], [/참다래/, '키위'], [/시리얼/, '시리얼'], [/^(청량음료|탄산음료|코카콜라음료)/, '탄산음료'], [/(국물|장국)$/, '장국'],
];
function sameFood(n: string) {
  const d = findFood(n);
  if (d?.exact) return d;
  const to = SAME.find(([re]) => re.test(n))?.[1];
  return (to ? findFood(to) : undefined) ?? d;
}

/** 한 사람 몫으로 보는 가장 큰 무게(g) — 국 · 탕 한 그릇 */
const MAX_SERVING_G = 700;

/** 메뉴 하나에 성분을 붙인다 — 열량은 식단표 값 그대로, 나머지는 같은 음식의 '열량 대비' 비율 */
export function messItem([n, kcal]: [string, number]): MessItem {
  const d = sameFood(n);
  if (!d || !(d.kcal > 0)) return { n, kcal };
  // 기름진 고기가 든 국은 열량만으로 되짚으면 꼬리곰탕 한 그릇이 2kg(단백질 91g)이 된다 — 한 그릇은 700g 까지만
  const grams = Math.min((kcal / d.kcal) * 100, MAX_SERVING_G);
  const x = nutPerUnit(foodNut(d), grams);
  return {
    n, kcal, p: Number(((d.p * grams) / 100).toFixed(1)),
    ...(x && Object.keys(x).length ? { x, xe: NUT_KEYS.filter((k) => x[k] != null) } : {}),
  };
}
