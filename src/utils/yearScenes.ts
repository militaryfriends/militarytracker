/**
 * 새해 장면 4 · 5(12/29 대표 승인) : 흔들릴 때 첫날의 말을 돌려주고, 달마다 칸을 닫아 준다. 순수 함수(시험: __tests__/yearScenes.test.ts).
 *  · 장면 4 는 1월에만, 한 사람에게 한 번 : 사흘 넘게 쉬다 온 날, 또는 다짐을 적은 지 3주가 지났고 어제오늘 운동을 안 한 날
 *  · 장면 5 는 달의 마지막 날. 늦게 온 사람의 첫 번은 가입 4주째. 기록에서 센 숫자만 쓴다
 */
import type { WeightRecord, WorkoutLog } from '../types';
import { logsIn } from './didWell';
import { trained } from './pt';
import { firstScene, vowStop, YEAR, yearOpen, type Vow, type YearSaved } from './year2027';
import { monthIn } from './yearMonths';

const DAY = 86_400_000;
const noOf = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
const dayOf = (no: number): string => new Date(no * DAY).toISOString().slice(0, 10);
/** a 부터 b 까지 며칠 */
export const daysTo = (a: string, b: string): number => noOf(b) - noOf(a);

export const SHAKE_DAYS = 21;
/** 사흘 넘게 : 마지막 운동 뒤 나흘째부터 */
export const REST_GAP = 4;
/** 3주째라도 어제오늘 운동한 사람은 흔들리는 것이 아니다 */
export const SHAKE_GAP = 2;

/** 쉬다 온 것으로 치는 날수. 주 1~2일 하는 사람은 계획대로 해도 사흘을 쉰다. 그 간격을 넘겨야 쉬다 온 것이다 */
export const restGap = (days: number): number => Math.max(REST_GAP, Math.ceil(7 / Math.max(1, days)) + 1);

/** 마지막으로 운동한 주(월~일)에 계획한 만큼 다 했고 아직 이레가 안 지났다 : 계획대로 쉬는 것이지 흔들리는 것이 아니다 */
export function weekKept(dates: readonly string[], today: string, days: number): boolean {
  const last = dates.reduce((a, d) => (d > a ? d : a), '');
  if (!last || daysTo(last, today) >= 7) return false;
  const mon = noOf(last) - ((noOf(last) + 3) % 7);
  return new Set(dates.filter((d) => noOf(d) >= mon && noOf(d) < mon + 7)).size >= Math.max(1, days);
}

/** lastLog = 마지막으로 운동한 날. 아직 한 번도 안 했으면 다짐을 적은 날부터 센다 */
export function shakeDue(o: { today: string; saved: YearSaved | null; careful: boolean; doneToday: boolean; lastLog: string | null; /** 주 며칠 */ days: number; /** 회원이 정한 쉬는 날 */ offDay: boolean; /** weekKept */ kept?: boolean; /** 지난 7일에 운동한 날 수(오늘 빼고) */ lately?: number }): boolean {
  const v = o.saved?.vow;
  if (!v || o.saved?.shake || o.careful || o.doneToday || o.offDay || o.kept || !yearOpen(o.today) || !monthIn(o.today)) return false;
  const from = o.lastLog && o.lastLog > v.on ? o.lastLog : v.on;
  const gap = daysTo(from, o.today);
  // 3주째 : 화 · 목 · 토로 한 번도 안 거른 사람도 토요일 아침에는 이틀 쉰 것이 된다. 지난 7일에 계획만큼 했으면 흔들리는 것이 아니다(12/30)
  return gap >= restGap(o.days) || (daysTo(v.on, o.today) >= SHAKE_DAYS && gap >= SHAKE_GAP && (o.lately ?? 0) < o.days);
}

// ─── 내 이유 되돌려주기(12/30 케어 ⑦) ───────────────────────────────────────

/** 가입 일주일쯤 : 엿새째부터 스무 날까지 */
export const WHY_FROM = 6;
export const WHY_TO = 20;
/** 적은 지 얼마 안 된 말은 돌려주지 않는다 · 흔들릴 때 장면으로 돌려준 뒤에도 한동안 */
const WHY_OLD = 3;
const WHY_AFTER_SHAKE = 14;
/** 왜 시작했는지 코치가 물어도 되나. 한 번만. 새해 첫날 장면이 물을 사람과 이미 적었거나 안 적겠다고 한 사람에게는 묻지 않는다 */
export const whyAsks = (saved: YearSaved | null, today: string, joined: string): boolean =>
  !!saved && !saved.vow && !saved.asked && !saved.skip && firstScene({ today, joined, saved, young: false, careful: false, body: true }) === null;
/** 오늘 돌려줘도 되는 회원의 한 줄. 적을 때 거른 말이라도 한 번 더 본다 */
export function whyBack(saved: YearSaved | null, today: string, heightCm: number | null): Vow | null {
  const v = saved?.vow;
  if (!v || daysTo(v.on, today) < WHY_OLD) return null;
  const shook = saved?.shake ? daysTo(saved.shake, today) : WHY_AFTER_SHAKE;
  if (shook >= 0 && shook < WHY_AFTER_SHAKE) return null;
  return 'text' in v && vowStop(v.text, heightCm) ? null : v;
}

// ─── 달 닫기 ────────────────────────────────────────────────────────────────

/** 마지막 날 앱을 못 열었으면 이만큼은 뒤늦게라도 닫아 준다 */
export const CLOSE_LATE = 3;
/** 늦게 온 사람의 첫 네 주 */
const FIRST_WEEKS = 28;
/** 닫은 지 얼마 안 됐으면 또 닫지 않는다 */
const CLOSE_GAP = 14;
/** 이보다 적게 한 달에는 뜨지 않는다. 안 했다는 말도 하지 않는다 */
export const CLOSE_LEAST = 3;

export interface Close {
  /** 적어 둘 이름표 : '2027-01' 또는 늦게 온 사람의 'first' */
  tag: string;
  /** 달 닫기면 그 달(1~12), 첫 네 주면 null */
  month: number | null;
  /** 세는 기간. 두 날 다 넣는다 */
  from: string; to: string;
}
const lastOf = (month: number): string => dayOf(Math.floor(Date.UTC(YEAR, month, 1) / DAY) - 1);

/** 오늘 닫아 줄 것. closed = 닫은 이름표 → 그날 */
export function closeDue(o: { today: string; joined: string; closed: Record<string, string> }): Close | null {
  const { today, joined, closed } = o;
  if (Object.values(closed).some((d) => daysTo(d, today) >= 0 && daysTo(d, today) < CLOSE_GAP)) return null;
  // 가입 4주째가 1월을 넘기는 사람 : 1월 31일 대신 그날. 새해에 시작한 사람만
  const four = dayOf(noOf(joined) + FIRST_WEEKS - 1);
  if (joined > `${YEAR}-01-04` && joined <= `${YEAR}-01-31` && !closed.first && daysTo(four, today) >= 0 && daysTo(four, today) <= CLOSE_LATE) {
    return { tag: 'first', month: null, from: joined, to: four };
  }
  for (const m of [monthIn(today), monthIn(today) - 1]) {
    if (m < 1) continue;
    const end = lastOf(m);
    const late = daysTo(end, today);
    const tag = end.slice(0, 7);
    if (late < 0 || late > CLOSE_LATE || closed[tag] || four > end) continue;
    return { tag, month: m, from: `${tag}-01`, to: end };
  }
  // 12월은 해를 넘겨서도 닫아 준다
  const dec = `${YEAR}-12`;
  if (today > `${dec}-31` && daysTo(`${dec}-31`, today) <= CLOSE_LATE && !closed[dec] && four <= `${dec}-31`) return { tag: dec, month: 12, from: `${dec}-01`, to: `${dec}-31` };
  return null;
}

const startMs = (d: string): number => new Date(`${d}T00:00:00`).getTime();
/** 그 기간에 끝낸 운동 */
export const closeLogs = (logs: readonly WorkoutLog[], uid: string, c: Pick<Close, 'from' | 'to'>): WorkoutLog[] =>
  logsIn(logs, { uid, from: startMs(c.from), to: startMs(dayOf(noOf(c.to) + 1)) }).filter(trained);

/** 보조하는 무게라 오를수록 쉬워진다. 늘었다고 칭찬하지 않는다 */
export const ASSISTED: ReadonlySet<string> = new Set(['assistedpullup', 'assisteddip']);

export interface Rise { id: string; from: number; to: number }
/** 가장 많이 오른 무게 하나 : 그 기간 첫날의 최고 세트 → 그 뒤의 최고 세트. 오른 것이 없으면 null */
export function topRise(logs: readonly WorkoutLog[]): Rise | null {
  const first: Record<string, number> = {};
  const best: Record<string, number> = {};
  for (const l of [...logs].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    for (const x of l.exercises) {
      if (ASSISTED.has(x.id)) continue;
      const w = Math.max(0, ...(x.detail ?? []).filter((d) => d.r > 0).map((d) => d.w), x.best?.w ?? 0);
      if (!(w > 0)) continue;
      if (first[x.id] === undefined) first[x.id] = w; else best[x.id] = Math.max(best[x.id] ?? 0, w);
    }
  }
  return Object.keys(best).filter((id) => best[id] > first[id]).map((id) => ({ id, from: first[id], to: best[id] }))
    .sort((a, b) => (b.to - b.from) / b.from - (a.to - a.from) / a.from || b.to - a.to)[0] ?? null;
}

/** 그 기간 첫 체중과 마지막 체중. 두 번 넘게 쟀고, 목표 쪽으로 갔을 때만 말한다 */
export function weightRow(weights: readonly WeightRecord[], uid: string, c: Pick<Close, 'from' | 'to'>, goalKg: number | null): { from: number; to: number } | null {
  const mine = weights.filter((w) => w.userId === uid && w.date >= c.from && w.date <= c.to).sort((a, b) => (a.date === b.date ? Date.parse(a.createdAt ?? '') - Date.parse(b.createdAt ?? '') || 0 : a.date < b.date ? -1 : 1));
  if (goalKg === null || mine.length < 2) return null;
  const from = mine[0].kg;
  const to = mine[mine.length - 1].kg;
  return Math.abs(to - from) >= 0.1 && Math.sign(to - from) === Math.sign(goalKg - from) ? { from, to } : null;
}
