/* i18n-skip-file (음식 이름을 가려내는 낱말뿐이다. 화면에 나가는 글은 data/coachTalk.ts) */
/**
 * 2D 코치가 "점심은 비빔밥 드셨네요" 라고 말할 때 부를 이름 하나(12/29). 그 끼니에서 열량이 가장 큰 음식이다.
 * 어색하거나 틀리게 들릴 것이면 부르지 않는다(null): 밥뿐인 끼니 · 술 · 너무 긴 이름 · 숫자나 기호가 든 상품 이름 · 못 먹는 음식으로 적어 둔 것 · 앱 언어와 글자가 다른 이름.
 * 기기 안에서만 쓴다. AI 로 보내지 않는다. 순수 함수.
 */
import type { MealEntryItem } from '../types';

const RICE = /^(?:공기|흰쌀|쌀|흰|현미|잡곡|보리|콩|즉석|햇|맨)?\s?밥$|^(?:white |brown |steamed |cooked )*rice$|^(?:白|玄|雑穀)?(?:ご飯|ごはん|米)$|^ライス$|^(?:白|糙|杂粮)?米?饭$/i;
const DRINK = /소주|맥주|와인|막걸리|위스키|하이볼|칵테일|사케|보드카|청주|샴페인|\b(?:beer|wine|soju|whisky|whiskey|sake|vodka|cocktail|highball|makgeolli|champagne|lager|ale|gin|rum|tequila)\b|ビール|ワイン|焼酎|日本酒|ウイスキー|ハイボール|カクテル|チューハイ|サワー|啤酒|白酒|红酒|葡萄酒|烧酒|威士忌|鸡尾酒|清酒/i;
const HANGUL = /[가-힣]/;
const WIDE = /[가-힣ぁ-んァ-ヶ一-鿿]/;

export function dishOf(items: readonly Pick<MealEntryItem, 'n' | 'kcal'>[], avoid: RegExp | null, show: (n: string) => string, lang: string): string | null {
  // 못 먹는 음식으로 적어 둔 것이 든 끼니는 아예 이야기하지 않는다
  if (avoid && items.some((i) => avoid.test(i.n))) return null;
  const list = items.map((i) => ({ n: show(i.n).replace(/\([^)]*\)|\[[^\]]*\]|（[^）]*）/g, ' ').replace(/\s+/g, ' ').trim(), kcal: i.kcal }))
    .filter((i) => i.n && !RICE.test(i.n)).sort((a, b) => b.kcal - a.kcal);
  const top = list[0];
  const all = list.reduce((a, i) => a + i.kcal, 0);
  // 여러 가지를 조금씩 먹었으면 하나를 대표로 부르지 않는다
  if (!top || top.kcal < 50 || top.kcal < all * 0.35) return null;
  const { n } = top;
  if (DRINK.test(n) || /[^\p{L}\p{M}\s'’&ー-]/u.test(n) || n.length > (WIDE.test(n) ? 10 : 22)) return null;
  if (lang === 'ko' ? !HANGUL.test(n) : HANGUL.test(n)) return null;
  return n;
}
