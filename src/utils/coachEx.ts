/* i18n-skip-file */
/**
 * 코치의 '다음 행동' → 내 루틴(12/28 대표: "각 탭이 모두 유기적으로 연결 되어야하는데 그부분이 부족한듯").
 * "다음 상체 날 시티드 케이블로우 대신 덤벨로우 3세트" 라고 해 놓고 바꾸는 일은 회원이 운동 탭에서 직접 찾아 해야 했다.
 * 그 줄 바로 아래에 버튼을 띄워 누르면 바뀌게, 글에서 바꿀 종목 · 넣을 종목 · 오늘 할 날을 읽는다.
 *
 * AI 를 부르지 않고 기기 안에서만 본다. 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘다. 그래서
 *  · 앱에 있는 종목 이름이 그대로 적혀 있을 때만, 말의 틀(○○ 대신 △△ · △△ 추가)이 분명할 때만
 *  · 후보를 여럿 준 답("덤벨로우나 바벨로우")에는 뜨지 않는다. 무엇을 넣을지 앱이 고르지 않는다
 *  · 아픈 곳에 힘이 실리는 종목 · 이 장소와 내 기구로 못 하는 종목에는 뜨지 않는다
 * 순수 함수. Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { canDo } from '../data/equipment';
import { ALL_EX, exById, type Place } from '../data/exercises';
import { hurtsWhere, type Joint } from '../data/joints';
import { hasSimilar, MAX_DAY_EX } from './planAddons';
import type { Plan } from '../types';

export type CoachMove =
  /** where: 'now' = 하는 중인 운동에서, 'plan' = 루틴의 그 날에서 */
  | { kind: 'swap'; where: 'plan' | 'now'; day: number; out: string; in: string }
  | { kind: 'add'; where: 'plan' | 'now'; day: number; ins: string[] }
  /** 오늘은 이 날을 한다 — 루틴은 그대로 */
  | { kind: 'day'; day: number };

export interface CoachMoveCtx {
  plan: Plan | null;
  /** 오늘 할 날 */
  today: number;
  /** 하는 중인 운동의 종목(없으면 null) */
  now?: readonly string[] | null;
  /** 그중 남은 세트가 있는 종목 — 다 끝낸 종목은 바꿀 것이 없다. 안 주면 now 전부 */
  left?: readonly string[] | null;
  place: Place;
  /** 가진 기구(kitOf) — 안 주면 장소만 본다 */
  kit?: Set<string>;
  pain: readonly Joint[];
  /** 화면 언어의 종목 이름 */
  show: (ko: string) => string;
}

/** 버튼으로 반영한 것 — 코치 말풍선에 남긴다(기기에만). day 는 그 날 이름, was 는 날을 바꾸기 전에 할 날의 번호(되돌리기) */
export interface CoachMoved { kind: CoachMove['kind']; where: 'plan' | 'now'; day: string; ins: string[]; out?: string; was?: number }

/** 반영한 것이 아직 그대로인가 — 그 뒤 회원이 손으로 바꿨으면 '넣었어요'라고 하지 않는다. 루틴이면 그 날 번호, 아니면 0. 그대로가 아니면 −1 */
export function movedAt(m: CoachMoved, c: Pick<CoachMoveCtx, 'plan' | 'today' | 'now'>): number {
  const has = (ids: readonly string[] | null | undefined) => !!ids && m.ins.every((id) => ids.includes(id));
  if (m.kind === 'day') return c.plan?.days[c.today]?.name === m.day ? c.today : -1;
  if (m.where === 'now') return has(c.now) ? 0 : -1;
  return c.plan?.days.findIndex((d) => d.name === m.day && has(d.ids) && !(m.out && d.ids.includes(m.out))) ?? -1;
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
      // 영어는 낱말 한가운데서 끝나지 않는다('row' 가 'rowing' 에) — 여럿꼴 s 는 이름에 붙여 읽는다
      const tail = /[a-z]/.test(n[n.length - 1]) && end < s.length && /[a-z]/.test(s[end]) && !head[end];
      const plural = tail && s[end] === 's' && (end + 1 >= s.length || head[end + 1] || !/[a-z]/.test(s[end + 1]));
      if (tail && !plural) continue;
      used.push({ at: i, end: plural ? end + 1 : end, ids });
    }
  }
  used.sort((a, b) => a.at - b.at);
  let out = '';
  let from = 0;
  used.forEach((u, k) => { out += `${s.slice(from, u.at)}⟦${k}⟧`; from = u.end; });
  return { s: out + s.slice(from), hits: used.map((u) => u.ids) };
}

// ─── 말의 틀 ───────────────────────────────────────────────────────────────

/** 앞이 뺄 종목, 뒤가 넣을 종목 */
const SWAP: readonly [RegExp, 'ab' | 'ba'][] = [
  [/⟦(\d)⟧(?:을|를|은|는)?(?:대신(?:에|으로)?|말고|빼고)⟦(\d)⟧/, 'ab'],
  [/⟦(\d)⟧(?:을|를|은|는)?⟦(\d)⟧(?:으로|로)(?:바꾸|바꿔|바꿉|교체|대체|변경)/, 'ab'],
  [/⟦(\d)⟧(?:으로|로)⟦(\d)⟧(?:을|를)?(?:대신|대체|바꾸|바꿔|교체)/, 'ba'],
  [/⟦(\d)⟧(?:→|->|⇒)⟦(\d)⟧/, 'ab'],
  [/⟦(\d)⟧[^⟦.]{0,28}insteadof(?:the|your)?⟦(\d)⟧/, 'ba'],
  [/(?:swap|replace|switch|change|sub)(?:out)?(?:the|your)?⟦(\d)⟧(?:for|with|to|by)(?:the|a)?⟦(\d)⟧/, 'ab'],
  [/⟦(\d)⟧の?(?:代わり|かわり)に?⟦(\d)⟧/, 'ab'],
  [/⟦(\d)⟧を⟦(\d)⟧に(?:変|替|切り?替|差し?替|入れ?替)/, 'ab'],
  [/⟦(\d)⟧(?:来)?(?:代替|替代|替换|取代|换掉)⟦(\d)⟧/, 'ba'],
  [/⟦(\d)⟧(?:换成|改成|改为|替换成|替换为|换为|改做|改练)⟦(\d)⟧/, 'ab'],
];

/** 넣는 말 — 앞에 오는 언어(영 · 중)와 뒤에 오는 언어(한 · 일 · 중) */
const ADD_AFTER = /^[^⟦.。!?]{0,34}?(?:추가|넣기|넣으|넣어|넣고|더하기|더하세|더해|붙이기|붙여|追加|加え|入れ|加进|加入|加到)/;
const ADD_BEFORE = /(?:^|[^a-z])(?:add|include)[^⟦.]{0,24}$|(?:加上|加入|添加|增加|加)[^⟦。]{0,12}$/;
/** 넣지 말라는 말 · 무게나 세트를 더하라는 말 */
const NOT_ADD = /지(?:말|않|마)|추가없|빼(?:기|세|고|는)|제외|그만|무게|중량|kg|킬로|without|don'?t|donot|avoid|weight|重量|重さ|ない|なし|不要|不加|别|去掉|取消/;
/** 후보를 여럿 준 말 */
const CHOICE = /⟦\d⟧(?:이나|나|또는|혹은|아니면|or|か|または|或者?|\/)⟦\d⟧/;

/** 요일 이름 뒤에 와야 '그 날을 한다'로 읽는다 — '가슴 통증' · '하체가 뻐근' 이 날로 읽히지 않게 */
const DAY_TAIL = /^(?:을|를|으로|로)?(?:날|데이|운동|루틴|하기|하세|하고|고르|고른|선택|\d+종목|[,，]|$|day|workout|の日|日|トレ|メニュー|训练)/;
const TODAY = /오늘|지금|today|tonight|now|今日|今天|现在/;
const LATER = /내일|모레|다음|이번주|주말|tomorrow|next|week|明日|次|来週|明天|下次|下周/;

/** 오늘부터 차례대로 본 날 번호 */
const order = (plan: Plan, today: number): number[] =>
  plan.days.map((_, i) => (today + i) % plan.days.length).filter((i) => plan.days[i].ids.length > 0);

/** 글에 이름이 적힌 날 — 긴 이름부터('상체 A' 를 '상체' 로 읽지 않게) */
function namedDays(s: string, plan: Plan, show: (ko: string) => string): { day: number; end: number }[] {
  const all = plan.days.flatMap((d, day) => [...new Set([d.name, show(d.name)])].map((n) => ({ day, n: flat(n).s })))
    .filter((x) => x.n.length >= 1).sort((a, b) => b.n.length - a.n.length);
  const out: { day: number; at: number; end: number }[] = [];
  for (const { day, n } of all) {
    const at = s.indexOf(n);
    if (at < 0 || out.some((o) => at < o.end && at + n.length > o.at)) continue;
    out.push({ day, at, end: at + n.length });
  }
  return out;
}

/** 코치의 '다음 행동' 한 줄에서 앱이 대신 해 줄 수 있는 일. 없으면 null */
export function coachMove(next: string | null | undefined, c: CoachMoveCtx): CoachMove | null {
  const { plan } = c;
  if (!next || next.length > 160 || !plan?.days.length) return null;
  const { s, hits } = read(next, c.show);
  const fits = (id: string): boolean => {
    const e = exById(id);
    return !!e && e.pl.includes(c.place) && (!c.kit || canDo(id, c.kit)) && !hurtsWhere(id, c.pain).length;
  };
  /** 같은 이름의 종목이 둘이면(어깨 · 등의 페이스풀) 할 수 있는 것, 그중 부위가 맞는 것 */
  const pick = (ids: string[], part?: string): string | null => {
    const ok = ids.filter(fits);
    return ok.find((id) => exById(id)?.part === part) ?? ok[0] ?? null;
  };
  const days = order(plan, c.today);
  if (hits.length && hits.length <= 5) {
    if (CHOICE.test(s)) return null;
    // ── 바꾸기 — 이름이 딱 둘일 때만
    if (hits.length === 2) {
      for (const [re, dir] of SWAP) {
        const m = re.exec(s);
        if (!m) continue;
        const [from, to] = dir === 'ab' ? [hits[+m[1]], hits[+m[2]]] : [hits[+m[2]], hits[+m[1]]];
        const nowOut = c.now ? from.find((id) => c.now!.includes(id)) : undefined;
        if (nowOut) {
          const into = pick(to, exById(nowOut)?.part);
          return into && !c.now!.includes(into) && (c.left ?? c.now!).includes(nowOut) ? { kind: 'swap', where: 'now', day: c.today, out: nowOut, in: into } : null;
        }
        for (const day of days) {
          const out = from.find((id) => plan.days[day].ids.includes(id));
          if (!out) continue;
          const into = pick(to, exById(out)?.part);
          // 빼는 종목과 같은 계열(랫풀다운 ↔ 와이드 랫풀다운)은 바꾸기라 괜찮고, 그날 남는 종목과 겹치면 넣지 않는다
          const rest = plan.days[day].ids.filter((id) => id !== out);
          return into && !hasSimilar(rest, into) ? { kind: 'swap', where: 'plan', day, out, in: into } : null;
        }
        return null;
      }
    }
    // ── 넣기 — 루틴에 없는 이름이 넣을 종목, 이미 있는 이름("벤치프레스 뒤에")은 어느 날인지 알려 주는 말
    const inPlan = (ids: string[]) => plan.days.some((d) => ids.some((id) => d.ids.includes(id)));
    const fresh = hits.map((ids, k) => ({ ids, k })).filter(({ ids }) => !inPlan(ids));
    if (fresh.length && fresh.length <= 3 && !NOT_ADD.test(s)) {
      const last = `⟦${fresh[fresh.length - 1].k}⟧`;
      const first = `⟦${fresh[0].k}⟧`;
      const after = s.slice(s.indexOf(last) + last.length);
      const before = s.slice(0, s.indexOf(first));
      if (ADD_AFTER.test(after) || ADD_BEFORE.test(before)) {
        const ins = fresh.map(({ ids }) => pick(ids));
        if (ins.some((x) => !x)) return null;
        const list = ins as string[];
        const parts = new Set(list.map((id) => exById(id)!.part));
        if (c.now?.length && TODAY.test(s) && !LATER.test(s)) {
          return list.some((id) => hasSimilar(c.now!, id)) ? null : { kind: 'add', where: 'now', day: c.today, ins: list };
        }
        const said = namedDays(s, plan, c.show)[0]?.day;
        const anchor = days.find((d) => hits.some((ids) => ids.some((id) => plan.days[d].ids.includes(id))));
        // 어느 날인지 말하지 않았으면 '오늘'이라고 했으면 오늘, 아니면 같은 부위를 하는 가장 가까운 날, 그것도 없으면 다음 운동
        const onToday = TODAY.test(s) && !LATER.test(s) && days.includes(c.today) ? c.today : undefined;
        const day = said ?? anchor ?? onToday ?? days.find((d) => plan.days[d].ids.some((id) => parts.has(exById(id)?.part as never))) ?? days[0];
        if (day === undefined) return null;
        const has = plan.days[day].ids;
        if (list.some((id) => hasSimilar(has, id)) || has.length + list.length > MAX_DAY_EX) return null;
        return { kind: 'add', where: 'plan', day, ins: list };
      }
    }
    return null;
  }
  // ── 오늘은 다른 날 하기 — 하는 중인 운동이 있으면 바꾸지 않는다
  if (c.now || hits.length || !TODAY.test(s) || LATER.test(s)) return null;
  const other = namedDays(s, plan, c.show).filter((x) => x.day !== c.today);
  if (other.length !== 1 || !plan.days[other[0].day].ids.length || !DAY_TAIL.test(s.slice(other[0].end))) return null;
  return { kind: 'day', day: other[0].day };
}
