/**
 * 부대 급식에 맞춘 하루 식단(1/2 회원 의견 "군인이라 식단 조절이 아예 안 됩니다").
 * 메뉴를 고를 수 없는 사람에게 닭가슴살 샐러드를 짜 주면 쓸 수가 없다. 메뉴는 그대로 두고 덜 받는 양(밥 · 국물 · 튀김)과 PX 에서 사는 것만 정한다.
 * AI 를 부르지 않는다. 숫자는 모두 음식표 값이라 '이대로 먹었어요'로 적으면 같은 숫자가 기록된다(시험이 서버 표와 맞춰 본다).
 * 순수 함수. 화면 글은 부르는 쪽이 아니라 여기서 만든다(services/aiService.generateDiet).
 */
import { t } from '../i18n';
import type { DietPlan } from '../types';
import { mayHave } from './myPlan';

interface Food { m: string; kcal: number; p: number }
/**
 * 한 끼를 얼마나 먹나. 이름 · 값은 음식표(moreFoods.ts)와 같다.
 * 밥 한 그릇은 부대 식단에 적힌 350kcal, 국과 곁반찬은 한 끼의 3분의 1(국방부 공개 식단 5개 부대 491끼의 평균)
 */
export const PORTIONS: readonly (Food & { how: string })[] = [
  { m: '병영식', kcal: 1070, p: 40, how: '나오는 대로 다 먹기' },
  { m: '병영식 밥 반', kcal: 895, p: 36, how: '밥만 반으로' },
  { m: '병영식 가볍게', kcal: 720, p: 29, how: '밥 반, 국물은 남기고 튀김 · 부침은 반만' },
  { m: '병영식 밥 조금', kcal: 605, p: 26, how: '밥 두세 숟갈, 국물은 남기고 튀김 · 부침은 반만' },
];
/** PX 에서 사는 것과 하루에 가장 많이 몇 개. 앞의 셋은 단백질, 뒤는 모자란 열량 */
const PX: readonly (Food & { max: number; /** 두 개일 때의 글 */ two?: string })[] = [
  { m: '프로틴 음료 1개', kcal: 89, p: 20, max: 2, two: '프로틴 음료 2개' },
  { m: '닭가슴살 1팩', kcal: 146, p: 32, max: 2, two: '닭가슴살 2팩' },
  { m: '훈제란 2개', kcal: 144, p: 16, max: 1 },
  { m: '우유 1팩', kcal: 130, p: 6, max: 1 },
  { m: '바나나 1개', kcal: 91, p: 1, max: 1 },
  { m: '견과류 한 줌', kcal: 146, p: 4, max: 1 },
  { m: '프로틴바 1개', kcal: 207, p: 14, max: 1 },
];
export const PX_ITEMS: readonly Food[] = PX;
const MAX_ITEMS = 4;

/** PX 에서 고를 수 있는 묶음 전부 — 못 먹는 음식은 처음부터 뺀다 */
function baskets(avoid: RegExp | null): Food[][] {
  let out: Food[][] = [[]];
  for (const x of PX) {
    if (mayHave(x.m, avoid)) continue;
    out = out.flatMap((b) => Array.from({ length: x.max + 1 }, (_, n) => [...b, ...Array<Food>(n).fill(x)]).filter((b2) => b2.length <= MAX_ITEMS));
  }
  return out;
}
const sum = (l: readonly Food[], k: 'kcal' | 'p'): number => l.reduce((a, x) => a + x[k], 0);

/** 같은 것 둘은 '닭가슴살 2팩'으로 묶어 적는다 */
const words = (l: readonly Food[]): string =>
  [...new Set(l)].map((f) => (l.filter((x) => x === f).length > 1 ? PX.find((x) => x === f)?.two ?? f.m : f.m)).join(', ');

export interface MessPick { /** 아침 · 점심 · 저녁의 PORTIONS 번호 */ eat: [number, number, number]; px: Food[]; kcal: number; p: number }
/** 하루 목표에 가장 가까운 조합. 세 끼는 비슷하게(한 단계 안에서), 사 먹는 것은 적게 */
export function pickMess(kcal: number, protein: number, avoid: RegExp | null = null): MessPick {
  const buys = baskets(avoid).map((px) => ({ px, kcal: sum(px, 'kcal'), p: sum(px, 'p') }));
  let best: MessPick | null = null;
  let low = Infinity;
  const n = PORTIONS.length;
  for (let b = 0; b < n; b++) for (let l = 0; l < n; l++) for (let d = 0; d < n; d++) {
    if (Math.max(b, l, d) - Math.min(b, l, d) > 1) continue;
    const meals = [PORTIONS[b], PORTIONS[l], PORTIONS[d]];
    const mk = sum(meals, 'kcal'), mp = sum(meals, 'p');
    // 점심이 가장 든든하게, 덜 먹는 끼니는 저녁부터
    const order = (l > b ? 1 : 0) + (b > d ? 1 : 0) + (l > d ? 1 : 0);
    // 밥을 거의 안 먹는 끼니는 꼭 필요할 때만
    const hard = [b, l, d].filter((x) => x === n - 1).length * 2.5;
    for (const x of buys) {
      const gap = ((mk + x.kcal - kcal) / kcal) * 100;
      const short = Math.max(0, ((protein - mp - x.p) / protein) * 100);
      const over = Math.max(0, ((mp + x.p - protein) / protein) * 100 - 15);
      // 병영식의 단백질은 낮게 잡은 추정이라 조금 모자란 것은 봐준다 — 날마다 사 먹을 것을 늘리지 않게
      const lack = Math.min(short, 8) * 0.25 + Math.max(0, short - 8) * 0.9;
      const twice = x.px.length - new Set(x.px).size;
      const v = Math.abs(gap) * (gap > 0 ? 1.1 : 1) + lack + over * 0.2 + x.px.length * 1.5 + twice * 1.5 + order * 0.5 + hard;
      if (v < low) { low = v; best = { eat: [b, l, d], px: x.px, kcal: mk + x.kcal, p: mp + x.p }; }
    }
  }
  return best!;
}

const line = (l: readonly Food[], how?: string): string =>
  [how ? t(how) : '', t('약 {v}kcal · 단백질 {v2}g', { v: sum(l, 'kcal').toLocaleString('en-US'), v2: sum(l, 'p') })].filter(Boolean).join(' · ');

/** 하루 식단. 단백질이 적은 아침에 하나, 나머지는 간식으로 */
export function messDiet(kcal: number, protein: number, avoid: RegExp | null = null): DietPlan {
  const pick = pickMess(kcal, protein, avoid);
  const px = [...pick.px].sort((a, b) => b.p - a.p);
  // 사는 것이 셋이 넘으면 하나는 아침에 — 간식 한 번에 다 먹지 않게
  const early = px.length > 2 ? px.splice(1, 1) : [];
  const meals = (['아침', '점심', '저녁'] as const).map((name, i) => {
    const x = PORTIONS[pick.eat[i]];
    const all = [x, ...(i === 0 ? early : [])];
    return { t: name as string, m: words(all), k: line(all, x.how) };
  });
  if (px.length) meals.push({ t: '간식', m: words(px), k: line(px, 'PX에서') });
  const far = Math.abs(pick.kcal - kcal) / kcal > 0.1;
  return {
    meals,
    tip: [
      t('메뉴는 나오는 그대로 드세요. 양은 밥과 국물로 맞추고, 모자란 단백질은 PX에서 채워요.'),
      far ? t('하루 {a}kcal 목표와 차이가 있어요(이대로면 약 {b}kcal).', { a: kcal.toLocaleString('en-US'), b: pick.kcal.toLocaleString('en-US') }) : '',
      avoid ? t('못 먹는 음식이 나오는 끼니에는 그 반찬을 빼고 드세요.') : '',
      t('부대 급식은 국방부가 공개한 식단의 가운데 값으로 추정했어요.'),
    ].filter(Boolean).join(' '),
    src: 'LOCAL',
    food: 'mess',
  };
}
