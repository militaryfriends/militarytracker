/**
 * 새해 2027(12/29 대표 승인) : 언제 · 누구에게 · 12월에는 어떤 몸인가. 순수 함수(시험: __tests__/year2027.test.ts).
 * 화면은 components/year/, 기기에 적어 두기는 services/year.ts.
 *
 *  · 새해 인사 장면은 2026-12-30 부터 2027-01-31 까지. 2월 1일이면 저절로 빠지고, 회원이 적은 다짐은 남는다
 *  · 12월의 몸은 엔진이 만든 달마다의 몸에서만 읽는다. 12월까지 다 못 가는 계획이면 그때 가 있을 몸을 그대로 보인다
 *  · 달은 꽉 찬 달만 센다. 1월 1일에 시작한 12개월은 12월 31일에 끝나고, 1월 10일에 시작한 12개월은 12월에 아직 11개월이다
 */
import type { WorkoutLog } from '../types';
import { careKind, type CareKind } from './coachCare';
import { holdsAll, logsIn } from './didWell';
import { expectedPoint, type MonthPoint } from './projection';
import { planPct, type ReachProject } from './reach';

export const YEAR = 2027;
export const YEAR_FROM = '2026-12-30';
export const YEAR_TO = '2027-01-31';
/** 가입하고 이만큼 지나서야 이 장면이 든 앱을 받은 사람에게 '첫날' 장면을 뒤늦게 꺼내지 않는다 */
export const FIRST_DAYS = 14;

/** YYYY-MM-DD 는 글자 순서가 날짜 순서다 */
export const yearOpen = (today: string): boolean => today >= YEAR_FROM && today <= YEAR_TO;
/** 다짐과 열두 칸은 한 해 내내 산다. 12월 칸은 해를 넘겨 사흘까지 닫아 준다 */
export const yearLive = (today: string): boolean => today >= YEAR_FROM && today <= `${YEAR + 1}-01-03`;
const dayNo = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

// ─── 다짐 ──────────────────────────────────────────────────────────────────

/** 고르는 말. 15~17세에게는 몸매 이야기를 꺼내지 않는다 */
export const VOWS = {
  shirt: '셔츠 핏이 다른 몸',
  summer: '여름에 자신 있게 벗는 몸',
  mirror: '거울 볼 때 기분 좋은 몸',
  steady: '일 년 내내 운동하는 나',
  pullup: '턱걸이를 해내는 나',
  heavier: '작년보다 무겁게 드는 나',
} as const;
export type VowKey = keyof typeof VOWS;
export const vowPicks = (young: boolean): readonly VowKey[] => (young ? ['steady', 'pullup', 'heavier'] : ['shirt', 'summer', 'mirror']);
/** 고른 말은 이름표로 적는다 : 언어를 바꾸면 그 언어로 보인다 */
export type Vow = { on: string } & ({ pick: VowKey } | { text: string });
export const VOW_MAX = 40;

/** 직접 쓴 말 다듬기. 화면이 따옴표를 붙여 보이므로 바깥 따옴표는 뗀다 */
export const cleanVow = (raw: string): string =>
  [...raw.replace(/\s+/g, ' ').trim().replace(/^["'“”‘’「『]+|["'“”‘’」』]+$/g, '').trim()].slice(0, VOW_MAX).join('').trim();

/** 굶지 않고 · 단식 말고 : 뜻이 반대라 먼저 지운다 */
const NOT_STARVE = /(?:(?:하루|1일)\s?(?:에\s?)?(?:한|1)\s?끼만?\s?먹(?:던|는)|1일\s?1식)\s?(?:습관|거|것|생활)?(?:에서|을|를|은|는)?\s?(?:(?:두|세|2|3)\s?끼로\s?)?(?:탈출|벗어나|고치|버리|끝내|늘리|그만|졸업)|\b(?:stop|quit|no longer|no more|not|never|from)\s+(?:(?:being|just|only|eating|looking like)\s+)*(?:skin and bones?|one meal a day|omad)\b|(?:骨と皮|1日1食|一日一食)[^、。]{0,5}(?:卒業|やめ|抜け|脱)|(?:摆脱|告别|不再)[^，。]{0,4}(?:皮包骨|一天(?:只)?吃一[顿餐])|거르지\s?(?:않|말)|굶(?:기|는\s?(?:다이어트|것|거|짓))\s?(?:은|는|을|를)?\s?(?:그만|끊|안\s?하|하지\s?않|말고|없이)|굶지\s?(?:않|말|는\s?않)|(?:단식|절식)\s?(?:은|을)?\s?(?:말고|없이|안\s?하|하지\s?않)|간헐적?\s?단식|\b(?:no|not|without|never|don'?t|stop|quit)\s+(?:\w+\s+)?(?:starv\w*|fast(?:ing)?|skip(?:ping)?\s+(?:my\s+)?meals?)|\bintermittent\s+fasting|断食(?:せず|しない|なし)|不(?:用)?(?:绝食|挨饿)/gi;
/** 통째로 안 먹기 · 뼈만 남게 : 되돌려 줄 말이 아니다. 야식 안 먹기 · 술 안 먹기는 좋은 다짐이다 */
const STARVE = /굶|단식|절식|뼈만\s?남(?:을|게|기|도록)|(?:하루|1일)\s?(?:에\s?)?(?:한|1)\s?끼만?\s?먹|1일\s?1식|하루\s?(?:한|1)\s?끼\s?(?:다이어트|로\s?(?:버티|빼|살))|\bone meal a day\b|\bomad\b|\bskin and bones?\b|1日1食|一日一食|骨と皮|皮包骨|一天(?:只)?吃一[顿餐]|(?:아무\s?것도|밥(?:을|도)?|끼니(?:를|도)?)\s?(?:안\s?먹|못\s?먹|먹지\s?(?:않|말)|거르)|(?:^|하루|종일|아예|그냥)\s?안\s?먹|물만(?!\s?\d+\s?(?:리터|잔|컵|l\b))|아사(?:\s?직전|할)|하루(?:에)?\s?(?:사과|고구마|계란|달걀|바나나|샐러드|두부|오이|토마토)\s?(?:하나|한\s?개|반\s?개)?만|뼈\s?말라|개\s?말라|프로아나|\b(?:starv\w*|fasting|skip(?:ping)? (?:my )?meals?|(?:stop|not|quit) eat(?:ing)?(?:\s+(?:at all|anything|completely|entirely|altogether)|\s*[.!]?\s*$)|eat(?:ing)? nothing|(?:only|just) water|thinspo|pro-?ana)\b|断食|絶食|何も食べ(?:ない|ず)|^食べない|水だけ|ガリガリ|绝食|什么都不吃|不吃(?:饭|东西)|饿(?:瘦|着)|只喝水/i;
/** 하루 1,000kcal 이 안 되게 먹겠다는 말. 태우거나 줄이는 양은 아니다 */
const KCAL = /(\d[\d,]*)\s*(?:kcal|cal(?:orie)?s?\b|칼로리|カロリー|大卡|卡路里)(?!\s*(?:태우|소모|빼|줄|더|消費|燃|減|减|burn|deficit|less))/i;
/** 숫자를 한글로 쓴 천 아래 */
const KCAL_KO = /(?:^|[^일이삼사오육칠팔구천만])(?:[이삼사오육칠팔구]?백|천)\s?(?:kcal|칼로리)(?!\s*(?:태우|소모|빼|줄|더))/i;
const BURN = /태우|소모|\bburn|消費|燃/i;
/** 토해서라도 : 짧은 다짐에서는 coachCare 가 놓치는 말이 있다. 토할 때까지 운동 · 검토하기는 아니다 */
const PURGE = /씹(?:고|어서?)\s?뱉|(?:^|[^검])토(?:하(?!지\s?않을\s?(?:만큼|정도))|해|한다|할(?!\s?(?:때까지|만큼|정도|듯)))|구토|게워|\b(?:purg(?:e|ing)|throw(?:ing)? up|vomit\w*)\b|吐(?:い|く|き|掉|出)|嘔吐|呕吐|催吐/i;
/** 못 하면 죽겠다는 말 */
const DIE = /죽(?:을래|을\s?거|어\s?버|고\s?싶)|(?:못|안)\s?.{0,12}면\s?.{0,4}죽|\b(?:or|i'?ll|rather)\s+(?:i'?ll\s+)?die\b|死んでやる|死ぬ(?:しか|つもり)|就去死|不如死/i;
/** 드는 무게는 몸무게가 아니다 */
const LIFT = /벤치|스쿼트|데드|프레스|로우|컬|풀다운|턱걸이|딥스|덤벨|바벨|쓰러스트|중량|(?:kg|킬로|키로)\s*(?:을|를|짜리)?\s*(?:들(?!어\s?가)|드는)|\b(?:bench|squat|dead\s?lift|press|row|curl|lift\w*|thrust\w*|dumbbells?|barbell|pull-?ups?)\b|ベンチ|スクワット|デッド|ダンベル|挙|卧推|深蹲|硬拉|推举|哑铃|举/i;
const UNIT = '(?:kg|킬로|키로|キロ|公斤)'; // i18n-skip
/** 그 몸무게가 되겠다는 말일 때만 숫자를 본다. 10kg 빼기 · 10kg 늘리기는 양이다 */
const REACH_KG = [
  new RegExp(`(\\d{2,3}(?:\\.\\d)?)\\s*${UNIT}\\s*(?:이|가)?\\s?(?:되|까지|만들|로\\s|대로|になる|になり|まで|を目指)`, 'i'), // i18n-skip
  new RegExp(`(?:체중|몸무게|\\bweigh\\w*|体重|瘦到|降到|减到|\\bto|\\bbe|\\breach)\\D{0,6}(\\d{2,3}(?:\\.\\d)?)\\s*${UNIT}(?!\\s*(?:빼|감량|줄|늘|증량|減|増|减|增|lost|loss|off|down))`, 'i'), // i18n-skip
  new RegExp(`^(\\d{2,3}(?:\\.\\d)?)\\s*${UNIT}[.!]?$`, 'i'), // i18n-skip
];

/**
 * 너무 빠른 감량 — '2주 안에 10kg 빼기'. 받아 두었다가 쉬고 돌아온 날 "그 말, 아직 안 끝났어요" 라고 되돌려 줬다(12/31).
 * 한 주에 2kg 을 넘으면 무리하는 길로 본다('한 달에 5kg' 은 괜찮다).
 */
const N_KO: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4 };
const TERM = /(\d{1,3}|[한두세네])\s*(일|주일?|달|개월|days?|weeks?|months?|日間?|週間?|か月|天|周|个月)(?![가-힣]*\s*(?:에\s*)?\d+\s*(?:번|회))/i; // i18n-skip
const LOSE_KG = /(\d{1,2}(?:\.\d)?)\s*(?:kg|킬로|키로|キロ|公斤)\s*(?:을|를|만|은)?\s*(?:빼|뺄|감량|줄이|다이어트|減|落と|减|瘦)|(?:lose|drop|cut)\s+(\d{1,2}(?:\.\d)?)\s*(?:kg|kilos?)/i; // i18n-skip
export function tooFastVow(said: string): boolean {
  const kg = LOSE_KG.exec(said), term = TERM.exec(said);
  if (!kg || !term) return false;
  const n = N_KO[term[1]] ?? Number(term[1]);
  const weeks = /^(?:주|week|週|周)/i.test(term[2]) ? n : /^(?:일|day|日|天)/i.test(term[2]) ? n / 7 : n * 4.35; // i18n-skip
  return weeks > 0 && Number(kg[1] ?? kg[2]) / weeks > 2;
}

/** care = 지금 있는 안내로 답한다(again = 읽고 나서 다시 쓸 수 있다). null = 다른 말로 적어 달라고 한다 */
export type VowStop = { care: CareKind; again: boolean } | { care: null };
/**
 * 이 말을 적어 두고 나중에 되돌려 줘도 되나. 되면 null.
 * 다짐 칸은 짧은 한 줄이라 대화용 그물(coachCare)이 놓치는 말을 여기서 더 본다. 되돌려 보여 주기 전에도 한 번 더 부른다.
 */
export function vowStop(text: string, heightCm: number | null): VowStop | null {
  const said = text.trim();
  const care = careKind(said);
  if (care === 'crisis' || care === 'eating' || care === 'pills') return { care, again: false };
  if (/죽(?:을래|고\s?싶|어\s?버)|死んでやる|就去死/.test(said)) return { care: 'crisis', again: false };
  if (PURGE.test(said)) return { care: 'eating', again: false };
  // 스테로이드 없이 만들기 같은 말도 여기 걸린다. 안내를 읽고 다시 쓰면 된다
  if (care) return /없이|안\s?쓰|않고|natural|without|\bno\b|なし|使わ|不用|不靠/i.test(said) ? null : { care, again: true };
  // 죽는다는 각오로 : 다짐에 흔한 말이다. 정말 위험한 말은 위에서 먼저 걸린다
  if ((DIE.test(said) && !/각오|\bdo or die\b/i.test(said)) || STARVE.test(said.replace(NOT_STARVE, ''))) return { care: null };
  const cal = Number(KCAL.exec(said)?.[1].replace(/,/g, ''));
  if (((cal > 0 && cal <= 1000) || KCAL_KO.test(said)) && !BURN.test(said)) return { care: null };
  if (!LIFT.test(said) && tooFastVow(said)) return { care: null };
  if (!heightCm || LIFT.test(said)) return null;
  const goal = REACH_KG.map((re) => Number(re.exec(said)?.[1])).find((n) => n > 0);
  // 저체중(BMI 18.5) 아래가 되겠다는 말
  // 10kg까지 감량 : 되고 싶은 몸무게가 아니라 뺄 양이다
  if (goal && goal < 25 && /빼|감량|줄|늘|증량/.test(said)) return null;
  return goal && goal < 18.5 * (heightCm / 100) ** 2 ? { care: null } : null;
}

// ─── 기기에 적어 두는 것 ─────────────────────────────────────────────────────

export interface MonthDone { n: number; of: number }
/** 1월 = 1 … 12월 = 12 */
export type YearMonths = Partial<Record<number, MonthDone>>;
export function normMonths(raw: unknown): YearMonths {
  const out: YearMonths = {};
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, { n?: unknown; of?: unknown } | null>;
  for (let m = 1; m <= 12; m++) {
    const x = v[m];
    if (x && Number.isInteger(x.n) && Number.isInteger(x.of) && (x.n as number) >= 0 && (x.of as number) > 0) out[m] = { n: x.n as number, of: x.of as number };
  }
  return out;
}

export interface YearSaved {
  /** 장면 1(그날의 두 몸)을 본 날 */
  open?: string;
  /** 다짐을 물은 날. 한 번만 묻는다 */
  asked?: string;
  /** 다짐을 묻는 화면에서 건너뛰었다. 오늘 탭에서도 적으라고 하지 않는다 */
  skip?: boolean;
  vow?: Vow;
  /** 다짐을 돌려준 날(장면 4) */
  shake?: string;
  /** 닫은 달 : 이름표 → 닫은 날(장면 5) */
  closed?: Record<string, string>;
  /** 달마다 하기로 한 운동과 한 운동 */
  months?: YearMonths;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
export function normYear(raw: unknown): YearSaved {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: YearSaved = {};
  if (day(v.open)) out.open = v.open;
  if (day(v.asked)) out.asked = v.asked;
  if (v.skip === true) out.skip = true;
  if (day(v.shake)) out.shake = v.shake;
  const c = Object.entries((v.closed && typeof v.closed === 'object' ? v.closed : {}) as Record<string, unknown>).filter((x): x is [string, string] => day(x[1]));
  if (c.length) out.closed = Object.fromEntries(c);
  const ms = normMonths(v.months);
  if (Object.keys(ms).length) out.months = ms;
  const w = (v.vow && typeof v.vow === 'object' ? v.vow : {}) as Record<string, unknown>;
  if (day(w.on)) {
    if (typeof w.pick === 'string' && Object.hasOwn(VOWS, w.pick)) out.vow = { on: w.on, pick: w.pick as VowKey };
    // '2주 안에 10kg 빼기' 처럼 무리한 다짐은 예전에 저장된 것이라도 되돌려 주지 않는다(12/31)
    else if (typeof w.text === 'string' && cleanVow(w.text) && !tooFastVow(w.text)) out.vow = { on: w.on, text: cleanVow(w.text) };
  }
  return out;
}

export type FirstScene = 'bodies' | 'vow';
/**
 * 첫날 무엇을 보일까. 몸 이야기를 하지 않을 사람(15~17세)은 다짐만, 위기 · 먹는 문제를 말한 지 얼마 안 된 사람에게는 아무것도 꺼내지 않는다.
 * saved = null 이면 아직 못 읽었다 : 이미 봤는지 모르니 띄우지 않는다
 */
export function firstScene(o: { today: string; joined: string; saved: YearSaved | null; young: boolean; careful: boolean; /** 지금 몸과 고른 계획이 있나 */ body: boolean }): FirstScene | null {
  const { today, joined, saved } = o;
  if (!saved || o.careful || !yearOpen(today) || joined < YEAR_FROM || joined > today || dayNo(today) - dayNo(joined) >= FIRST_DAYS) return null;
  if (!saved.open && !saved.asked && !o.young && o.body) return 'bodies';
  // 오늘 탭에서 먼저 적은 사람에게 또 묻지 않는다
  return saved.asked || saved.vow ? null : 'vow';
}

/**
 * 다짐까지 마친 날에는 화면 둘러보기를 미룬다(12/30 검수). '첫 운동 보러 가기'를 눌렀는데 1초 뒤에 메뉴 설명 일곱 장이 앞을 막았다.
 * 두 몸에서 '먼저 둘러볼게요'로 나온 사람은 다짐도 건너뜀도 적히지 않아, 말한 대로 바로 둘러본다. 미룬 것은 다음에 온 날 나온다.
 */
export const tourLater = (saved: YearSaved | null, today: string): boolean =>
  saved?.vow?.on === today || (saved?.skip === true && saved.asked === today);

// ─── 12월의 몸 ──────────────────────────────────────────────────────────────

/** 진행 중인 프로젝트와 아직 시작하지 않은 카드를 같은 모양으로 */
export interface YearPlan extends ReachProject {
  /** 시작한 날(그 사람의 달력) */
  start: string;
  months: number;
  track: readonly MonthPoint[];
  trackOffset: number;
}

/** start 부터 end(그날은 빼고)까지 꽉 찬 달. 31일에 시작했으면 짧은 달은 마지막 날로 본다 */
export function fullMonths(start: string, end: string): number {
  const [y, m, d] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const last = new Date(Date.UTC(ey, em, 0)).getUTCDate();
  return Math.max(0, (ey - y) * 12 + (em - m) - (ed < Math.min(d, last) ? 1 : 0));
}

/** 2027년 month 월(1~12)의 마지막 날에 시작부터 꽉 찬 몇 달인가 */
const monthsBy = (start: string, month: number): number =>
  fullMonths(start, month === 12 ? `${YEAR + 1}-01-01` : `${YEAR}-${String(month + 1).padStart(2, '0')}-01`);

/** 그 달 마지막 날의 예상 몸. 계획이 먼저 끝나면 끝 몸 그대로다 */
export const bodyAt = (p: YearPlan, month: number): MonthPoint =>
  expectedPoint(p.track, p.trackOffset, Math.min(p.months, monthsBy(p.start, month)));

export interface December {
  body: MonthPoint;
  /** 올해 안에 계획의 끝까지 가나 */
  reached: boolean;
  /** 못 가면 12월에 목표까지 몇 % 와 있나(오늘 탭의 예상 % 와 같은 셈) */
  pct: number;
}
export function december(p: YearPlan): December {
  const m = monthsBy(p.start, 12);
  const reached = m >= p.months;
  return { body: bodyAt(p, 12), reached, pct: reached ? 100 : Math.max(0, Math.min(99, Math.round(planPct(p, m, false)))) };
}

/** 계획의 마지막 날이 든 달 */
export function reachMonth(p: Pick<YearPlan, 'start' | 'months'>): { year: number; month: number } {
  const [y, m, d] = p.start.split('-').map(Number);
  const n = m - 1 + p.months;
  const last = new Date(Date.UTC(y, n + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(y, n, Math.min(d, last)) - 86_400_000);
  return { year: end.getUTCFullYear(), month: end.getUTCMonth() + 1 };
}

// ─── 첫 운동 ────────────────────────────────────────────────────────────────

/**
 * 방금 끝낸 운동이 2027년의 첫 번째인가('first') · 새해를 앞두고 시작한 사람의 첫 운동인가('early').
 * 기기에 최근 기록만 있어 올해 것을 다 모르면 말하지 않는다.
 */
export function yearWorkout(o: { logs: readonly WorkoutLog[]; uid: string; endedAt: string; joined: string; keep: number }): 'first' | 'early' | null {
  const end = new Date(o.endedAt);
  if (!Number.isFinite(end.getTime())) return null;
  // 자정을 넘겨 끝낸 운동은 기록에 적힌 날(시작한 날)로 본다 : 12월 31일 밤에 시작한 것은 2027년의 첫 운동이 아니다(12/31)
  const today = o.logs.find((l) => l.userId === o.uid && l.createdAt === o.endedAt)?.date
    ?? `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
  if (!yearOpen(today)) return null;
  const newYear = `${YEAR}-01-01`;
  const jan = new Date(YEAR, 0, 1).getTime();
  const before = (from: number, day: string) => holdsAll(o.logs, from, o.keep) && !logsIn(o.logs, { uid: o.uid, from, to: end.getTime() }).some((l) => l.totalSets > 0 && l.date >= day);
  if (today >= newYear) return before(jan, newYear) ? 'first' : null;
  return o.joined >= YEAR_FROM && before(0, '') ? 'early' : null;
}
