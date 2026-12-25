/* i18n-skip-file (한국어에서만 쓴다. 다른 언어는 nudge.ts 의 글 그대로 나간다) */
import type { QuoteAt } from '../data/quotes';
import { copula, lockScreenLines, type Nudge } from './nudge';
import { pickQuote, quoteShow } from './quotePick';
/**
 * 결석 알림에 넣을 한마디(12/26 대표: "이걸 트래커 접속 안하시 뜨는 알림에도 적용하면 좋을 듯").
 * 횟수 · 시각 · 제목 · 세기는 nudge.ts 그대로, 본문만 한마디 모음(data/quotes.ts)에서 고른다. 순수 함수.
 *  · 쉰 날수에 맞는 묶음에서 고르고, 아침 · 저녁에 받는 사람에게는 그 시간의 말을, 월요일과 주말에 울리는 알림에는 그 요일의 말도 섞는다.
 *    14일째(마지막)는 마지막 알림용 묶음에서만.
 *  · 첫 알림에는 오늘 차례를, 마지막 알림에는 마지막이라는 말을 앞에 둔다. 나머지는 한마디 하나뿐이다.
 *  · 아픈 곳을 켜 둔 사람에게는 쉬어도 된다는 묶음(hurt)만.
 *  · 예약한 것과 실제로 울린 것은 다르다. 앱을 열 때마다 다시 예약하므로, 울릴 시각이 지난 것만 '본 것'으로 친다.
 */
export interface QuoteMemo {
  /** 이 폰의 차례를 정하는 값 */
  seed: string;
  /** 이미 받은 문장 id */
  seen: string[];
  /** 예약해 둔 문장과 울릴 시각 */
  next: { id: string; at: number }[];
}

export const newMemo = (): QuoteMemo => ({ seed: Math.random().toString(36).slice(2, 10) || 'mt', seen: [], next: [] });

/** 저장된 글 → 기억. 깨졌으면 새로 */
export function parseMemo(raw: string | null | undefined): QuoteMemo {
  try {
    const v = JSON.parse(raw ?? '') as Partial<QuoteMemo> | null;
    if (!v || typeof v.seed !== 'string' || !v.seed) return newMemo();
    const ids = (Array.isArray(v.seen) ? v.seen : []).filter((x): x is string => typeof x === 'string');
    const next = (Array.isArray(v.next) ? v.next : []).filter((x) => !!x && typeof x.id === 'string' && Number.isFinite(x.at));
    return { seed: v.seed, seen: ids, next };
  } catch {
    return newMemo();
  }
}

/** 울릴 시각이 지난 예약은 본 것으로, 남은 예약은 없던 일로(곧 다시 고른다) */
export function settleMemo(m: QuoteMemo, now: number): QuoteMemo {
  const rang = m.next.filter((x) => x.at <= now && !m.seen.includes(x.id)).map((x) => x.id);
  return { seed: m.seed, seen: [...m.seen, ...rang], next: [] };
}

const GAP: Record<number, QuoteAt> = { 3: 'gap3', 4: 'gap3', 5: 'gap3', 7: 'gap7', 10: 'gap7', 14: 'gap14' };
const LAST_DAY = 14;

function poolOf(days: number, at: Date, hurt: boolean): QuoteAt[] {
  if (hurt) return ['hurt'];
  const out: QuoteAt[] = [GAP[days] ?? 'gap3'];
  if (days >= LAST_DAY) return out;
  const hour = at.getHours(), wd = at.getDay();
  if (hour < 11) out.push('morning'); else if (hour >= 17) out.push('evening');
  if (wd === 1) out.push('monday'); else if (wd === 0 || wd === 6) out.push('weekend');
  return out;
}

function headOf(days: number, lv: 'mild' | 'hot', dayName?: string): string {
  if (days === 3 && dayName) return lv === 'hot' ? `오늘 차례는 ${dayName}입니다.` : `오늘 차례는 ${dayName}${copula(dayName)}.`;
  if (days >= LAST_DAY) return lv === 'hot' ? '더는 부르지 않겠습니다.' : '오늘이 마지막 알림이에요.';
  return '';
}

/** 잠금화면은 본문을 넉 줄쯤에서 자른다. 작은 폰에서도 석 줄 안에, '오늘'은 한 번만 */
const fitsIn = (head: string) => (shown: string): boolean =>
  !(head.includes('오늘') && shown.includes('오늘')) && lockScreenLines(head ? `${head}\n${shown}` : shown) <= 3;

/**
 * 알림마다 한마디를 고른다. plan 은 nudge.ts 의 여섯 개(제목은 그대로 쓴다), times 는 실제로 예약할 시각.
 * 돌려주는 memo 를 저장해야 다음에 같은 문장이 안 나온다.
 */
export function comebackLines(o: {
  plan: readonly Nudge[]; level: 'mild' | 'hot'; times: readonly { days: number; at: Date }[];
  dayName?: string; hurt: boolean; home: boolean; memo: QuoteMemo; now: number;
}): { plan: Nudge[]; memo: QuoteMemo } {
  const memo = settleMemo(o.memo, o.now);
  const lv = o.hurt ? 'mild' : o.level;
  let used = memo.seen;
  const out: Nudge[] = [];
  for (const { days, at } of o.times) {
    const base = o.plan.find((p) => p.days === days);
    if (!base) continue;
    const ask = { at: poolOf(days, at, o.hurt), lv, seed: memo.seed, seen: used, home: o.home } as const;
    let head = headOf(days, lv, o.dayName);
    let hit = pickQuote({ ...ask, fits: fitsIn(head) });
    // 운동 이름이 아주 길어 맞는 말이 없으면 이름을 빼고 한마디만
    if (!hit && head) { head = ''; hit = pickQuote({ ...ask, fits: fitsIn('') }); }
    if (!hit) { out.push(base); continue; }
    used = hit.seen;
    memo.next.push({ id: hit.q.id, at: at.getTime() });
    const line = quoteShow(hit.q);
    out.push({ ...base, body: head ? `${head}\n${line}` : line });
  }
  // 다 돌아서 묶음을 비웠으면 그것까지 적는다. 이번에 고른 것은 울린 뒤에 본 것이 된다
  const picked = new Set(memo.next.map((x) => x.id));
  memo.seen = used.filter((id) => !picked.has(id));
  return { plan: out, memo };
}
