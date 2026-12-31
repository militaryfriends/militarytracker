/**
 * 내 식단(평소 먹을 끼니)을 지금의 '못 먹는 음식'에 맞춰 보기(12/28).
 * 짜 둔 뒤에 못 먹는 음식을 바꿔도 식단 탭이 그 음식을 '이대로 먹었어요'로 내밀고 있었다(생선을 넣어도 저녁에 '구운 생선').
 * 적어 둔 글은 고치지 않는다 — 권할 때만 빼서, 못 먹는 음식을 다시 지우면 원래대로 보인다.
 * 거르는 표는 AI 식단 · 코치 식단 카드와 같고(utils/allergy.ts), 나누는 방식은 '이대로 먹었어요'와 같다(utils/mealText.ts splitFoods)
 * — 손으로 적은 식단은 줄바꿈 · 가운뎃점 · 괄호 · 1,000ml 가 들어 있어 쉼표로만 나누면 끼니가 통째로 비거나 글이 깨진다.
 */
import type { DietPlan } from '../types';
import { allergyRegex } from './allergy';
import { splitFoods } from './mealText';

/**
 * 프로필에 적은 '못 먹는 음식' → 거를 표. 음식이 아닌 짧은 말은 덜고 본다 —
 * '가리는 거 없음'의 '거'가 그릭요거트 · 햄버거를, '안 가려요'의 '안'이 안심을 걸었다(12/28 검수).
 */
const NOT_FOOD = /(^|[\s·,，、/])(?:거|건|다|단|안|음식|[a-z]{1,2})(?=$|[\s·,，、/])/gi;
export const avoidOf = (raw: string | null | undefined): RegExp | null => allergyRegex((raw ?? '').replace(NOT_FOOD, '$1'));

/** 생선회가 아닌 '회' — '프로틴 1회분' · '회사 구내식당'. 숫자와 띄어 쓴 회('계란 2 회덮밥')는 다음 음식이다 */
const NOT_SASHIMI = /회사|회식|회관|회의|회복|\d회(?:분|씩|용|당)?(?![가-힣])|\d 회분/g;
/**
 * 땅콩 · 견과가 흔히 섞이는 가공식품 — 땅콩 알레르기 회원에게 골라 담기가 단백질바를 권했다(12/31).
 * 코치 답을 거르는 데에는 쓰지 않는다: '성분표를 확인하고 고르세요' 까지 지우게 된다.
 */
const NUT_BAR = /(?:단백질|프로틴|에너지|시리얼|초코|뉴트리션)\s?바(?![가-힣])|시리얼|뮤즐리|protein bar|energy bar|cereal|muesli/i;
export const mayHave = (text: string, avoid: RegExp | null): boolean => hasAvoid(text, avoid) || (!!avoid && avoid.test('땅콩') && NUT_BAR.test(text)); // i18n-skip

/** 그 글에 못 먹는 음식이 들어 있나 */
export const hasAvoid = (text: string, avoid: RegExp | null): boolean => !!avoid && avoid.test(text.replace(NOT_SASHIMI, ' '));

/** 그 끼니에서 권하지 않는 음식 이름들('구운 생선 · 어묵국'). 없으면 '' */
export const leftOut = (menu: string, avoid: RegExp | null): string =>
  (hasAvoid(menu, avoid) ? splitFoods(menu).filter((x) => hasAvoid(x, avoid)).join(' · ') : '');

/** 그 끼니에서 먹을 수 있는 것만. 걸리는 것이 없으면 적은 글 그대로, 다 걸리면 '' */
export function menuToEat(menu: string, avoid: RegExp | null): string {
  if (!hasAvoid(menu, avoid)) return menu;
  const foods = splitFoods(menu);
  const ok = foods.filter((x) => !hasAvoid(x, avoid));
  // 일본어 · 중국어로 '、'로 이어 쓴 식단은 그 모양 그대로
  return ok.length === foods.length ? menu : ok.join(/[、，]/.test(menu) && !/[+,]/.test(menu) ? '、' : ' + ');
}

/** 권할 식단 — 못 먹는 것이 든 끼니만 그 음식을 뺀다. 바꿀 것이 없으면 받은 그대로 */
export function planToEat(plan: DietPlan | null, avoid: RegExp | null): DietPlan | null {
  if (!plan || !plan.meals.some((m) => menuToEat(m.m, avoid) !== m.m)) return plan;
  return { ...plan, meals: plan.meals.map((m) => ({ ...m, m: menuToEat(m.m, avoid) })) };
}
