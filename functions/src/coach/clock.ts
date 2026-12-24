/**
 * 회원이 있는 곳의 지금 — 날짜 · 시각 · 끼니(2026-12-25). 순수 함수.
 *
 * 점검에서 나온 것: ① 빠른 질문이 "지금 뭐 먹어야 해?" 인데 모델에 시각을 준 적이 없어 아침에도 저녁 식단이 나올 수 있었다.
 * ② 앱은 기록의 날짜를 기기 달력으로 적는데 서버는 한국 날짜로 '오늘'을 세어, 해외에 있는 회원은 하루 어긋났다.
 * 앱이 { d, h, m } 을 보낸다. 없거나(옛 앱) 말이 안 되면 한국 시각으로 — 지금까지와 같다.
 */
export interface Clock { d: string; h: number; m: number }

const KST = 9 * 3_600_000;
const DAY = 86_400_000;
const kst = (now: number): Clock => {
  const t = new Date(now + KST);
  return { d: t.toISOString().slice(0, 10), h: t.getUTCHours(), m: t.getUTCMinutes() };
};

/** 앱이 보낸 시계 → 믿을 수 있는 것만. 지구 어디든 한국 날짜와 하루 넘게 다를 수 없다 */
export function clockOf(raw: unknown, now: number): Clock {
  const k = kst(now);
  const r = (raw && typeof raw === 'object' ? raw : {}) as { d?: unknown; h?: unknown; m?: unknown };
  if (typeof r.d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.d)) return k;
  const day = Date.parse(`${r.d}T00:00:00Z`);
  const h = Number(r.h), m = Number(r.m);
  if (!Number.isFinite(day) || Math.abs(day - Date.parse(`${k.d}T00:00:00Z`)) > DAY) return k;
  if (typeof r.h !== 'number' || !Number.isInteger(h) || h < 0 || h > 23) return k;
  return { d: r.d, h, m: Number.isInteger(m) && m >= 0 && m <= 59 ? m : 0 };
}

/** 지금 끼니 — 앱 mealOfNow(src/services/mealService.ts)와 같은 경계 */
export function mealAt(c: Clock): '아침' | '점심' | '저녁' | '간식' {
  const h = c.h + c.m / 60;
  if (h >= 5 && h < 10.5) return '아침';
  if (h >= 10.5 && h < 15) return '점심';
  if (h >= 17 && h < 21) return '저녁';
  return '간식';
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** <now> 한 줄 — 식단 · 일반 질문에만 준다(운동 답에 시각 이야기가 붙지 않게) */
export function nowLine(intent: string, c: Clock): string | null {
  if (intent !== 'diet' && intent !== 'general') return null;
  const part = c.h < 5 ? '새벽' : c.h < 12 ? '오전' : c.h < 18 ? '오후' : c.h < 21 ? '저녁' : '밤';
  const h12 = c.h % 12 === 0 ? 12 : c.h % 12;
  const meal = mealAt(c);
  const late = c.h >= 21 || c.h < 5 ? ' — 늦은 시간이라 먹는다면 가볍게' : '';
  return `${WEEK[new Date(`${c.d}T00:00:00Z`).getUTCDay()]}요일 ${part} ${h12}시${c.m ? ` ${c.m}분` : ''}, 이번 끼니는 ${meal}${late}`;
}
