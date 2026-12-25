// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/quotePick.ts. 고친 뒤 npm run engine:sync
/* i18n-skip-file (한국어에서만 쓴다) */
import { allQuotes, type Quote, type QuoteAt, type QuoteLevel } from './quotes';
/**
 * 한마디 고르기(12/26). 앱(결석 알림)과 서버(코치)가 같은 규칙으로 고른다. 순수 함수.
 *  · 사람마다 나오는 차례가 다르다(seed).
 *  · 한 번 나간 문장은 그 묶음이 다 돌기 전에는 다시 고르지 않는다.
 *  · 집에서 운동하는 사람에게는 헬스장에만 있는 것(기구 · 벤치 · 바벨)이나 집을 나서는 이야기(신발 · 현관)를 고르지 않는다.
 */

/** 헬스장에만 있는 것과 집을 나서는 이야기. 덤벨 · 매트 · 의자 · 문틀 철봉은 집에도 있다. '지나가다' 는 나가는 게 아니다 */
const AWAY = /헬스장|회원권|기구|벤치|바벨|머신|레그프레스|케이블|트레이너|(^|[^철])봉|랙|라커|탈의실|원판|옆 사람|신발|운동화|현관|문 앞|문 열고|가방|들르|들렀|집에 가|집이 (멀|제일)|(^|[^지])나(가|온|올)/;
export const notAtHome = (text: string): boolean => AWAY.test(text);

/** 화면에 보이는 모양. 실존 인물이면 이름은 늘 문장 뒤에 */
export const quoteShow = (q: Pick<Quote, 'text' | 'who'>): string => (q.who ? `“${q.text}” ${q.who}` : `“${q.text}”`);

/** 글자 → 고른 숫자(FNV-1a). 같은 seed 면 늘 같은 차례 */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

export interface QuoteAsk {
  /** 섞어서 고를 묶음들 */
  at: readonly QuoteAt[];
  lv: QuoteLevel;
  /** 사람마다 다른 값 */
  seed: string;
  /** 이미 본 문장 id(본 순서대로) */
  seen: readonly string[];
  home?: boolean;
  /** 자리에 맞는지(줄 수 · 겹치는 낱말) */
  fits?: (shown: string, q: Quote) => boolean;
}

/** 고른 문장과 새 '본 목록'. 맞는 문장이 하나도 없으면 null */
export function pickQuote(o: QuoteAsk): { q: Quote; seen: string[] } | null {
  const pool = allQuotes().filter((q) => q.lv === o.lv && o.at.includes(q.at)
    && !(o.home && notAtHome(q.text)) && (!o.fits || o.fits(quoteShow(q), q)));
  if (!pool.length) return null;
  let seen = [...o.seen];
  let left = pool.filter((q) => !seen.includes(q.id));
  if (!left.length) {
    // 이 묶음을 다 봤다. 이 묶음만 잊고 처음부터 돈다. 바로 앞에 본 몇 개는 남겨 연달아 나오지 않게 한다
    const ids = new Set(pool.map((q) => q.id));
    const last = new Set(seen.filter((id) => ids.has(id)).slice(-Math.min(5, pool.length - 1)));
    seen = seen.filter((id) => !ids.has(id) || (pool.length > 1 && last.has(id)));
    left = pool.filter((q) => !seen.includes(q.id));
  }
  const q = left.reduce((a, b) => (hash(o.seed + b.id) < hash(o.seed + a.id) ? b : a));
  return { q, seen: [...seen, q.id] };
}
