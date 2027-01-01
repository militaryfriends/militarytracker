/**
 * 유산소 기록(2027-01-01 대표: "AI 코치도 유산소 기록을 읽고 답하게") — 기록에서 현황 줄을 만든다. 순수 함수.
 *
 * 다음에 넣을 값은 앱 유산소 화면과 같은 규칙(engine/cardioFit, 원본 src/utils/cardioFit.ts)으로 정한다 — 모델이 정하지 않는다.
 * 코치가 "경사 13" 이라고 했는데 화면에 12 가 떠 있으면 회원은 무엇을 따라야 할지 모른다.
 * 구간 이름(label)처럼 기기에서 온 글자는 넘기지 않는다 : 기구에 넣은 숫자만. 칼로리도 넣지 않는다.
 */
import { CARDIO_DAY_IDX, cardioById, cardioMinutes, cardioName, cardioTitle, type CardioDone, type CardioMachine, type CardioStep } from '../engine/cardio';
import { cardioFit, doneSteps, normCardio, type CardioFit, type CardioLog } from '../engine/cardioFit';

export { CARDIO_DAY_IDX };
export type { CardioDone, CardioMachine };
/** 서버에서 읽은 유산소 칸 — 범위 안 숫자만 */
export function cardioOf(raw: unknown): CardioDone | undefined {
  const c = normCardio(raw);
  return c ? { ...c, steps: c.steps.map(({ min, inc, kmh, lv, watt }) => ({ min, ...(inc === undefined ? {} : { inc }), ...(kmh === undefined ? {} : { kmh }), ...(lv === undefined ? {} : { lv }), ...(watt === undefined ? {} : { watt }) })) } : undefined;
}

/** 요일 루틴(plans/{uid}.days)에서 이름과 회원이 정한 유산소만 — cardio 가 없는 날은 손대지 않은 날이다(앱 utils/cardioDay) */
export const cardioDays = (raw: unknown): { name: string; cardio?: string[] }[] | null =>
  (Array.isArray(raw) ? raw.slice(0, 7).map((d: { name?: unknown; cardio?: unknown } | null, i) => ({
    name: (typeof d?.name === 'string' ? d.name.replace(/[<>{}\n\r]/g, '').trim().slice(0, 20) : '') || `${i + 1}일차`,
    ...(Array.isArray(d?.cardio) ? { cardio: d.cardio.filter((x): x is string => typeof x === 'string' && !!cardioById(x)).slice(0, 3) } : {}),
  })) : null);

/** 인클라인 벤치 · 푸시업은 근력 종목이다 */
const INCLINE = '인클라인(?!\\s?(?:벤치|덤벨|바벨|스미스|체스트|해머|프레스|푸시|푸쉬|플라이|컬|로우|레이즈|케이블|머신))';
/** 유산소 이야기 — 한 · 영 · 일 · 중 */
export const CARDIO_Q = new RegExp([
  `유산소|러닝|런닝|달리기|조깅|걷기|걸었|걸을|걸어|계단|천계|스텝\\s?밀|트레드밀|${INCLINE}|자전거|실내\\s?사이클|시속|경사|속도\\s?\\d`,
  '\\bcardio\\b|treadmill|\\brunning\\b|\\bjog|\\bwalk(?:ing|ed)?\\b|stair ?(?:master|climber|mill|case)|\\bstairs\\b|\\bincline(?! (?:bench|press|dumbbell|db|barbell|smith|push|curl|row|fly|chest))|\\bcycling\\b|(?:stationary|exercise) bike|\\bkm\\/h\\b',
  '有酸素|ランニング|ジョギング|ウォーキング|トレッドミル|階段|傾斜|エアロバイク|時速',
  '有氧|跑步|慢跑|快走|爬楼|楼梯机|坡度|动感单车|时速',
].join('|'), 'i');
/** 기구에 넣는 값 · 다음에 얼마로 할지를 묻는 말 */
const SET_Q = /속도|경사|시속|단계|레벨|올[려리릴]|높[여이일]|낮[춰추출]|다음|몇\s?분|늘[려리]|faster|slower|speed|incline|level|next|longer|速度|傾斜|上げ|下げ|次|坡度|提高|降低|下次/i;
/** 체중 이야기가 같이 있으면 유산소 값을 묻는 것이 아니다("유산소 하는데 빠지는 속도가 느려요") */
const WEIGHT = /살|체중|몸무게|빠[지졌질진]|weight|lose|lost|体重|痩|瘦|减/i;
/** 유산소 값을 묻는 질문 — '속도' 하나 때문에 진행(체중) 질문으로 갈리지 않게(intent.scoreIntent) */
export const cardioAsk = (q: string): boolean => CARDIO_Q.test(q) && SET_Q.test(q) && !WEIGHT.test(q);

/** 걷기 · 계단에서 힘이 실리는 곳 — 이 말이 있으면 올리라고 하지 않는다(engine/cardioFit 의 soreLegs 와 같은 네 곳 + 이어진 곳) */
export const LEG_SORE = /무릎|발목|고관절|허리|골반|사타구니|정강이|종아리|발바닥|아킬레스|\bknees?\b|\bankles?\b|\bhips?\b|\bback\b|\bshins?\b|膝|ひざ|足首|股関節|腰|脚踝|髋/i;

/** 살 빠지는 이야기가 중심인 질문 — 그때는 이번 주 유산소 한 줄만 준다(기록을 다 주면 답이 경사 · 속도 이야기로 샌다) */
export const weightTalk = (q: string): boolean => WEIGHT.test(q);

const MACHINE_Q: [CardioMachine[], RegExp][] = [
  [['stair'], /계단|천계|스텝\s?밀|stair|階段|爬楼|楼梯/i],
  [['bike'], /자전거|사이클|\bbike\b|cycling|バイク|单车|自行车/i],
  [['incline'], /인클라인|경사|\bincline\b|傾斜|坡度/i],
  [['walk', 'incline'], /걷|걸[었을어]|\bwalk|ウォーキング|快走/i],
  [['treadmill', 'incline', 'walk'], /러닝\s?머신|런닝\s?머신|트레드밀|treadmill|トレッドミル|跑步机/i],
  [['treadmill'], /달리|뛰|조깅|러닝(?!\s?머신)|런닝(?!\s?머신)|\brun|\bjog|ランニング|ジョギング|跑步(?!机)|慢跑/i],
];
/** 질문에 나온 기구 — 없으면 null(모든 유산소) */
export const askedMachines = (q: string): CardioMachine[] | null => {
  const hit = MACHINE_Q.filter(([, re]) => re.test(q)).flatMap(([m]) => m);
  return hit.length ? [...new Set(hit)] : null;
};

export interface CardioLine {
  t: string;
  /** 다리 · 허리가 아플 때의 글 — 올리라고 하지 않는다 */
  sore?: string;
  machine?: CardioMachine;
  /** 이번 주에 몇 번 했는지 · 기록이 없다는 줄 */
  brief?: boolean;
}
type Log = CardioLog & { date: string };

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const HARD = { 1: '가벼웠다고 함', 2: '적당했다고 함', 3: '힘들었다고 함' } as const;
const setsText = (s: readonly CardioStep[]): string => (s.length === 1 ? s[0].set : s.map((x) => `${x.set} ${x.min}분`).join(', '));
const mins = (l: Log) => Math.max(0, Math.round(l.durationSec / 60));

const BY: Record<NonNullable<CardioFit['by']>, string> = {
  light: '지난번이 가벼웠다고 함', twice: '지난 두 번을 끝까지 함', short: '지난번에 중간에 멈춤', rest: '3주 넘게 쉼',
  hard: '지난번이 힘들었다고 함, 힘들지 않게 끝까지 한 번 하면 그때 올림', almost: '끝까지 채우는 것이 먼저, 그 뒤에 올림',
  sore: '아픈 곳이 있는 동안은 올리지 않음', end: '값은 더 바꾸지 않음', once: '한 번 더 끝까지 하면 올릴 때',
};
function next(f: CardioFit): string {
  const why = f.by ? ` : ${BY[f.by]}` : '';
  if (f.diff && f.from === 'up') return `다음은 한 단계 올릴 때(${f.diff})${why}`;
  if (f.diff && (f.from === 'down' || f.from === 'back')) return `다음은 한 단계 낮출 것(${f.diff})${why}`;
  return `다음도 지난번 값 그대로${why}`;
}

/** 한 번 — "1/1(오늘) 경사 12 · 시속 4.8, 30분 끝까지, 힘들었다고 함" */
function once(l: Log, today: string, full: boolean): string {
  const c = cardioById(l.exercises[0].id)!;
  const s = doneSteps(c, l);
  const plan = cardioMinutes({ steps: s });
  const did = mins(l);
  const hard = l.exercises[0].cardio?.hard;
  const set = full || s.length === 1 ? setsText(s) : `구간 ${s.length}개`;
  return [`${md(l.date)}${l.date === today ? '(오늘)' : ''} ${set}`, did >= plan * 0.9 ? `${did}분 끝까지` : `${plan}분 중 ${did}분`, ...(hard ? [HARD[hard]] : [])].join(', ');
}

export const cardioLogs = (logs: readonly { date: string; createdAt: string; dayIdx?: number; durationSec?: number; exercises: readonly { id: string; cardio?: CardioDone }[] }[]): Log[] =>
  logs.filter((l) => l.dayIdx === CARDIO_DAY_IDX && /^\d{4}-\d{2}-\d{2}$/.test(l.date) && !!cardioById(l.exercises[0]?.id ?? '') && Number(l.durationSec) > 0)
    .map((l) => ({ ...l, dayIdx: CARDIO_DAY_IDX, durationSec: Number(l.durationSec) }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

/** 유산소를 물었을 때 주는 줄 */
export function cardioLines(all: readonly Log[], o: {
  now: number;
  today: string;
  /** 이번 주 월요일(YYYY-MM-DD) */
  monday: string;
  /** 감량 단계 + 헬스장 — 앱 유산소 화면이 값을 올리고 내려 주는 회원(hooks/useCardio 의 smart) */
  cut: boolean;
  /** 최대 감량이면 주 3~4회, 아니면 주 2~3회(utils/cardioRec) */
  fast: boolean;
  /** 요일 루틴 — 회원이 유산소를 직접 넣거나 뺀 날만 cardio 가 있다 */
  days?: readonly { name: string; cardio?: readonly string[] }[] | null;
  /** 나이 · 키 · 체중 — 처음에 더 낮게 시작하는 회원인지(engine/cardioFit) */
  p?: { age?: number | null; height?: number | null; weight?: number | null } | null;
}): CardioLine[] {
  const out: CardioLine[] = [];
  const week = all.filter((l) => l.date >= o.monday && l.date <= o.today);
  const [lo, hi] = o.fast ? [3, 4] : [2, 3];
  if (all.length || o.cut) {
    const left = lo - week.length;
    out.push({ brief: true, t: `이번 주 유산소: ${week.length ? `${week.length}번, 모두 ${week.reduce((a, l) => a + mins(l), 0)}분` : '아직 없음'}${
      o.cut ? ` (감량 단계 권장 주 ${lo}~${hi}회${left > 0 ? `까지 ${left}번 남음` : '를 채움'})` : ''}` });
  }
  const set = (o.days ?? []).filter((d) => d.cardio);
  if (set.length) {
    const has = set.filter((d) => d.cardio!.length);
    out.push({ t: has.length
      ? `회원이 요일 루틴에 넣어 둔 유산소: ${has.slice(0, 7).map((d) => `${d.name}에 ${d.cardio!.map((id) => cardioTitle(cardioById(id)!)).join(' · ')}`).join(', ')}`
      : '회원이 요일 루틴에서 유산소를 직접 뺌 : 먼저 다시 넣으라고 하지 않는다' });
  }
  const easy = cardioById('cardio_incline_easy')!;
  const low = o.cut ? cardioFit({ c: easy, logs: all, smart: true, p: o.p, now: o.now }) : null;
  if (low?.from === 'start') out.push({ t: `${easy.name}: 이 회원은 처음에 ${low.steps[0].min}분, ${low.steps[0].set} 로 낮게 시작한다(앱 유산소 화면도 이 값)` });
  if (!all.length) return [...out, { brief: true, t: '유산소 기록: 아직 없음 : 했다고 말하지 않는다' }];
  for (const id of [...new Set(all.map((l) => l.exercises[0].id))].slice(0, 4)) {
    const c = cardioById(id)!;
    const mine = all.filter((l) => l.exercises[0].id === id);
    const fit = (pain: string[]) => next(cardioFit({ c, logs: all, smart: true, pain, now: o.now }));
    const head = `${cardioName(c, doneSteps(c, mine[0]))}: ${mine.slice(0, 3).reverse().map((l, i, a) => once(l, o.today, i === a.length - 1)).join(' → ')}`;
    out.push({ machine: c.machine, t: `${head} — ${fit([])}`, sore: `${head} — ${fit(['knee'])}` });
  }
  out.push(o.cut
    ? { t: "앱 유산소 화면은 위의 '다음' 값으로 열린다. 회원이 직접 바꿔 둔 값이 있으면 그 값이 먼저다", sore: "앱 유산소 화면이 위의 '다음' 값보다 높게 열리면 그 화면에서 숫자를 낮춘다" }
    : { t: "앱 유산소 화면은 지난번 값으로 열린다. 위의 '다음' 값으로 하려면 그 화면에서 숫자를 바꾼다" });
  return out;
}

/** 오늘 한 유산소 한 줄 — "오늘 어땠어요?" 에 */
export function cardioTodayLine(all: readonly Log[], today: string): string | null {
  const l = all.filter((x) => x.date === today);
  return l.length ? `오늘 한 유산소: ${l.slice(0, 3).map((x) => `${cardioTitle(cardioById(x.exercises[0].id)!)} ${mins(x)}분${x.exercises[0].cardio?.hard ? `(${HARD[x.exercises[0].cardio.hard]})` : ''}`).join(' · ')}` : null;
}

/** 질문에 나온 기구의 줄만 — 그 기구 기록이 없으면 없다고 알려 주고 나머지를 준다 */
export function pickCardio<T extends CardioLine>(lines: readonly T[], question: string): { lines: T[]; missing: boolean } {
  if (weightTalk(question)) return { lines: lines.filter((l) => l.brief), missing: false };
  const want = askedMachines(question);
  const rec = lines.filter((l) => l.machine);
  if (!want || !rec.length) return { lines: lines.filter((l) => !l.machine || rec.indexOf(l) < 2), missing: false };
  const hit = rec.filter((l) => want.includes(l.machine!));
  return { lines: lines.filter((l) => !l.machine || (hit.length ? hit.includes(l) : rec.indexOf(l) < 1)), missing: !hit.length };
}
