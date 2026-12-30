/**
 * 식단 탭 → 코치(12/29) — 그날 적은 끼니를 글로 옮긴 질문. 누르면 코치 탭 입력칸에 적히기만 하고, 회원이 보고 고친 뒤 직접 보낸다.
 * 앱이 음식 이름을 AI 로 저절로 보내는 일은 없다(개인정보처리방침: 코치가 스스로 보는 것은 합계뿐). 순수 함수.
 */
import { t, tr } from '../i18n';
import type { MealRecord } from '../types';
import { fmtQty } from './mealUnit';

/** 앱이 적어 준 줄들(lines)을 같이 둔다 — 보낼 때 그 줄은 '방금 먹었다는 말'로 듣지 않는다(이미 담은 끼니를 또 담자고 묻지 않게) */
export interface MealsAsk { text: string; lines: string[]; /** 오늘 것인가 */ today: boolean }

const SLOTS = ['아침', '점심', '저녁', '간식']; // i18n-skip
/** 코치 입력칸은 1,000자다 — 회원이 덧붙일 자리를 남긴다 */
const MAX = 800;
const clean = (n: string): string => tr(n).replace(/[<>\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);

/**
 * meals = 그날 이 계정의 기록 · left = 오늘 남은 양을 묻는 말(utils/leftAsk, 없으면 null) · day = 오늘이 아니면 그날의 이름
 * 기록이 없으면 null
 */
export function mealsAsk(meals: readonly Pick<MealRecord, 't' | 'items' | 'kcal' | 'p' | 'createdAt'>[], left: string | null, day: string | null): MealsAsk | null {
  const list = [...meals].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const slots = [...SLOTS, ...new Set(meals.map((m) => m.t).filter((x) => !SLOTS.includes(x)))]
    .map((sl) => ({ sl, items: list.filter((m) => m.t === sl).flatMap((m) => m.items).filter((i) => clean(i.n)) })).filter((x) => x.items.length);
  if (!slots.length) return null;
  const kcal = Math.round(meals.reduce((a, m) => a + m.kcal, 0)), p = Math.round(meals.reduce((a, m) => a + m.p, 0));
  const lines = (n: number) => [
    day ? t('{d}에 먹은 것이에요.', { d: day }) : t('오늘 먹은 것이에요.'),
    ...slots.map((x) => `${tr(x.sl)}: ${x.items.slice(0, n).map((i) => `${clean(i.n)} ${fmtQty(i.q)}${tr(i.u)}`).join(', ')}${x.items.length > n ? ` ${t('외 {n}개', { n: x.items.length - n })}` : ''}`), // i18n-skip 조각마다 이미 옮긴 글이다
    ...(kcal > 0 ? [t('합계 {k}kcal, 단백질 {p}g', { k: kcal.toLocaleString('ko-KR'), p })] : []),
    day ? t('이날 식단은 어땠나요?') : left ?? t('이대로 괜찮을까요?'),
  ];
  let n = 8;
  while (n > 1 && lines(n).join('\n').length > MAX) n--;
  const out = lines(n);
  return { text: out.join('\n').slice(0, 1000), lines: out, today: !day };
}

/** 보낸 글에서 회원이 스스로 쓴 말만. 지난 날의 끼니 줄은 고쳤어도 뺀다 — 오늘 먹은 것으로 듣지 않게 */
export function ownWords(text: string, ask: MealsAsk | null): string {
  if (!ask) return text;
  const heads = ask.today ? [] : ask.lines.map((l) => l.split(':')[0]).filter((h, i) => ask.lines[i].includes(': '));
  return text.split('\n').filter((l) => !ask.lines.includes(l.trim()) && !heads.some((h) => l.trim().startsWith(`${h}:`))).join('\n').trim();
}
