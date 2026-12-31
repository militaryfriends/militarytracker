/**
 * AI 가 식단에 쓸 수 있는 음식(한국어, 12/31). 이름을 마음대로 쓰게 두었더니 끼니 168개 중 71개를 우리 음식표가 재지 못했다
 * ("닭가슴살 도시락 1개(닭가슴살 200g 기준)", "셰이크 또는 치즈 스틱"). 그러면 적힌 칼로리와 기록될 칼로리가 달라진다.
 * 여기 있는 것은 모두 음식표로 재진다(시험 dietFoods1231 이 지킨다). 값은 음식표가 그때그때 매긴다 — 손으로 적지 않는다.
 */
import { DISH } from './dietFit';
import { textMeal } from './photoMeal';

type Env = 'cook' | 'store' | 'out';
interface Group { name: string; list: readonly string[] }

const FRUIT = ['바나나 1개', '사과 1개', '귤 2개', '방울토마토 100g'];
const COOK: readonly Group[] = [
  { name: '밥 · 빵', list: ['현미밥 150g', '흰쌀밥 150g', '잡곡밥 150g', '오트밀 50g', '고구마 150g', '감자 150g', '통밀빵 2장'] },
  { name: '고기 · 생선 · 달걀', list: ['닭가슴살 100g', '닭안심 100g', '닭다리살 100g', '소고기 우둔살 100g', '소불고기 150g', '돼지 안심 100g', '제육볶음 150g', '삶은 달걀 2개', '달걀프라이 2개', '두부 150g', '연어 100g', '고등어구이 100g', '참치캔 100g', '새우 100g'] },
  { name: '국 · 찌개', list: ['북어국 1그릇', '된장찌개 1그릇', '김치찌개 1그릇', '순두부찌개 1그릇', '미역국 1그릇', '청국장 1그릇'] },
  { name: '반찬 · 채소', list: ['김치 50g', '시금치나물 50g', '콩나물무침 50g', '버섯볶음 50g', '멸치볶음 20g', '브로콜리 100g', '쌈채소 50g', '오이 1개', '김 5g'] },
  { name: '간식', list: [...FRUIT, '그릭요거트 100g', '우유 200ml', '두유 190ml', '아몬드 20g', '호두 20g', '프로틴 1스쿱'] },
];
const STORE: readonly Group[] = [
  { name: '밥 · 빵', list: ['참치마요 삼각김밥 1개', '전주비빔 삼각김밥 1개', '김밥 1줄', '즉석밥 1개', '군고구마 150g', '닭가슴살 샌드위치 1개', '에그샌드위치 1개', '닭가슴살 도시락 1개', '제육 도시락 1개'] },
  { name: '단백질', list: ['훈제 닭가슴살 100g', '닭가슴살 소시지 100g', '구운 달걀 2개', '두부 150g', '참치캔 100g', '단백질 음료 1개'] },
  { name: '채소 · 과일', list: ['닭가슴살 샐러드 1개', '샐러드 100g', '바나나 1개', '사과 1개', '방울토마토 100g'] },
  { name: '간식', list: ['그릭요거트 100g', '우유 200ml', '두유 190ml', '스트링치즈 1개', '프로틴바 1개', '하루견과 1개'] },
];
const OUT: readonly Group[] = [
  { name: '한 그릇', list: ['비빔밥 1그릇', '돌솥비빔밥 1그릇', '회덮밥 1그릇', '연어덮밥 1그릇', '불고기덮밥 1그릇', '제육덮밥 1그릇', '소머리국밥 1그릇', '돼지국밥 1그릇', '설렁탕 1그릇', '갈비탕 1그릇', '육개장 1그릇', '추어탕 1그릇', '잔치국수 1그릇', '쌀국수 1그릇', '포케 1그릇', '김밥 1줄', '초밥 10개', '생선구이 정식 1인분', '불고기 정식 1인분'] },
  { name: '곁들임', list: ['공기밥 150g', '보쌈 150g', '닭갈비 200g', '샤브샤브 1인분', '두부 150g', '삶은 달걀 2개', '김치 50g', '쌈채소 50g', '샐러드 100g'] },
  { name: '아침 · 간식으로 사 먹는 것', list: ['닭가슴살 샌드위치 1개', '구운 달걀 2개', '훈제 닭가슴살 100g', '단백질 음료 1개', '그릭요거트 100g', '우유 200ml', '두유 190ml', '하루견과 1개', ...FRUIT] },
];
const GROUPS: Record<Env, readonly Group[]> = { cook: COOK, store: STORE, out: OUT };

/**
 * 이름에는 안 보이지만 흔히 들어가는 것. 못 먹는 음식을 적은 사람에게는 이것도 뺀다 — 유제품을 뺀 사람에게 프로틴바가 나왔다(12/31).
 * 오른쪽 낱말 가운데 하나라도 못 먹는 음식(allergyRegex)에 걸리면 그 음식을 목록에서 뺀다. 빠지는 쪽으로 틀리는 것이 낫다.
 */
const HIDES: readonly [RegExp, readonly string[]][] = [
  [/프로틴바/, ['우유', '견과', '두유', '계란']],
  [/단백질 음료|프로틴 /, ['우유']],
  [/샌드위치/, ['우유', '계란', '빵']],
  [/^통밀빵/, ['우유', '빵']],
  [/삼각김밥/, ['계란', '두부']],
  [/^김밥/, ['계란', '햄', '어묵', '게살', '두부']],
  [/도시락/, ['계란', '우유', '빵', '두부']],
  [/비빔밥/, ['계란', '소고기', '두부']],
  [/덮밥|정식/, ['계란', '두부', '빵']],
  [/초밥/, ['계란', '새우', '생선', '두부']],
  [/잔치국수/, ['계란', '멸치', '면']],
  [/쌀국수/, ['소고기', '새우', '생선']],
  [/포케/, ['연어', '두부', '새우', '견과']],
  [/육개장|설렁탕|갈비탕|소머리국밥/, ['소고기', '계란', '면']],
  [/돼지국밥/, ['돼지', '새우']],
  [/추어탕/, ['생선', '된장']],
  [/샤브샤브/, ['소고기', '새우', '계란', '면']],
  [/된장찌개|청국장/, ['두부', '멸치', '조개']],
  [/순두부찌개/, ['두부', '계란', '조개', '새우', '돼지']],
  [/김치찌개/, ['돼지', '두부', '새우', '멸치']],
  [/미역국/, ['소고기']],
  [/북어국/, ['생선', '계란', '두부']],
  [/^김치/, ['새우', '멸치']],
  [/콩나물/, ['두부']],
  [/멸치볶음/, ['견과', '멸치']],
  [/샐러드/, ['계란', '우유', '견과']],
  [/소시지/, ['우유', '계란', '두부']],
  [/제육|불고기|닭갈비/, ['두부', '빵']],
];
const hidden = (food: string, avoid: RegExp): boolean => HIDES.some(([re, has]) => re.test(food) && has.some((w) => avoid.test(w)));

export const dietEnv = (label: string): Env => (/편의점/.test(label) ? 'store' : /외식|식당|배달/.test(label) ? 'out' : 'cook');

const values = new Map<string, string>();
/** '현미밥 150g(258kcal·단5g)' — 음식표에 없으면 '' */
function valued(food: string): string {
  let v = values.get(food);
  if (v == null) {
    const items = textMeal([food]);
    const sum = items.reduce((a, b) => ({ k: a.k + b.kcal, p: a.p + b.p }), { k: 0, p: 0 });
    v = !items.length || items.some((x) => x.miss) ? '' : `${food}(${Math.round(sum.k)}kcal·단${Math.round(sum.p)}g)`;
    values.set(food, v);
  }
  return v;
}

const allowed = (f: string, avoid: RegExp | null): boolean => !avoid || (!avoid.test(f) && !hidden(f, avoid));
/** 그 환경에서 서로 바꿀 수 있는 한 그릇 음식(찌개처럼 곁들이는 것은 빼고) */
export const dietDishes = (label: string, avoid: RegExp | null = null): string[] =>
  GROUPS[dietEnv(label)].flatMap((g) => (/국|곁들임/.test(g.name) ? [] : g.list)).filter((f) => DISH.test(f) && allowed(f, avoid));

/** most = 가장 큰 끼니의 칼로리 — 그보다 큰 한 그릇은 아예 보여 주지 않는다 */
export function dietFoods(label: string, avoid: RegExp | null = null, most = Infinity): { name: string; list: string[] }[] {
  const small = (v: string) => Number(/\((\d+)kcal/.exec(v)?.[1] ?? 0) <= most * 1.1;
  return GROUPS[dietEnv(label)]
    .map((g) => ({ name: g.name, list: g.list.filter((f) => allowed(f, avoid)).map(valued).filter((v) => v && small(v)) }))
    .filter((g) => g.list.length);
}

/** 프롬프트에 넣는 줄 — 고를 음식과 쓰는 꼴 */
export function foodRules(label: string, avoid: RegExp | null = null, most = Infinity): string[] {
  return [
    '음식은 아래 목록에서만 고른다. 괄호 안은 그 양의 값이니 더해서 끼니별 목표의 칼로리와 단백질에 맞춰라. 양은 바꿔도 되지만 단위는 그대로 둔다(100g → 150g).',
    ...dietFoods(label, avoid, most).map((g) => `- ${g.name}: ${g.list.join(', ')}`),
    'm 은 목록의 이름 그대로 "이름 양"을 쉼표로만 잇는다. 예: "현미밥 150g, 닭가슴살 120g, 김치 50g". 괄호 · "또는" · "대신" · "기준" · "포함" · 칼로리 숫자 · 설명을 쓰지 마라.',
    '한 끼는 2~4가지(간식은 1~2가지), 서로 어울리는 것으로. 도시락 · 한 그릇 음식은 한 끼에 하나만. 같은 음식은 하루에 두 번까지, 점심과 저녁은 다르게.',
  ];
}
