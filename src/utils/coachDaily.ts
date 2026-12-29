/* i18n-skip-file (말에서 찾는 낱말뿐이다. 화면에 나가는 글은 data/coachTalk.ts) */
/**
 * 2D 코치가 먼저 건네는 일상 말을 고르는 규칙(12/29). 글과 상황표는 data/coachTalk.ts, 띄우는 곳은 components/CoachAsk.tsx. 순수 함수, AI 를 부르지 않는다.
 *  · 보통 하루 한 번. 두 번째는 운동을 끝냈을 때와, 이틀에 한 번쯤 끼니때 · 운동 탭에서만. 저절로 뜨는 물음 창과 합쳐 세 번까지
 *  · 묻기만 하지 않는다 — 물음이 두 번 이어졌으면 다음은 그냥 하는 말
 *  · 같은 글은 14일 안에 다시 나오지 않는다. 남은 글이 없으면 말하지 않는다
 *  · 회원이 고른 답은 기기에 적어 두고 다음 날 이어서 묻는다. 답 없이 넘기는 일이 이어지면 묻는 사이를 벌린다
 *  · 아프다 · 힘들다고 한 회원에게는 부추기는 말을, 먹는 일로 힘들어한 회원에게는 먹는 이야기를 꺼내지 않는다
 */
import { REPLIES, TALKS, type Ans, type Facts, type Holiday, type Pick, type Reply, type Talk } from '../data/coachTalk';
import type { AskTab } from './coachBook';
import { DAY_ALL } from './nudgeLedger';

export interface TalkLog {
  /** 상황마다 마지막으로 말한 날(careDay) · 글마다 마지막으로 쓴 날 */
  last: Record<string, string>; used: Record<string, string>;
  /** 한동안 꺼내지 않기로 한 상황 — 이날까지 */
  rest: Record<string, string>;
  /** 회원이 고른 답(오래된 것부터) */
  ans: { a: Ans; on: string; at: number }[];
  like?: string; when?: 'am' | 'noon' | 'pm';
  /** 마지막으로 말한 때(ms) · 그날과 그날 말한 횟수 · 마지막으로 물은 날 */
  at: number; day: string; n: number; asked: string;
  /** 물음이 이어진 횟수 · 끼니때 같은 둘째 말을 한 날 */
  run: number; extra: string;
  /** 앱을 켠 마지막 날 · 그날 켰을 때 며칠 만이었나 */
  seen: string; away: number | null;
  /** 위기 · 먹는 문제로 읽힌 말을 한 때(ms). 무슨 말이었는지는 적지 않는다. 대화를 지우거나 밀려나도 남는다 */
  crisis: number; food: number;
  /** 답 없이 넘기거나 바로 닫은 횟수(잇달아) */
  miss: number;
  /** 한마디(명언)를 붙인 날 · 이미 본 한마디 */
  quote: string; quotes: string[];
  /** 진행률로 마지막에 말한 것 : 어느 프로젝트(시작한 때) · 그때의 % · 그날 */
  pct?: { p: string; n: number; on: string };
}
export const NO_TALK: TalkLog = { last: {}, used: {}, rest: {}, ans: [], at: 0, day: '', n: 0, asked: '', run: 0, extra: '', seen: '', away: null, crisis: 0, food: 0, miss: 0, quote: '', quotes: [] };

export const DAY_TALKS = 2;
/** 저절로 뜨는 것을 전부 합친 하루 상한은 장부에 있다(utils/nudgeLedger.ts) — coachBook.DAY_ASKS 와 같은 수 */
export { DAY_ALL };
export const LINE_DAYS = 14;
const GAP_MS = 3 * 3_600_000;
/** 끼니때 · 운동 탭의 둘째 말은 이만큼 날을 띄운다 */
export const EXTRA_DAYS = 2;
const RUN = 2;
/** 먹은 음식 이름을 부른 뒤 이만큼 날은 이름 없이 말한다 — 번번이 부르면 지켜보는 것 같다 */
const NAME_DAYS = 4;
/** 운동을 막 끝냈으면 이만큼만 지나도 된다 */
const DONE_GAP_MS = 20 * 60_000;
export const QUOTE_DAYS = 5;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const days = (v: unknown): Record<string, string> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, d]) => isDay(d))) : {}) as Record<string, string>;
/** 저장본이 깨졌거나 옛 모양이어도 멈추지 않게 */
export function normTalk(raw: unknown): TalkLog {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<TalkLog>;
  return {
    last: days(r.last), used: days(r.used), rest: days(r.rest),
    ans: (Array.isArray(r.ans) ? r.ans : []).filter((x) => !!x && typeof x.a === 'string' && isDay(x.on)).map((x) => ({ a: x.a, on: x.on, at: Number(x.at) || 0 })).slice(-30),
    ...(typeof r.like === 'string' && r.like ? { like: r.like } : {}),
    ...(r.when === 'am' || r.when === 'noon' || r.when === 'pm' ? { when: r.when } : {}),
    at: Number(r.at) || 0, day: isDay(r.day) ? r.day : '', n: Number(r.n) || 0, asked: isDay(r.asked) ? r.asked : '', run: Number(r.run) || 0, extra: isDay(r.extra) ? r.extra : '',
    seen: isDay(r.seen) ? r.seen : '', away: typeof r.away === 'number' ? r.away : null, crisis: Number(r.crisis) || 0, food: Number(r.food) || 0, miss: Number(r.miss) || 0,
    quote: isDay(r.quote) ? r.quote : '', quotes: (Array.isArray(r.quotes) ? r.quotes : []).filter((x) => typeof x === 'string').slice(-80),
    ...(r.pct && typeof r.pct.p === 'string' && Number.isFinite(r.pct.n) && isDay(r.pct.on) ? { pct: { p: r.pct.p, n: r.pct.n, on: r.pct.on } } : {}),
  };
}
export const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** 마지막으로 그런 지 며칠 — 한 적 없으면 아주 오래 */
const since = (on: string | undefined, today: string): number => { if (!on) return 9999; const d = between(on, today); return d < 0 ? 9999 : d; };

// ─── 고르기 ────────────────────────────────────────────────────────────────

export interface Picked { talk: Talk; line: string; picks: readonly Pick[]; /** 오늘의 둘째 말인데 방금 생긴 일은 아니다 */ extra: boolean }
export interface PickCtx { tab: AskTab; today: string; now: number; /** 오늘 저절로 뜬 것 전부(물음 창 + 일상 말) */ autos: number; /** 축하를 해도 되는 날인가(장부). 비우면 된다 */ cheer?: boolean }

/** 묻는 말인가 — 답을 고르게 하는 것 */
const asks = (t: Talk): boolean => !!t.picks || !!t.pickMoves;
/** 답이 잇달아 없으면 사이를 벌린다 */
export const askGap = (miss: number): number => (miss >= 8 ? 7 : miss >= 5 ? 4 : miss >= 3 ? 2 : 0);
const sayGap = (miss: number): number => (miss >= 8 ? 3 : 0);

export function pickTalk(f: Facts, raw: TalkLog, c: PickCtx): Picked | null {
  const log = normTalk(raw);
  // 가입한 날은 첫 안내가 말한다
  if (f.joined < 1) return null;
  const n = log.day === c.today ? log.n : 0;
  if (n >= DAY_TALKS || c.autos >= DAY_ALL) return null;
  const wait = c.now - log.at;
  // 시계를 뒤로 돌렸으면(wait < 0) 기다리지 않는다
  if (n > 0 && wait >= 0 && wait < DONE_GAP_MS) return null;
  if (sayGap(log.miss) && since(log.day || undefined, c.today) < sayGap(log.miss) && !f.done) return null;
  const quietAsk = askGap(log.miss) > since(log.asked || undefined, c.today);
  // 운동하자는 말은 하루 한 번 : 아침에 오늘 탭에서 하고 저녁에 운동 탭에서 또 하면 재촉이 된다(12/30)
  const pushed = n > 0 && TALKS.some((t) => t.push && log.last[t.id] === c.today);
  const ok = TALKS.filter((t) => t.tabs.includes(c.tab)
    && (n === 0 || (!!t.any && (t.rank >= 4 || (log.asked !== c.today && since(log.extra || undefined, c.today) >= EXTRA_DAYS && (wait < 0 || wait >= GAP_MS)))))
    && !(t.cheer && c.cheer === false)
    && !((f.soft || f.pain || f.shook || pushed) && t.push) && !(f.noFood && t.food)
    && !(asks(t) && (quietAsk || (t.rank < 4 && log.run >= RUN)))
    && since(log.last[t.id], c.today) >= t.every
    && !(log.rest[t.id] && between(c.today, log.rest[t.id]) > 0)
    && t.when(f));
  // 큰 것부터, 같으면 오래 안 한 것부터(한 번도 안 한 것이 먼저, 그다음은 표의 차례)
  ok.sort((a, b) => b.rank - a.rank || since(log.last[b.id], c.today) - since(log.last[a.id], c.today));
  const named = Object.entries(log.used).some(([x, on]) => x.includes('{food}') && since(on, c.today) < NAME_DAYS);
  for (const t of ok) {
    const line = (t.ate && !named && f.ate[t.ate.slot] ? freshLine(t.ate.lines, log, c.today) : null) ?? freshLine(t.lines, log, c.today);
    if (line) return { talk: t, line, picks: t.picks ?? [], extra: n > 0 && t.rank < 4 };
  }
  return null;
}
/** 14일 안에 안 쓴 글 가운데 가장 오래된 것. 모두 처음이면 앞에서부터 하나씩이 아니라 날마다 다르게 */
export function freshLine(lines: readonly string[], log: TalkLog, today: string): string | null {
  const left = lines.filter((x) => since(log.used[x], today) >= LINE_DAYS);
  if (!left.length) return null;
  const old = Math.max(...left.map((x) => since(log.used[x], today)));
  const same = left.filter((x) => since(log.used[x], today) === old);
  return same[Math.floor(Date.parse(`${today}T00:00:00Z`) / 86_400_000) % same.length];
}

/** 말했다고 적는다 */
export function toldTalk(raw: TalkLog, p: { id: string; line: string; ask?: boolean; extra?: boolean }, c: Pick2): TalkLog {
  const log = normTalk(raw);
  const used = Object.fromEntries(Object.entries({ ...log.used, [p.line]: c.today }).filter(([, d]) => since(d, c.today) < 400));
  return { ...log, last: { ...log.last, [p.id]: c.today }, used, at: c.now, day: c.today, n: (log.day === c.today ? log.n : 0) + 1, run: p.ask ? log.run + 1 : 0, ...(p.ask ? { asked: c.today } : {}), ...(p.extra ? { extra: c.today } : {}) };
}
interface Pick2 { today: string; now: number }
/** 진행률로 말했으면 그때의 %를 적어 둔다. 다음 말은 여기서부터 센다 */
export const toldPct = (raw: TalkLog, id: string, p: string, n: number | null, today: string): TalkLog => (/^pct/.test(id) && n !== null ? { ...normTalk(raw), pct: { p, n, on: today } } : raw);
/**
 * 옛 판(25 · 50 · 75%)에서 이미 축하한 회원 : %를 적어 두지 않던 때라 그대로 두면 27%인 사람에게 '20%'를 다시 축하한다.
 * 업데이트 뒤 처음 볼 때 지금 %와 이미 축하한 단계 가운데 큰 것을 조용히 적어 두고 거기서부터 센다. from = 프로젝트를 시작한 날(careDay) : 지난 프로젝트의 축하는 세지 않는다
 */
export function oldPct(raw: TalkLog, p: string, n: number | null, from: string, today: string): TalkLog {
  const log = normTalk(raw);
  const told = [25, 50, 75].filter((x) => log.last[`pct${x}`] >= from);
  return n !== null && !log.pct && told.length ? { ...log, pct: { p, n: Math.max(n, ...told), on: today } } : raw;
}
/** 이 프로젝트에서 마지막으로 말한 것. 시계를 뒤로 돌렸으면 오늘 말한 것으로 본다 */
export const pctToldOf = (raw: TalkLog, p: string, today: string): { n: number; days: number } | null => { const x = normTalk(raw).pct; return x && x.p === p ? { n: x.n, days: Math.max(0, between(x.on, today)) } : null; };
/** 물음에 답이 없었거나 인사를 바로 닫았다. 답이 필요 없는 인사가 스스로 물러난 것은 세지 않는다 */
export const missTalk = (raw: TalkLog): TalkLog => { const log = normTalk(raw); return { ...log, miss: Math.min(20, log.miss + 1) }; };

/** 끼니를 원래 안 먹는다고 했으면 두 달 동안 묻지 않는다 */
const REST_DAYS = 60;
/** 회원이 답을 골랐다 */
export function answerTalk(raw: TalkLog, a: Ans, c: Pick2, o: { id?: string; like?: string } = {}): TalkLog {
  const log = normTalk(raw);
  const until = new Date(Date.parse(`${c.today}T00:00:00Z`) + REST_DAYS * 86_400_000).toISOString().slice(0, 10);
  return {
    ...log, miss: 0, ans: [...log.ans, { a, on: c.today, at: c.now }].slice(-30),
    ...(a === 'noMeal' && o.id ? { rest: { ...log.rest, [o.id]: until } } : {}),
    ...(a === 'like' && o.like ? { like: o.like } : {}),
    ...(a === 'am' || a === 'noon' || a === 'pm' ? { when: a } : {}),
  };
}
/** 받는 말 — 실제로 이어 줄 수 있으면(can) act 와 함께, 아니면 plain 으로 */
export function replyTo(key: string, raw: TalkLog, today: string, can: boolean): { line: string; act?: Reply['act'] } | null {
  const r = REPLIES[key];
  if (!r) return null;
  const log = normTalk(raw);
  const lines = !can && r.plain ? r.plain : r.lines;
  // 받는 말은 늘 있어야 한다 — 다 썼으면 가장 오래된 것
  const line = freshLine(lines, log, today) ?? [...lines].sort((a, b) => since(log.used[b], today) - since(log.used[a], today))[0];
  return { line, ...(can && r.act ? { act: r.act } : {}) };
}
export const usedLine = (raw: TalkLog, line: string, today: string): TalkLog => { const log = normTalk(raw); return { ...log, used: { ...log.used, [line]: today } }; };

// ─── 답에서 읽는 것 ────────────────────────────────────────────────────────

/** 지치고 힘든 것은 나중 답이 앞 답을 뒤집는다. 아픈 것은 나았다고 할 때까지 그대로다 — "피곤해요" 나 "할 만했어요" 가 지우지 않는다 */
const TIRED: readonly Ans[] = ['tired', 'badSleep', 'noPower', 'stiff', 'rough'];
const FINE: readonly Ans[] = ['good', 'easy', 'slept'];
const HURT: readonly Ans[] = ['hurt', 'still'];
type Said = TalkLog['ans'];
const lastOf = (list: Said, of: readonly Ans[]): number => list.reduce((a, x, i) => (of.includes(x.a) ? i : a), -1);
/** 어제 고른 답들(뒤집힌 것은 뺀다) */
export function yesterday(raw: TalkLog, today: string): Ans[] {
  const all = normTalk(raw).ans.filter((x) => { const d = between(x.on, today); return d === 0 || d === 1; });
  // 오늘 이미 나았다고 했으면 어제 아팠던 것을 또 묻지 않는다
  const healed = lastOf(all, ['healed']);
  const list = all.filter((x, i) => between(x.on, today) === 1 && !(HURT.includes(x.a) && i < healed));
  const down = lastOf(list, TIRED) > lastOf(list, FINE);
  return [...new Set(list.filter((x) => (TIRED.includes(x.a) ? down : FINE.includes(x.a) ? !down : true)).map((x) => x.a))];
}
/** 지금 부추기지 않을 사람 — 아프다는 말은 사흘, 지치고 힘들다는 말은 그날과 다음 날 */
export function softOf(raw: TalkLog, today: string): boolean {
  const all = normTalk(raw).ans;
  const near = (i: number, n: number) => { const d = i < 0 ? -1 : between(all[i].on, today); return d >= 0 && d <= n; };
  const hurt = lastOf(all, HURT); const tired = lastOf(all, TIRED);
  return (hurt > lastOf(all, ['healed']) && near(hurt, 3)) || (tired > lastOf(all, FINE) && near(tired, 1));
}
/** 앱을 켰다 — 그날 처음이면 며칠 만인지 적는다. 바뀔 것이 없으면 같은 것을 돌려준다 */
export function seeTalk(raw: TalkLog, today: string): TalkLog {
  const log = normTalk(raw);
  return log.seen === today ? raw : { ...log, seen: today, away: log.seen ? Math.max(0, between(log.seen, today)) : null };
}
const CARE_MS = 14 * 86_400_000;
const FOOD_MS = 60 * 86_400_000;
/** 위기로 읽힌 말은 두 주, 먹는 문제는 두 달 — 그동안 부추기는 말도 먹는 이야기도 하지 않는다 */
export function careOf(raw: TalkLog, now: number): { soft: boolean; noFood: boolean; quiet: boolean } {
  const { crisis, food } = normTalk(raw);
  const in_ = (at: number, ms: number) => at > 0 && Math.abs(now - at) < ms;
  return { soft: in_(crisis, CARE_MS) || in_(food, CARE_MS), noFood: in_(crisis, CARE_MS) || in_(food, FOOD_MS), quiet: in_(crisis, 86_400_000) || in_(food, 86_400_000) };
}

// ─── 날 ────────────────────────────────────────────────────────────────────

/** 설 · 추석(음력 1/1 · 8/15) — 나라의 달력으로 확인한 날짜. 2031년까지 */
const SEOL: Record<'ko' | 'zh', readonly string[]> = {
  ko: ['2027-02-07', '2028-01-27', '2029-02-13', '2030-02-03', '2031-01-23'],
  zh: ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23'],
};
const CHUSEOK: readonly string[] = ['2027-09-15', '2028-10-03', '2029-09-22', '2030-09-12', '2031-10-01'];
export function holidayOf(date: string, lang: string): Holiday | null {
  if (date.endsWith('-01-01')) return 'newyear';
  if (date.endsWith('-12-31')) return 'eve';
  if (lang !== 'ko' && lang !== 'zh') return null;
  const near = (list: readonly string[], from: number, to: number) => list.some((d) => { const x = between(d, date); return x >= from && x <= to; });
  if (near(SEOL[lang], lang === 'ko' ? -1 : 0, lang === 'ko' ? 1 : 3)) return 'seol';
  return near(CHUSEOK, lang === 'ko' ? -1 : 0, lang === 'ko' ? 1 : 0) ? 'chuseok' : null;
}
