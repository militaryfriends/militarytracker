/* i18n-skip-file */
/**
 * 코치의 '다음 행동' → 내 루틴(12/28 대표: "각 탭이 모두 유기적으로 연결 되어야하는데 그부분이 부족한듯").
 * "다음 상체 날 시티드 케이블로우 대신 덤벨로우 3세트" 라고 해 놓고 바꾸는 일은 회원이 운동 탭에서 직접 찾아 해야 했다.
 * 그 줄 바로 아래에 버튼을 띄워 누르면 바뀌게, 글에서 바꿀 종목 · 넣을 종목 · 오늘 할 날을 읽는다.
 *
 * 새 서버의 코치는 바꿀 종목을 따로 칸(change)에 적어 보낸다 → 그것을 먼저 본다(changeMove). 칸이 없는 답 · 오늘 하는 운동 · 오늘 할 날은 글에서 읽는다.
 * AI 를 부르지 않고 기기 안에서만 본다. 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘다. 그래서
 *  · 앱에 있는 종목 이름이 그대로 적혀 있을 때만, 말의 틀(○○ 대신 △△ · △△ 추가)이 분명할 때만
 *  · 후보를 여럿 준 답("덤벨로우나 바벨로우")에는 뜨지 않는다. 무엇을 넣을지 앱이 고르지 않는다
 *  · 아픈 곳에 힘이 실리는 종목 · 이 장소와 내 기구로 못 하는 종목에는 뜨지 않는다
 *  · 루틴을 바꾸는 버튼은 회원이 그 종목이나 부위를 말했을 때만(coachTopic). 같은 답도 "내일 랙이 없대요" 에 준 것이면 하루 이야기다
 * 순수 함수. Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { canDo } from '../data/equipment';
import { ALL_EX, exById, type Place } from '../data/exercises';
import { hurtsWhere, type Joint } from '../data/joints';
import { hasSimilar, MAX_DAY_EX } from './planAddons';
import type { AskTopic } from './coachTopic';
import type { Plan, SetRecord } from '../types';

export type CoachMove =
  /** where: 'now' = 하는 중인 운동에서, 'plan' = 루틴의 그 날에서 */
  | { kind: 'swap'; where: 'plan' | 'now'; day: number; out: string; in: string }
  /** sets: 하는 중인 운동에 넣을 때 코치가 말한 세트 수("푸시업 2세트 추가") */
  | { kind: 'add'; where: 'plan' | 'now'; day: number; ins: string[]; sets?: number }
  /** 오늘은 이 날을 한다 — 루틴은 그대로 */
  | { kind: 'day'; day: number };

/**
 * 회원이 바란 것 — 코치 AI 가 답과 같이 알려 준다(12/28 새 서버, functions/src/coach/prompt.ts 의 want).
 * body 몸이 이상하다는 말 · today 오늘이나 며칠의 이야기 · plan 앞으로 루틴이 달라지기를 바란다 · none 그 밖
 */
export type CoachWant = 'body' | 'today' | 'plan' | 'none';

/** 코치 AI 가 따로 적은 바꿀 종목(12/28 새 서버, prompt.ts 의 change). 이름은 어느 언어의 답에서든 앱에 저장된 한국어 이름 그대로다. out 이 없으면 새로 넣기 */
export interface CoachChange { day: string | null; out: string | null; in: string }

export interface CoachMoveCtx {
  plan: Plan | null;
  /** 오늘 할 날 */
  today: number;
  /** 하는 중인 운동의 종목(없으면 null) */
  now?: readonly string[] | null;
  /** 그중 남은 세트가 있는 종목 — 다 끝낸 종목은 바꿀 것이 없다. 안 주면 now 전부 */
  left?: readonly string[] | null;
  /** 운동 중에 받은 답 — 그 운동이 끝난 뒤에는 '다음 상체 날' 처럼 루틴의 날을 콕 집은 말에만 버튼을 띄운다 */
  during?: boolean;
  /** 그 답을 받은 운동은 끝났고 지금은 다른 운동을 하는 중이다(하루 두 번) — 지금 운동에는 넣지 않는다 */
  past?: boolean;
  /** 이 답을 받기 전에 오늘 루틴 운동을 끝냈다(stats.ts doneBy) — '오늘 …' 이 돌아보는 말이 되는 때다 */
  done?: boolean;
  /** 코치 AI 가 읽은 회원의 바람. 옛 서버의 답에는 없다 → 앱이 회원의 말을 다 알아들었을 때만 루틴을 바꾼다 */
  want?: CoachWant | null;
  /** 코치 AI 가 따로 적은 바꿀 종목 — want 가 plan 일 때만 본다 */
  change?: CoachChange | null;
  /** 무엇을 물은 답인가(coachTopic askTopic). null 이면 가리지 않는다 — 문장 꼴만 보는 시험에서만 쓴다 */
  topic: AskTopic | null;
  place: Place;
  /** 가진 기구(kitOf) — 안 주면 장소만 본다 */
  kit?: Set<string>;
  /** 목록에 보이는 종목인가. 그림이 없어 숨긴 종목은 코치도 새로 넣지 않는다(12/30) */
  shown?: (id: string) => boolean;
  pain: readonly Joint[];
  /** 화면 언어의 종목 이름 */
  show: (ko: string) => string;
}

/**
 * 버튼으로 반영한 것 — 코치 말풍선에 남긴다(기기에만). day 는 그 날 이름, was · wasDay 는 날을 바꾸기 전에 할 날의 번호와 이름.
 * at · ids 는 루틴에서 바꾼 날의 번호와 바꾼 뒤 그 날의 종목, run 은 어느 운동이었는지(시작 시각), sets 는 운동 중에 바꾸기 전의 세트
 * — 되돌리기가 엉뚱한 날 · 다음 번 운동을 건드리지 않게.
 */
export interface CoachMoved {
  kind: CoachMove['kind']; where: 'plan' | 'now'; day: string; ins: string[]; out?: string; was?: number; wasDay?: string;
  at?: number; ids?: string[]; run?: number; sets?: SetRecord[];
}

/**
 * 반영한 것이 아직 그대로인가 — 루틴이면 그 날 번호, 아니면 0. 그대로가 아니면 −1(되돌리기도 '바꿨어요' 도 보이지 않는다).
 * 이름이 같은 날이 둘인 루틴(홈 푸시 · 홈 푸시)과 다시 짠 루틴에서 다른 날을 되돌리지 않게 번호와 종목까지 본다(12/28 검수).
 */
export function movedAt(m: CoachMoved, c: Pick<CoachMoveCtx, 'plan' | 'today' | 'now'> & { run?: number }): number {
  // 그사이 루틴을 다시 짰으면 돌아갈 번호가 다른 날이다(12/28 검수: 되돌리기가 '코어' 로 갔다)
  if (m.kind === 'day') return c.plan?.days[c.today]?.name === m.day && (m.was === undefined || c.plan.days[m.was]?.name === m.wasDay) ? c.today : -1;
  if (m.where === 'now') return c.now && m.run === c.run && m.ins.every((id) => c.now!.includes(id)) ? 0 : -1;
  const d = m.at === undefined ? undefined : c.plan?.days[m.at];
  return d && m.ids && d.name === m.day && d.ids.join() === m.ids.join() ? m.at! : -1;
}

/**
 * 이 답에 아직 버튼을 띄워도 되나 — 일주일이 지난 답은 그사이 루틴이 바뀌었을 수 있어 글만 보인다.
 * '오늘은 ○○ 하기' · 하는 중인 운동에 넣기는 '오늘'이 그날이라 그날 답에만.
 */
const MOVE_DAYS = 7;
export function moveFresh(m: Pick<CoachMove, 'kind'> & { where?: 'plan' | 'now' }, at: number | undefined, now: number, dayOf: (ms: number) => string): boolean {
  if (!at) return false;
  return m.kind === 'day' || m.where === 'now' ? dayOf(at) === dayOf(now) : now - at < MOVE_DAYS * 86_400_000;
}

// ─── 종목 이름 찾기 ────────────────────────────────────────────────────────

/** 글자 · 숫자(한 · 영 · 일 · 중) — Hermes 가 \p{L} 을 못 읽는 판이 있어 범위로 적는다 */
const WORD = /[a-z0-9가-힣ㄱ-ㅣぁ-ヿー一-龥]/;
/** 띄어쓰기 · 붙임표를 뺀 글과, 그 글자 앞이 낱말의 시작이었는지 */
function flat(text: string): { s: string; head: boolean[] } {
  let s = '';
  const head: boolean[] = [];
  let gap = true;
  for (const c of text.normalize('NFC').toLowerCase()) {
    if (/[\s\-‐‑–]/.test(c)) { gap = true; continue; }
    head.push(gap);
    s += c;
    gap = !WORD.test(c);
  }
  return { s, head };
}

const nameCache = new Map<string, [string, string[]][]>();
/** [붙여 쓴 이름, 그 이름의 종목들] — 긴 이름부터. '덤벨 벤치프레스'가 '벤치프레스'로 잡히지 않게 */
function names(show: (ko: string) => string): [string, string[]][] {
  // 언어마다 한 벌 — 네 언어에서 서로 다른 이름으로 가린다('가슴'은 일본어 · 중국어가 둘 다 胸 이다)
  const key = show('덤벨로우');
  let list = nameCache.get(key);
  if (!list) {
    const by = new Map<string, string[]>();
    const plain = (n: string) => n.replace(/\s*[(（][^)）]*[)）]/g, '');
    for (const e of ALL_EX) {
      for (const n of new Set([e.n, plain(e.n), show(e.n), plain(show(e.n))].map((x) => flat(x).s))) {
        if (n.length < 2) continue;
        const ids = by.get(n);
        if (!ids) by.set(n, [e.id]);
        else if (!ids.includes(e.id)) ids.push(e.id);
      }
    }
    // AI 가 흔히 줄여 적는 이름('스미스머신 벤치' · 'Smith bench') — 다른 종목의 이름과 겹치면 쓰지 않는다
    const press = (n: string) => n.replace(/(.(?:벤치|bench))(?:프레스|press)$/, '$1');
    const smith = (n: string) => n.replace(/^(스미스|smith)(?:머신|machine)/, '$1');
    const lateral = (n: string) => n.replace(/레터럴$/, '레터럴레이즈').replace(/推举$/, '肩推');
    for (const [n, ids] of [...by]) for (const s of [press(n), smith(n), press(smith(n)), lateral(n), n === '사이드레터럴레이즈' ? `덤벨${n}` : n]) if (!by.has(s)) by.set(s, ids);
    list = [...by].sort((a, b) => b[0].length - a[0].length);
    nameCache.set(key, list);
  }
  return list;
}

/** 일본어 · 중국어는 띄어 쓰지 않는다 — 앞말에 붙어 있어도 이름의 시작이다. 가타카나가 이어지면 더 긴 다른 이름이라 아니다 */
const glued = (s: string, i: number): boolean =>
  (/[ァ-ヺー]/.test(s[i]) && !/[ァ-ヺー]/.test(s[i - 1] ?? '')) || (/[ぁ-ゖ一-龥]/.test(s[i]) && !/[가-힣]/.test(s[i - 1] ?? ''));

/** 글 속 종목들을 ⟦0⟧ ⟦1⟧ … 로 바꾼 글과 그 종목들. 앱의 '식단에 담기' 같은 메뉴 이름은 따로 본다(coachPlaces) */
function read(text: string, show: (ko: string) => string): { s: string; hits: string[][] } {
  const { s, head } = flat(text);
  const used: { at: number; end: number; ids: string[] }[] = [];
  for (const [n, ids] of names(show)) {
    for (let i = s.indexOf(n); i >= 0; i = s.indexOf(n, i + 1)) {
      const end = i + n.length;
      if (!(head[i] || glued(s, i)) || used.some((u) => i < u.end && end > u.at)) continue;
      // 영어는 낱말 한가운데서 끝나지 않는다('row' 가 'rowing' 에) — 여럿꼴(lunges · crunches)은 이름에 붙여 읽는다
      const tail = /[a-z]/.test(n[n.length - 1]) && end < s.length && /[a-z]/.test(s[end]) && !head[end];
      const many = !tail ? 0 : /^s(?![a-z])/.test(s.slice(end)) || (s[end] === 's' && head[end + 1]) ? 1 : /(?:ch|sh|s|x)$/.test(n) && s.startsWith('es', end) && (head[end + 2] || !/[a-z]/.test(s[end + 2] ?? '')) ? 2 : 0;
      if (tail && !many) continue;
      used.push({ at: i, end: end + many, ids });
    }
  }
  used.sort((a, b) => a.at - b.at);
  let out = '';
  let from = 0;
  used.forEach((u, k) => { out += `${s.slice(from, u.at)}⟦${k}⟧`; from = u.end; });
  return { s: out + s.slice(from), hits: used.map((u) => u.ids) };
}

/** 글 속 종목을 ⟦0⟧ ⟦1⟧ … 로 바꾼 글(붙여 쓴 꼴)과 그 종목들 — 회원이 한 부탁을 읽을 때(utils/coachHearPlan.ts) */
export const readEx = (text: string, show: (ko: string) => string): { s: string; hits: string[][] } => read(text, show);

// ─── 문장 꼴 ───────────────────────────────────────────────────────────────
/**
 * 종목은 ⟦0⟧ ⟦1⟧, 날 이름은 ⟪⟫ 로 바꾼 **한 줄 전체**가 아래 꼴과 딱 맞을 때만 버튼을 띄운다. 다른 말이 한마디라도 섞이면 띄우지 않는다.
 * 처음에는 글 속에서 '대신 · 추가' 를 찾았는데, 검수(12/28)가 틀린 버튼을 쏟아 냈다: "바꾸지 말고 그대로", "기구가 차 있으면 … 대신",
 * "오늘 … 푸시업 대신"(오늘만인데 루틴이 바뀐다), "플랭크 10초 더하기", "덤벨로우, 풀업 중 하나만 추가". 막을 말을 하나씩 적어서는 끝이 없다.
 * 코치에게도 이 꼴로 쓰라고 시킨다(functions/src/coach/prompt.ts). 꼴을 바꾸면 양쪽을 같이 — coachForms1228.test.ts 가 지킨다.
 */
const N = '\\d+(?:~\\d+)?'; // '8-12' 는 flat 이 붙임표를 빼 812 가 된다
const X = '[×x*✕]?';
interface Lang {
  /** 루틴을 말하는 앞말('다음 상체 날에') — ⟪⟫ 는 있어도 없어도 된다 */
  pre: string;
  /** 하는 중인 운동에서만 되는 앞말('지금 · 오늘은') */
  now: string;
  /** '오늘 상체 …' — 오늘 할 날의 이름을 댄 바꾸기. 운동 중이면 지금 운동, 아니면 그 날이다(오늘만 바꾸고 싶다는 말인지는 회원의 말로 가린다) */
  today: string;
  post?: string;
  /** [꼴, 차례] — ab: 앞이 뺄 종목 · 뒤가 넣을 종목 */
  swap: readonly (readonly [string, 'ab' | 'ba'])[];
  /** 넣을 종목은 늘 하나 — ⟦n⟧. ⟦a⟧ 는 "벤치프레스 뒤에" 처럼 자리를 알려 주는, 이미 있는 종목 */
  add: readonly string[];
  /** 오늘은 이 날 하기 */
  day: readonly string[];
}
const KO_KG = '(?:,?\\d+(?:\\.\\d+)?(?:kg|킬로|파운드|lbs?))?';
// 버티는 종목은 초로 적는다. 세트 없이 초만 있는 줄('플랭크 10초 추가')은 더 버티라는 말이라 읽지 않는다
const KO_SETS = `(?:,?${N}세트(?:씩)?(?:,?${X}${N}[회초](?:씩)?)?|,?${N}[회초](?:씩)?,?${X}${N}세트(?:씩)?)`;
const KO_SET = `${KO_KG}(?:${KO_SETS}|,?${N}회(?:씩)?)?`;
const KO_CHANGE = '(?:바꾸기|바꾸세요|바꿔요|바꿔보세요|바꿔보기|바꿉니다|교체|교체하기|교체하세요|대체|대체하기|대체하세요|변경|변경하기)';
const EN_SETS = `(?:,?(?:for|do)?${N}sets?(?:of|${X})?(?:${N}(?:to\\d+)?(?:reps?|seconds?|secs?)?)?|,?\\d+[×x*✕]${N}(?:reps?|seconds?|secs?)?)?`;
const JA_SETS = `(?:,?${N}セット(?:ずつ)?(?:,?${X}${N}[回秒])?|,?${N}[回秒],?${X}${N}セット)?`;
const ZH_SETS = `(?:,?(?:做)?${N}组(?:,?${X}(?:每组)?${N}[次下秒])?|,?${N}[次下秒],?${X}${N}组)?`;
const LANGS: readonly Lang[] = [
  {
    // '다음 주엔 …' 은 그 한 주만 하자는 말일 때가 많다 — '다음 주부터' 만 루틴이다(12/28 재검수)
    pre: '(?:(?:다음주부터(?:는)?|다음번?(?:에|엔|에는|부터|부터는)?(?:운동(?:에|엔|에는|부터|때)?)?),?)?(?:⟪⟫(?:날|데이|운동|루틴)?(?:에|의|에서|에는|엔|은|부터)?[,:]?)?',
    now: '(?:(?:오늘|지금|이번)(?:은|엔|에는)?(?:운동(?:에|에서|엔)?)?,?)',
    today: '오늘(?:은|의)?,?⟪⟫(?:날|데이|운동|루틴)?(?:에|의|에서|에는|엔|은)?[,:]?',
    swap: [
      [`⟦a⟧(?:을|를|은|는)?(?:대신(?:에|으로)?|자리에(?:는)?|말고|빼고),?⟦b⟧(?:을|를)?${KO_SET}(?:으로|로|을|를)?(?:하기|하세요|해요|합니다|해보세요|넣기|넣으세요|진행|진행하기|이어가기|${KO_CHANGE})?`, 'ab'],
      [`⟦a⟧(?:을|를|은|는|에서)?,?⟦b⟧${KO_SET}(?:으로|로)${KO_CHANGE}${KO_SET}`, 'ab'],
      [`⟦b⟧(?:으로|로)⟦a⟧(?:을|를)?${KO_CHANGE}${KO_SET}`, 'ba'],
      // 화살표만 있는 줄("벤치프레스 → 푸시업 3세트씩")은 둘 다 하라는 차례일 때가 많아 바꾸라는 말이 붙었을 때만
      [`⟦a⟧(?:→|⇒)⟦b⟧${KO_SET}(?:으로|로)${KO_CHANGE}`, 'ab'],
    ],
    // 무게만 적힌 줄("덤벨로우 2.5kg 추가")은 무게를 올리라는 말, '더 하기' 는 더 많이 하라는 말, '앞에 · 처음에' 는 넣을 수 없는 자리(늘 끝에 붙는다)
    add: [`(?:(?:맨)?(?:끝에|마지막에)|⟦a⟧(?:뒤에|다음에|끝나고),?)?⟦n⟧(?:을|를)?(?:${KO_KG}${KO_SETS})?(?:을|를|씩)?(?:추가|추가하기|추가하세요|추가해요|추가해보세요|추가합니다|넣기|넣으세요|넣어요|넣어보세요|넣습니다|붙이기)`,
      // 앞 종목과 세트를 다 적었으면 '추가' 가 없어도 넣으라는 말이다
      `⟦a⟧(?:뒤에|다음에|끝나고),?⟦n⟧(?:을|를)?${KO_KG}${KO_SETS}`],
    day: ['오늘탭(?:의|에서)?다른날하기(?:에서|로|를|을눌러|를눌러|눌러)?,?⟪⟫(?:날|데이|운동|루틴)?(?:을|를|으로|로)?(?:고르기|고르세요|선택|선택하기|선택하세요|하기|하세요)?',
      `오늘(?:은|엔)?,?⟪⟫(?:날|데이|운동|루틴)?(?:을|를|으로|로)?(?:,?\\d+종목)?(?:,?\\d+분)?(?:하기|하세요|해요|합니다|해보세요|고르기|고르세요|선택|선택하기|선택하세요|바꾸기|바꿔하기|바꾸세요|진행|진행하기)?`],
  },
  {
    pre: '(?:(?:on|for|in)?(?:your|the)?next(?:time|workout|session)?,?)?(?:(?:on|for|in)?(?:your|the)?⟪⟫(?:day|workout|session)?[,:]?)?',
    now: '(?:(?:right)?(?:now|today|tonight),?)',
    today: '(?:on|for|in)?todays?,?⟪⟫(?:day|workout|session)?[,:]?',
    // 'for the session' 은 이번만, 'for your back' 은 목적이다 — 운동은 '너의 · 다음' 이 붙었을 때만, 부위 이름은 아래 coachMove 가 한 번 더 본다
    post: `(?:,?(?:on|for|in|to)(?:(?:your|the)?(?:next)?⟪⟫(?:day|workout|session)?|(?:your(?:next)?|(?:the)?next)(?:workout|session))${EN_SETS})?`,
    swap: [
      [`(?:do|try|use|switchto|gofor|gowith)?(?:the)?⟦b⟧${EN_SETS},?(?:insteadof|inplaceof)(?:the|your)?⟦a⟧${EN_SETS}`, 'ba'],
      [`insteadof(?:the|your)?⟦a⟧,(?:do|try|use)?(?:the)?⟦b⟧${EN_SETS}`, 'ab'],
      [`(?:switch|change|move)from(?:the|your)?⟦a⟧to(?:the)?⟦b⟧${EN_SETS}`, 'ab'],
      [`(?:swap|replace|switch|change)(?:out)?(?:the|your)?⟦a⟧(?:for|with|to)(?:the|a)?⟦b⟧${EN_SETS}`, 'ab'],
    ],
    add: [`(?:finishwith|add|include)(?:${N}setsof)?(?:the|a)?⟦n⟧${EN_SETS}(?:after(?:the|your)?⟦a⟧|attheend)?`],
    day: [
      '(?:today|tonight),?(?:do|switchto|train|choose|pick)?(?:your|the)?⟪⟫(?:day|workout|session)?(?:instead)?',
      '(?:do|switchto|train|choose|pick)(?:your|the)?⟪⟫(?:day|workout|session)?(?:instead)?(?:today|tonight)(?:instead)?',
      '(?:(?:in|on|from)?(?:the)?todaytab,?)?(?:tap|choose|pick|use|open|hit)?pickanotherday,?(?:and|then|to)?(?:choose|pick|select|tap)?(?:the)?⟪⟫(?:day|workout|session)?',
    ],
  },
  {
    pre: '(?:次(?:回)?(?:の(?:トレーニング|ワークアウト|運動))?(?:には|の|は|に|で)?,?)?(?:⟪⟫(?:の日|日|デー)?(?:には|は|に|の|で)?[,:]?)?',
    now: '(?:(?:今日|今)(?:は|の)?,?)',
    today: '(?:今日|本日)(?:の|は)?,?⟪⟫(?:の日|日|デー)?(?:には|は|に|の|で)?[,:]?',
    swap: [
      [`⟦a⟧の?(?:代わり|かわり)に?,?⟦b⟧(?:を|で)?${JA_SETS}(?:を)?(?:する|行う|やる|入れる|しましょう)?`, 'ab'],
      [`⟦a⟧(?:を|から|は),?⟦b⟧${JA_SETS}に(?:(?:変更|交換)(?:する|して)?|(?:変え|替え|置き換え)(?:る|て)|(?:切り?替え|差し?替え|入れ?替え)(?:る|て)?)${JA_SETS}(?:を)?(?:する|行う|やる)?`, 'ab'],
    ],
    add: [`(?:(?:最後に|⟦a⟧の(?:後|あと)に),?)?⟦n⟧(?:を)?${JA_SETS}(?:を)?(?:追加|追加する|加える|入れる)`],
    day: ['(?:今日|本日)は?,?⟪⟫(?:の日|日|トレ|トレーニング|メニュー)?(?:を|に)?(?:する|やる|行う|選ぶ|変更|変更する|しましょう)?',
      '(?:今日タブ(?:の|で|から)?,?)?他の日のメニュー(?:から|で|に|を(?:押して|タップして|開いて))?,?⟪⟫(?:の日|日|トレ|トレーニング)?(?:を|に)?(?:選ぶ|選択|選択する|する|選んでください)?'],
  },
  {
    pre: '(?:下(?:次|一次|回|个)(?:训练|运动|锻炼)?(?:的|时|里)?,?)?(?:⟪⟫(?:训练日|训练|日|天)?(?:的|里|时)?[,:]?)?',
    now: '(?:(?:今天|现在)(?:的)?,?)',
    today: '今天(?:的)?,?⟪⟫(?:训练日|训练|日|天)?(?:的|里|时)?[,:]?',
    swap: [
      [`(?:把|将)?⟦a⟧(?:换成|改成|改为|替换成|替换为|换为|改做|改练|换)⟦b⟧${ZH_SETS}`, 'ab'],
      [`(?:用)?⟦b⟧(?:来)?(?:代替|替代|替换|取代|换掉)⟦a⟧${ZH_SETS}`, 'ba'],
    ],
    add: [`(?:(?:最后|末尾|⟦a⟧(?:之后|后面|后)),?)?再?(?:加|加上|加入|加做|添加|增加)(?:\\d+组)?⟦n⟧${ZH_SETS}`],
    day: ['(?:今天|今日)(?:就|先)?(?:做|练|改练|改做|换成|选|选择)?⟪⟫(?:训练日|训练|日|天)?',
      '(?:(?:在|到)?今天(?:页|页面|标签|标签页)?(?:里|中|上)?的?(?:选择|点击|点|选|用)?)?做其他训练日(?:里|中)?,?(?:换成|选择|选|改成|改练)?⟪⟫(?:训练日|训练|日|天)?'],
  },
];
/** 꼴 하나를 정규식으로 — ⟦a⟧ ⟦b⟧ ⟦n⟧ 자리에 온 종목 번호를 차례로 잡는다(slots 가 그 차례). 다른 묶음은 모두 (?: ) 로 쓴다 */
const line = (body: string): RegExp => new RegExp(`^${body.replace(/⟦[abn]⟧/g, '⟦(\\d)⟧')}$`);
const slots = (body: string): string[] => (body.match(/⟦[abn]⟧/g) ?? []).map((x) => x[1]);
interface Rule { kind: 'swap' | 'add' | 'day'; now: boolean; today?: boolean; re: RegExp; slots: string[] }
const RULES: readonly Rule[] = LANGS.flatMap((l) => {
  const rule = (kind: Rule['kind'], now: boolean, body: string): Rule => ({ kind, now, re: line(body), slots: slots(body) });
  return [
    ...l.swap.flatMap(([b]) => [rule('swap', false, l.pre + b + (l.post ?? '')), rule('swap', true, l.now + b), { ...rule('swap', false, l.today + b), today: true }]),
    ...l.add.flatMap((b) => [rule('add', false, l.pre + b + (l.post ?? '')), rule('add', true, l.now + b)]),
    ...l.day.map((b) => rule('day', false, b)),
  ];
});

/**
 * 날 이름 말고 부위로 부르는 말 — "다음 상체 날" 은 이름에 상체가 든 날들. [그런 날의 이름, 부르는 말들].
 * 루틴의 날 이름은 어느 언어에서든 한국어로 저장돼 있다. 하체 날과 레그데이는 같은 날이다(영어로는 둘 다 leg day).
 */
const PARTS: readonly (readonly [RegExp, readonly string[]])[] = [
  [/상체/, ['상체', 'upperbody', 'upper', '上半身', '上肢', '上身', '上体']], [/하체|레그|다리/, ['하체', '레그', '다리', 'lowerbody', 'lower', 'legs', 'leg', '下半身', '下肢', '下身', '下体', 'レッグ', '腿部', '腿', '脚']],
  [/전신|풀바디/, ['전신', '풀바디', 'fullbody', '全身']], [/가슴/, ['가슴', 'chest', '胸部', '胸']], [/등/, ['등', 'back', '背中', '背部', '背']],
  [/어깨/, ['어깨', 'shoulders', 'shoulder', '肩部', '肩']], [/팔/, ['팔', 'arms', 'arm', '手臂', '腕']], [/복근/, ['복근', 'abs', '腹筋', '腹肌']], [/코어/, ['코어', 'core', '体幹', '核心']],
  [/힙|둔근/, ['힙', 'glutes', 'glute', 'ヒップ', '臀部', '臀']], [/푸시/, ['푸시', 'push', 'プッシュ', '推']], [/풀(?!바디)/, ['풀', 'pull', 'プル', '拉']],
];
/** 다음 운동을 말한 줄 — 하는 중인 운동이 아니라 루틴이다 */
const NEXT = /^(?:다음|次|下(?!半身|肢|体))|next/;
/** 그날 운동 안의 자리를 말한 줄("마지막에 · 벤치프레스 끝나고") */
const SPOT = /끝에|마지막에|뒤에|⟧다음에|끝나고|finishwith|attheend|after|最後|最后|末尾|⟧(?:之后|后|の後に|のあとに)/;
/** 날 이름이어도 날로 읽지 않는 낱말("오늘" 이라는 날이 있는 루틴) */
const TALK = /^(?:오늘|지금|이번|다음|내일|운동|루틴|날|today|tonight|now|next|workout|session|routine|今日|本日|今|次|今天|现在|下次|运动|训练)$/;
/** 이름 뒤에 붙는 '날' — '푸시데이' 와 'push day' 를 부위 이름으로 줄여 본다 */
const DAY_TAIL = /(?:데이|날|day|の日|日|デー|训练日|训练|天)$/;

interface Line { s: string; days: number[] | null; exact: boolean }
/** 글에서 그 날 이름의 자리. '상체 2' 가 '상체 25분' 에, '3' 이 '30분' 에 걸리지 않게 숫자는 숫자 옆에서 읽지 않는다 */
function dayIn(s: string, n: string): number {
  for (let i = s.indexOf(n); i >= 0; i = s.indexOf(n, i + 1)) {
    if (!(/^\d/.test(n) && /\d/.test(s[i - 1] ?? '')) && !(/\d$/.test(n) && /\d/.test(s[i + n.length] ?? ''))) return i;
  }
  return -1;
}
/** 글에 적힌 날을 ⟪⟫ 로 바꾼 줄과 그 날들 — 이름이 똑같은 것(긴 이름부터) → 부위로 부른 것 → 날 말이 없는 줄 */
function withDay(s: string, plan: Plan, show: (ko: string) => string): Line[] {
  const nameOf = plan.days.map((d) => [...new Set([d.name, show(d.name)].map((n) => flat(n).s))].filter((n) => n && !TALK.test(n)));
  const inPart = (re: RegExp) => plan.days.flatMap((d, i) => (re.test(d.name) ? [i] : []));
  const cut = (n: string) => { const i = dayIn(s, n); return i < 0 ? null : `${s.slice(0, i)}⟪⟫${s.slice(i + n.length)}`; };
  const out: Line[] = [];
  for (const n of [...new Set(nameOf.flat())].sort((a, b) => b.length - a.length)) {
    const c = cut(n);
    if (!c) continue;
    const same = nameOf.flatMap((x, i) => (x.includes(n) ? [i] : []));
    // '다음 하체 날' — 하체 · 하체 B 가 있는 루틴에서 '하체' 는 이름이면서 부위다. 다음에 오는 하체 날을 말한다(12/28 검수)
    const part = NEXT.test(s) ? PARTS.find(([, say]) => say.includes(n.replace(DAY_TAIL, ''))) : undefined;
    out.push({ s: c, days: part ? [...new Set([...same, ...inPart(part[0])])] : same, exact: true });
  }
  for (const [re, say] of PARTS) {
    const all = inPart(re);
    const w = all.length ? say.find((x) => s.includes(x)) : undefined;
    if (!w) continue;
    // '脚B日 · 上半身B日' — 갈래 뒤의 글자는 이름에 그 글자가 든 날이다. 그런 날이 없으면 읽지 않는다
    const tag = /^[a-d](?=day|workout|session|[^a-z]|$)/.exec(s.slice(s.indexOf(w) + w.length))?.[0] ?? '';
    const has = (i: number, t: string) => new RegExp(`(?:^|[^a-z])${t}(?![a-z])`).test(flat(plan.days[i].name).s);
    let days = tag ? all.filter((i) => has(i, tag)) : all;
    // '하체 · 하체 B' 인 루틴의 하체를 AI 는 '하체 A' 라고 부른다 — 갈래 글자가 없는 날이 하나뿐일 때만
    if (tag === 'a' && !days.length) { const bare = all.filter((i) => !has(i, '[a-d]')); if (bare.length === 1) days = bare; }
    const c = days.length ? cut(w + tag) : null;
    if (c) out.push({ s: c, days, exact: false });
  }
  out.push({ s, days: null, exact: false });
  return out;
}

/** 끝에 붙인 '(한쪽씩)' — 하는 방법이라 무엇을 바꿀지는 그대로다 */
const EACH = /[(（]?\s*(?:한\s?(?:쪽|팔|손|다리)씩|(?:양쪽|좌우)\s?각각|(?:each|per) (?:side|arm|leg)|片[側手足]ずつ|左右(?:各|ずつ)|每[侧边]|单侧)\s*[)）]?\s*[.。]?\s*$/i;
/** "오늘은 A 대신 B" · "A 를 B 로 바꾸지 말고 그대로" · "기구가 차 있으면 A 대신 B" — 저장된 루틴을 바꾸라는 말이 아니다(빈칸을 없앤 글에서 본다) */
const ONLY_NOW = /^(?:오늘|지금|이번|today|tonight|now|今日|今|今天|现在)|그대로|바꾸지|필요없|아직|(?:있|없|차|붐비|바쁘)으?면|^if|don'?t|\byet\b|횟?회추가/i;
/** 코치의 '다음 행동' 한 줄에서 앱이 대신 해 줄 수 있는 일. 없으면 null */
export function coachMove(next: string | null | undefined, c: CoachMoveCtx): CoachMove | null {
  const { plan } = c;
  if (!next || next.length > 160 || !plan?.days.length || /[⟦⟧⟪⟫]/.test(next)) return null;
  if (c.want === 'body' || c.want === 'none') return null;
  // "스쿼트하면 눈앞이 노래져요" — 몸 이야기일 수 있다. AI 가 바꾸고 싶다는 말로 읽었어도 마찬가지다(12/28 재검수)
  if (c.topic?.odd) return null;
  const seen = read(next.replace(EACH, ''), c.show);
  if (seen.hits.length > 2) return null;
  const said = textMove(seen, c, plan);
  // 글이 바꾸기로 읽히지 않는데 오늘만 · 조건 · 그대로 두라는 말이면, 칸에 종목이 적혀 있어도 띄우지 않는다
  if (!said && ONLY_NOW.test(seen.s)) return null;
  return c.want === 'plan' && c.change ? changeMove(c.change, said, seen, c, plan) : said;
}

/**
 * 칸에 적힌 바꾸기. 날 이름이 틀렸어도(하체 B 의 종목인데 '하체') 뺄 종목이 있는 날은 루틴이 안다.
 * 글과 어긋나면 어느 쪽이 코치의 말인지 알 수 없으니 띄우지 않는다: 글에서 읽은 바꾸기와 종목 · 날이 다르거나, 글에 적힌 종목이 칸에 하나도 없을 때.
 */
function changeMove(ch: CoachChange, said: CoachMove | null, seen: { s: string; hits: string[][] }, c: CoachMoveCtx, plan: Plan): CoachMove | null {
  const hits = seen.hits.flat();
  // '딥스 (삼두)' 처럼 괄호까지 적힌 이름이 먼저다 — 괄호를 떼면 가슴 쪽 딥스와 섞인다
  const idsOf = (name: string) => [name, name.replace(/\s*[(（][^)）]*[)）]/g, '')].map((x) => names(c.show).find(([n]) => n === flat(x).s)?.[1]).find(Boolean);
  const to = idsOf(ch.in);
  const from = ch.out ? idsOf(ch.out) : undefined;
  if (!to || (ch.out && !from)) return said;
  const told = (ids: readonly string[]) => ids.some((id) => hits.includes(id));
  if (said) {
    if (said.kind !== (from ? 'swap' : 'add') || !told(to) || (from && !told(from)) || (said.kind === 'swap' && to.includes(said.out))) return null;
  } else if (hits.length && !told(to) && !(from && told(from))) return null;
  const named = ch.day ? withDay(flat(ch.day).s, plan, c.show).find((x) => x.days) : undefined;
  const sure = named?.days && (!from || named.days.some((d) => from.some((id) => plan.days[d].ids.includes(id)))) ? named.days : null;
  // 날이 글에만 있으면 글의 날을 쓴다. 운동 중에 받은, 날을 대지 않은 답은 지금 하는 운동 이야기일 수 있다 — 글이 말하는 대로 둔다
  const inText = said?.where === 'plan' ? said.day : undefined;
  if (!sure && inText === undefined && (c.now || c.during)) return said;
  const days = sure ?? (inText === undefined ? null : [inText]);
  // 날이 정해지지 않은 '다음 운동에 ○○ 추가' 는 바로 다음 운동 이야기고, 그 말도 없으면 같은 부위를 하는 가장 가까운 날이다
  const l: Line = { s: days || NEXT.test(seen.s) ? '다음⟪⟫' : '⟪⟫', days, exact: sure ? !!named?.exact : inText !== undefined };
  const m = from ? swapMove(from, to, false, l, c, plan) : addMove(to, undefined, false, l, c, plan);
  return m && inText !== undefined && m.kind !== 'day' && m.day !== inText ? null : m;
}

/** 글의 꼴에서 읽은 바꾸기 */
function textMove(seen: { s: string; hits: string[][] }, c: CoachMoveCtx, plan: Plan): CoachMove | null {
  const { hits } = seen;
  const s = seen.s.replace(/[∼〜～]/g, '~').replace(/[，、]/g, ',').replace(/：/g, ':').replace(/[()（）\[\]'"‘’“”「」『』]/g, '').replace(/[.!。！]+$/, '');
  for (const l of withDay(s, plan, c.show)) {
    for (const r of RULES) {
      const m = r.re.exec(l.s);
      if (!m) continue;
      // "Add Plank for your back" 의 back 은 등 하는 날이 아니라 등이다
      if (l.days && (l.exact ? /for(?:your|the)?⟪⟫(?!day|workout|session)/ : /(?:on|for|in|to)(?:your|the)?⟪⟫(?!day|workout|session)/).test(l.s)) return null;
      const at = (k: string): string[] | undefined => { const i = r.slots.indexOf(k); return i < 0 || m[i + 1] === undefined ? undefined : hits[+m[i + 1]]; };
      if (r.kind === 'day') return dayMove(l, c, plan);
      if (r.today) {
        if (!l.days?.includes(c.today) || (c.during && !c.now)) return null;
        return swapMove(at('a')!, at('b')!, !!c.now, { ...l, days: c.now ? null : [c.today] }, c, plan);
      }
      return r.kind === 'swap' ? swapMove(at('a')!, at('b')!, r.now, l, c, plan) : addMove(at('n')!, at('a'), r.now, l, c, plan);
    }
  }
  return null;
}

const partOf = (id: string) => exById(id)?.part;
/** 이름은 같은데 부위가 다른 종목들인가 — 다이아몬드 푸시업 · 딥스 · 파이크 푸시업 · 루마니안 데드리프트 · 페이스풀 */
const mixed = (ids: readonly string[]): boolean => new Set(ids.map(partOf)).size > 1;
/**
 * 그중 지금 장소 · 기구 · 몸으로 할 수 있는 하나. 부위가 갈리면 near(그날 종목, 바꾸기면 빼는 종목)와 같은 부위로 고르고,
 * 같은 부위가 없으면 고르지 않는다 — 하체 날에 등 쪽 루마니안 데드리프트가 들어가 세트가 등으로 세어졌다(12/28 재검수)
 */
function pick(ids: readonly string[], c: CoachMoveCtx, near: readonly string[]): string | null {
  const ok = ids.filter((id) => { const e = exById(id); return !!e && e.pl.includes(c.place) && (!c.shown || c.shown(id)) && (!c.kit || canDo(id, c.kit)) && !hurtsWhere(id, c.pain).length; });
  if (!mixed(ids)) return ok[0] ?? null;
  const n = (id: string) => near.filter((x) => partOf(x) === partOf(id)).length;
  const best = [...ok].sort((a, b) => n(b) - n(a))[0];
  return best && n(best) ? best : null;
}
/** 오늘부터 차례대로 본 날 번호 — 날을 말했으면 그 날들만. 운동 중이면 오늘 것은 맨 뒤다('다음 상체 날' 은 지금 하는 상체가 아니다) */
const order = (plan: Plan, c: CoachMoveCtx, l: Line): number[] =>
  plan.days.map((_, i) => (c.today + (c.now ? 1 : 0) + i) % plan.days.length).filter((i) => plan.days[i].ids.length > 0 && (!l.days || l.days.includes(i)));

/**
 * 이 줄은 무엇을 바꾸라는 말인가(12/28 검수: 운동 중에 "마지막에 푸시업 3세트 추가" 가 저장된 루틴을 바꿨다).
 *  · 운동 중에 받은 답은 지금 하는 운동 이야기다. '다음 상체 날' 처럼 루틴의 날을 콕 집었을 때만 루틴이다
 *  · 운동 중의 '다음' 은 다음 종목인지 다음 운동인지 알 수 없고, 그 운동이 끝난 뒤에는 바꿀 것이 없다 → 버튼 없음
 *  · 운동 중이 아닐 때 '오늘 · 지금' 은 오늘만 바꾸라는 말이다. 루틴을 바꾸지 않는다
 *  · 때가 질문에만 있기도 하다: 운동 중에 "풀업은 다음부터 뺄래요" 라고 물었으면 지금 운동을 바꾸지 않는다(12/28 재검수)
 */
function placeOf(l: Line, onlyNow: boolean, c: CoachMoveCtx): 'plan' | 'now' | null {
  const next = NEXT.test(l.s);
  if (!c.now && !c.during) return onlyNow ? null : 'plan';
  if (l.days && next) return 'plan';
  return c.now && !c.past && !l.days && !next && !c.topic?.later ? 'now' : null;
}
/**
 * 저장된 루틴을 바꿔도 되는 물음인가 — 회원이 그 종목 · 부위(asked)를 말했거나 루틴을 통째로 물었고, 하루 사정이 아닐 때(12/28 네 번째 검수).
 * 서버 코치는 언제나 '다음 ○○ 날' 로 답하니 답에 '다음' 이 있다고 봐주면 "오늘은 스쿼트 말고 다른 거 하고 싶어요" 가 루틴을 영구히 바꾼다(여섯 번째 검수).
 * '오늘' 은 오늘 운동을 끝낸 뒤("오늘 레그컬이 제일 별로였어요")에만 다음 이야기다.
 * 말뜻은 AI 가 읽어 준다(want). 앱이 아는 낱말만으로 가리면 코드를 안 본 사람이 쓴 부탁 60줄 중 6줄에만 버튼이 떴다.
 * 그래도 앱이 아는 하루 사정 · 그대로 두겠다는 말이 섞였으면 AI 가 뭐라고 했든 띄우지 않는다 — 둘 다 맞다고 할 때만이다.
 */
function mayPlan(l: Line, c: CoachMoveCtx, asked: (k: AskTopic) => boolean): boolean {
  const k = c.topic;
  if (c.want && c.want !== 'plan') return false;
  if (!k) return true;
  if (k.away || (k.someone && !c.want) || (k.once && !(c.done && NEXT.test(l.s)))) return false;
  return !!c.want || (!k.strange && (k.plan || asked(k)));
}

/** "벤치프레스 대신" 인데 그날 벤치프레스가 '스미스머신 벤치프레스' 하나뿐이면 그것을 말한다. 둘이거나, 넣을 종목이 그것이면 알 수 없다 */
function nick(from: readonly string[], to: readonly string[], ids: readonly string[]): string | undefined {
  const ends = from.map((id) => ` ${exById(id)?.n}`);
  const same = ids.filter((id) => !to.includes(id) && ends.some((n) => exById(id)?.n.endsWith(n)));
  return same.length === 1 ? same[0] : undefined;
}
function swapMove(from: readonly string[], to: readonly string[], onlyNow: boolean, l: Line, c: CoachMoveCtx, plan: Plan): CoachMove | null {
  const place = placeOf(l, onlyNow, c);
  if (place === 'now') {
    const out = from.find((id) => c.now!.includes(id)) ?? nick(from, to, c.now!);
    // "풀업은 제가 알아서 할게요. 호흡만 알려 주세요" — 그대로 하겠다는 말이다
    if (c.topic?.keep || (c.topic?.someone && !c.want)) return null;
    const into = out && (c.left ?? c.now!).includes(out) ? pick(to, c, [out]) : null;
    return into && !c.now!.includes(into) ? { kind: 'swap', where: 'now', day: c.today, out: out!, in: into } : null;
  }
  if (!place || !mayPlan(l, c, (k) => [...from, ...to].some(k.named) || from.some(k.bored) || to.some(k.wants))) return null;
  const days = order(plan, c, l);
  const exact = plan.days.some((d) => from.some((id) => d.ids.includes(id)));
  for (const day of days) {
    const out = from.find((id) => plan.days[day].ids.includes(id)) ?? (exact ? undefined : nick(from, to, plan.days[day].ids));
    if (!out) continue;
    const into = pick(to, c, [out]);
    // 빼는 종목과 같은 계열(랫풀다운 ↔ 와이드 랫풀다운)은 바꾸기라 괜찮고, 그날 남는 종목과 겹치면 넣지 않는다
    const rest = plan.days[day].ids.filter((id) => id !== out);
    return into && into !== out && !hasSimilar(rest, into) ? { kind: 'swap', where: 'plan', day, out, in: into } : null;
  }
  return null;
}

function addMove(all: readonly string[], anchor: readonly string[] | undefined, onlyNow: boolean, l: Line, c: CoachMoveCtx, plan: Plan): CoachMove | null {
  const place = placeOf(l, onlyNow, c);
  // "삼두가 약해요" 에 준 '딥스' 는 삼두 쪽 딥스다 — 이름이 같은 종목 가운데 회원이 말한 부위로 좁힌다
  const mine = c.topic && mixed(all) ? all.filter(c.topic.wants) : [];
  // "집에서 어깨는 뭐로 운동해요?" — 키우고 싶다는 말이 없어도 말한 부위 쪽이다. AI 가 바꾸고 싶다고 읽었을 때만
  const said = !mine.length && c.want === 'plan' && c.topic && mixed(all) ? all.filter(c.topic.part) : [];
  const ids = mine.length ? mine : said.length ? said : all;
  // 이미 하는 종목에 '2세트 추가' 는 세트를 늘리라는 말이다 — 루틴에 있거나, 오늘만 손으로 넣어 하는 중이거나
  if (!place || [...plan.days.map((d) => d.ids), c.now ?? []].some((x) => ids.some((id) => x.includes(id))) || /(?:^|\D)1(?:세트|sets?|セット|组)/.test(l.s)) return null;
  if (place === 'now') {
    const one = pick(ids, c, c.now!);
    const n = Number(/(\d+)(?:세트|sets?|セット|组)/.exec(l.s)?.[1] ?? 0);
    return one && !hasSimilar(c.now!, one) ? { kind: 'add', where: 'now', day: c.today, ins: [one], ...(n > 1 && n < 7 ? { sets: n } : {}) } : null;
  }
  if (!mayPlan(l, c, (k) => ids.some((id) => k.named(id) || k.wants(id)))) return null;
  // 날을 말하지 않은 '마지막에 · 벤치프레스 끝나고' 는 오늘 조금 더 하라는 말일 때가 많고, 부위가 갈리는 이름은 어느 쪽인지 알 수 없다
  const next = NEXT.test(l.s);
  if (!l.days && ((!next && SPOT.test(l.s)) || mixed(ids))) return null;
  const days = order(plan, c, l);
  const same = (d: number) => plan.days[d].ids.some((x) => ids.some((id) => partOf(id) === partOf(x)));
  // 날을 말하지 않았으면 — 자리를 알려 준 종목이 있는 날, 같은 부위를 하는 가장 가까운 날('다음 운동에' 면 바로 다음 운동이 그런 날일 때만).
  // 둘 다 없으면 어디에 넣을지 앱이 고르지 않는다
  const day = anchor ? days.find((d) => anchor.some((id) => plan.days[d].ids.includes(id)))
    : l.days ? (l.exact ? days[0] : days.find(same) ?? days[0])
      : (next ? days.slice(0, 1) : days).find(same);
  if (day === undefined) return null;
  const has = plan.days[day].ids;
  const one = pick(ids, c, has);
  return !one || hasSimilar(has, one) || has.length >= MAX_DAY_EX ? null : { kind: 'add', where: 'plan', day, ins: [one] };
}

/** 오늘은 다른 날 하기 — 하는 중인 운동이 있으면 바꾸지 않는다. 부위로 불렀으면 그런 날이 하나뿐일 때만 */
function dayMove(l: Line, c: CoachMoveCtx, plan: Plan): CoachMove | null {
  // "오늘 코어 10분 · 오늘 팔 1종목" 은 조금 더 하라는 말이지 그날 운동을 통째로 바꾸라는 말이 아니다.
  // "오늘 팔도 조금 하고 싶어요" 에 준 "오늘은 팔 운동 20분" 도 그렇다(12/28 재검수)
  const few = (re: RegExp, n: number) => { const m = re.exec(l.s); return !!m && Number(m[1]) < n; };
  if (c.now || c.during || c.topic?.also || !l.days || few(/(\d+)분/, 21) || few(/(\d+)종목/, 3)) return null;
  const days = order(plan, c, l);
  // 오늘이 '상체 B' 인데 "오늘 상체 5종목" 은 오늘 것을 말한다
  const mine = flat(plan.days[c.today]?.name ?? '').s;
  const said = days.map((d) => flat(plan.days[d].name).s);
  if (!days.length || days.includes(c.today) || said.some((n) => mine.includes(n)) || (!l.exact && days.length !== 1)) return null;
  return { kind: 'day', day: days[0] };
}
