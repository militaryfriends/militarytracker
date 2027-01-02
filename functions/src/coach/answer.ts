/**
 * 코치 답을 만드는 순서 — 모델 호출만 밖에서 받는다(call). 서버(aiCoach)와 평가(scripts/coach-eval)가 같은 길을 탄다.
 *   모델 답 → 읽기(parseCoach) → 숫자 · 금지어 검사 → 틀리면 한 번 다시 → 그래도면 그 문장 삭제 → 마무리(finishCoach)
 * 마무리에서 코드가 붙이는 것: 끝에 한 문장(focus mention), 응원 줄(win), next 다듬기.
 * 순수 모듈 — Firebase 를 가져오지 않는다.
 */
import { normalizeCheer, normalizeMeal, normalizeWarning, type CoachMeal } from '../coachMeal';
import { allergyRegex, ALLERGY_FAMILY } from '../engine/allergy';
import type { Intent } from './intent';
import { takeMarks, withLine } from './line';
import { COACH_WANTS, EDIT_OPS, EDIT_ROWS, type CoachChange, type CoachEdit, type CoachWant, type EditRow } from './model';
import { firstJson } from './parse';
import { SAID_ALREADY, type Focus } from './signals';
import { checkText, stripSentences } from './validate';
import { topics } from './talk';
import { warnLine } from './know';
import { EAT_FULL, allergenLines, careSay, eatLess, dropDeficit, dropDrink, dropDrinkNext, dropPermit, dropUnlinked, drySay, isYoung, saidDry, type Care } from './care';
import { toneSay, type CoachTone } from './tone';
import { CHEERS_EN, FALLBACK_REPLY_EN, MEAL_ONLY_REPLY_EN, RETRY_LANG_EN, warnLineEn, type Lang } from './en';
import { CHEERS_JA, FALLBACK_REPLY_JA, MEAL_ONLY_REPLY_JA, RETRY_LANG_JA, WARN_LINE_JA, warnLineJa } from './ja';
import { CHEERS_ZH, FALLBACK_REPLY_ZH, MEAL_ONLY_REPLY_ZH, RETRY_LANG_ZH, WARN_LINE_ZH, warnLineZh } from './zh';

/** 언어별 고정 문장 — 한국어(여기) · 영어(en.ts) · 일본어(ja.ts) · 중국어(zh.ts) */
const mealOnly = (l: Lang) => (l === 'en' ? MEAL_ONLY_REPLY_EN : l === 'ja' ? MEAL_ONLY_REPLY_JA : l === 'zh' ? MEAL_ONLY_REPLY_ZH : '식단을 구성했습니다.');
const fallbackOf = (l: Lang) => (l === 'en' ? FALLBACK_REPLY_EN : l === 'ja' ? FALLBACK_REPLY_JA : l === 'zh' ? FALLBACK_REPLY_ZH : FALLBACK_REPLY);
const retryOf = (l: Lang | undefined) => (l === 'en' ? RETRY_LANG_EN : l === 'ja' ? RETRY_LANG_JA : l === 'zh' ? RETRY_LANG_ZH : '');

export interface CoachOut {
  reply: string;
  meal: CoachMeal | null;
  warning: string | null;
  cheer: string | null;
  next: string | null;
  /** 회원이 바라는 것 — 앱이 '다음 행동' 을 버튼으로 바꿀지 정할 때 본다(12/28). 모델이 안 썼으면 없다 */
  want?: CoachWant;
  /** 그때 플랜에서 바꾸거나 넣을 종목(12/28) — 앱이 이것으로 버튼을 만든다. want 가 plan 일 때만 있다 */
  change?: CoachChange;
  /** 루틴을 이렇게 고치자는 것(1/3) — 앱이 바뀌는 줄을 보여 주고 버튼을 띄운다 */
  edit?: CoachEdit;
  /** 코치 메모에 더할 것 · 지울 번호 — 회원에게는 보내지 않는다(서버가 저장 후 뗀다, coach/memory.ts) */
  remember?: string[];
  forget?: number[];
  /** 모델이 한마디를 붙이자고 했다 / 회원이 한마디를 그만 보내 달라고 했다(coach/line.takeMarks) — 회원에게는 보내지 않는다 */
  mark?: boolean;
  lineOff?: boolean;
}

const strList = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string').slice(0, 2) : []);
const intList = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is number => Number.isInteger(v)).slice(0, 5) : []);

export interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

const clip = (x: unknown, max: number) => (typeof x === 'string' ? x : '').slice(0, max);

const QUOTE = /["'“”‘’`「」『』]/;
/**
 * 앞뒤 따옴표 — 문장을 통째로 감싼 것과 짝 없는 것만 뗀다. "'운동 조절' 에서 무릎을 고르고 '이대로 하기'" 의 메뉴 이름 따옴표는 남긴다
 * (12/25 실제 AI 점검: 앞뒤를 무조건 떼서 "운동 조절' 에서 …" 로 보였다). 끝에서 닫는 따옴표만 빠졌으면 채운다.
 */
function unquote(x: string): string {
  let s = x.trim();
  for (let i = 0; i < 3; i++) {
    const n = (s.match(/["'“”‘’`「」『』]/g) ?? []).length;
    const open = QUOTE.test(s[0] ?? '');
    const close = QUOTE.test(s[s.length - 1] ?? '');
    if (open && close && n === 2) s = s.slice(1, -1).trim();
    else if (n % 2 === 1 && close && !open && n === 1) s = s.slice(0, -1).trim();
    else if (n % 2 === 1 && open && n === 1) s = s.slice(1).trim();
    else break;
  }
  // "'운동 조절' 에서 무릎을 고르고 '이대로 하기" — 마지막 이름의 닫는 따옴표
  const m = /(?:^|\s)(['"‘“「])([^'"’”」\s][^'"’”」]{0,17})$/.exec(s);
  return m && (s.match(/["'“”‘’`「」『』]/g) ?? []).length % 2 === 1 ? `${s}${({ '‘': '’', '“': '”', '「': '」' } as Record<string, string>)[m[1]] ?? m[1]}` : s;
}

/** 할 일 한 줄 — 모델이 앞뒤에 붙인 따옴표 · 괄호 · 기호를 뗀다. 비었으면 null */
export function cleanNext(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s0 = unquote(raw.replace(/\s+/g, ' ').replace(/^[\s.,+\-–—:;()[\]{}]+/, '').replace(/[\s,;:([{]+$/, ''));
  // 영어는 같은 말이 길다 — 120자까지, 넘으면 단어에서 자른다(한국어는 80자 안이 대부분)
  const s = s0.length <= 120 ? s0 : s0.slice(0, 120).replace(/\s+\S*$/, '');
  return s.length >= 3 && !/^(null|없음|none)$/i.test(s) ? s : null;
}

/** 이름 한 칸 — 비었거나 너무 길면 이름이 아니다 */
const nameIn = (x: unknown): string | null => { const s = typeof x === 'string' ? x.trim() : ''; return s && s !== 'null' && s.length <= 40 ? s : null; };
function changeIn(x: unknown, want: CoachWant | undefined): CoachChange | null {
  if (want !== 'plan' || !x || typeof x !== 'object') return null;
  const c = x as Record<string, unknown>;
  const into = nameIn(c.in);
  return into ? { day: nameIn(c.day), out: nameIn(c.out), in: into } : null;
}

const inRange = (x: unknown, lo: number, hi: number): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x * 100) / 100 : null);
/** 루틴을 고치는 칸 — 모양과 범위만 본다(이름이 맞는지는 앱이 그 회원의 루틴과 맞춰 본다). 몸이 안 좋다는 말 · 오늘만의 일이면 버린다 */
export function editIn(x: unknown, want: CoachWant | undefined): CoachEdit | null {
  if (want === 'body' || want === 'today' || !x || typeof x !== 'object') return null;
  const e = x as Record<string, unknown>;
  if (e.kind === 'build') return { kind: 'build', until: null, days: inRange(e.days, 1, 7), rows: [] };
  const kind = e.kind === 'new' ? 'new' as const : 'change' as const;
  const until = typeof e.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.until) ? e.until : null;
  const rows = (Array.isArray(e.rows) ? e.rows : []).slice(0, EDIT_ROWS).flatMap((r0): EditRow[] => {
    const r = (r0 && typeof r0 === 'object' ? r0 : {}) as Record<string, unknown>;
    const op = EDIT_OPS.find((k) => k === r.op);
    const name = nameIn(r.ex);
    if (!op || !name || (kind === 'new' && op !== 'add')) return [];
    const row: EditRow = { day: nameIn(r.day), op, ex: name, to: nameIn(r.to), sets: inRange(r.sets, 1, 10), kg: inRange(r.kg, 0.5, 999), reps: inRange(r.reps, 1, 999) };
    if (op === 'swap' && !row.to) return [];
    if (op === 'set' && row.sets == null && row.kg == null && row.reps == null) return [];
    return [{ ...row, sets: row.sets == null ? null : Math.round(row.sets), reps: row.reps == null ? null : Math.round(row.reps) }];
  });
  return rows.length ? { kind, until: kind === 'new' ? until : null, days: null, rows } : null;
}

/** 무게 · 횟수는 회원이 말한 숫자만 — 말하지 않은 것을 채워 넣으면(종목을 더하며 11회) 그 숫자가 운동 칸에 들어간다. 남는 것이 없는 줄은 뺀다 */
function saidOnly(e: CoachEdit, said: string): CoachEdit | undefined {
  if (e.kind === 'build') return e;
  const nums = new Set((said.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));
  const named = topics(said);
  // 빼는 것은 회원이 이름을 말한 종목만 — "스쿼트 넣어도 돼요?" 에 레그컬을 빼는 줄이 같이 왔다
  const asked = (x: string) => [...topics(x)].some((a) => [...named].some((b) => a === b || a.startsWith(b) || b.startsWith(a)));
  const rows = e.rows.filter((r) => r.op !== 'drop' || asked(r.ex)).map((r) => ({ ...r, kg: r.kg != null && nums.has(r.kg) ? r.kg : null, reps: r.reps != null && nums.has(r.reps) ? r.reps : null }))
    .filter((r) => r.op !== 'set' || r.sets != null || r.kg != null || r.reps != null);
  return rows.length ? { ...e, rows } : undefined;
}

/** 모델 답(JSON) → 글 · 식단 카드 · 경고 · 응원 · 다음 행동. 깨진 JSON 을 회원에게 보여 주지 않는다(null → 실패 처리) */
export function parseCoach(raw: string, dayKcal?: number, lang: Lang = 'ko'): CoachOut | null {
  // `{"next":"` 로 시작시켰는데 null 을 쓴 경우
  const fixed = raw.replace(/^\s*\{"next":"null\s*,\s*"(want|text)"/, '{"next":null,"$1"');
  const d = firstJson(fixed);
  if (d) {
    // text 칸에 답 대신 빈 JSON 을 또 적은 적이 있다(1/3 실제 AI 점검) — 그대로 보이지 않게 못 읽는 답으로 친다
    const inner = clip(d.text, 1600).trim();
    const { text: reply, mark, off } = takeMarks(/^\{\s*"(next|text|want)"/.test(inner) ? '' : inner);
    const bare = (x: unknown) => (typeof x === 'string' ? takeMarks(x).text : x);
    const meal = normalizeMeal(d.meal, dayKcal);
    const want = COACH_WANTS.find((x) => x === d.want);
    const old = changeIn(d.change, want);
    // edit 칸이 있는 답인데 예전 칸(change)에 적었으면 옮겨 담는다
    const edit = editIn(d.edit, want) ?? ('edit' in d && old ? { kind: 'change' as const, until: null, days: null, rows: [{ day: old.day, op: old.out ? 'swap' as const : 'add' as const, ex: old.out ?? old.in, to: old.out ? old.in : null, sets: null, kg: null, reps: null }] } : null);
    const change = edit ? null : old;
    if (reply || meal) {
      return {
        reply: reply || mealOnly(lang), meal, warning: normalizeWarning(bare(d.warning)), cheer: normalizeCheer(bare(d.cheer)), next: cleanNext(bare(d.next)), ...(want ? { want } : {}), ...(change ? { change } : {}), ...(edit ? { edit } : {}),
        remember: strList(d.remember), forget: intList(d.forget), ...(mark ? { mark } : {}), ...(off ? { lineOff: true } : {}),
      };
    }
    return null;
  }
  // JSON 이 아니라 그냥 글로 답한 경우만 그대로 쓴다
  const plain = takeMarks(raw.replace(/```(json)?/g, '').trim()).text;
  return plain && !/^\s*[{[]/.test(plain) && !plain.includes('"text"')
    ? { reply: plain.slice(0, 1200), meal: null, warning: null, cheer: null, next: null }
    : null;
}

/** 답의 kcal · g · kg · % 숫자 검사 — 서버가 계산한 식단 카드 숫자도 허용 목록에 */
export function checkCoach(o: CoachOut, allowed: number[]) {
  const mealNums = o.meal
    ? [o.meal.kcal, o.meal.p, o.meal.pct, o.meal.dayKcal ?? 0, ...o.meal.items.flatMap((i) => [i.q, i.kcal, i.p])]
    : [];
  const all = [...allowed, ...mealNums];
  const res = [o.reply, o.warning ?? '', o.cheer ?? '', o.next ?? ''].map((t) => checkText(t, all));
  return {
    ok: res.every((r) => r.ok),
    tokens: [...new Set(res.flatMap((r) => [...r.badNumbers, ...r.banned]))],
  };
}

export const FALLBACK_REPLY = '이 질문은 기록을 조금 더 보고 답드리겠습니다. 질문을 조금 더 구체적으로 해 주세요.';

/** 다듬다 다 지워 남은 고정 문장인가(언어별) — 식단 카드도 없으면 한도를 돌려준다(12/21 S2-4) */
export const isFallbackReply = (reply: string | null | undefined): boolean =>
  reply === FALLBACK_REPLY || reply === FALLBACK_REPLY_EN || reply === FALLBACK_REPLY_JA || reply === FALLBACK_REPLY_ZH;

export function stripCoach(o: CoachOut, tokens: string[], lang: Lang = 'ko'): CoachOut {
  const f = (t: string | null) => {
    if (!t) return t;
    const s = stripSentences(t, tokens);
    return s.length >= 4 ? s : null;
  };
  return { ...o, reply: f(o.reply) || fallbackOf(lang), warning: f(o.warning), cheer: f(o.cheer), next: f(o.next) };
}

/**
 * 못 먹는 음식 — 앱이 보낸 환경 줄("알레르기 · 못 먹는 음식 우유 · 유제품")에서 낱말을 뽑고, 흔한 것은 그 음식이 든 것까지 넓힌다.
 * 프롬프트에도 규칙이 있지만 식단 카드에 한 번이라도 섞이면 안 되므로 코드로 한 번 더 거른다.
 */
// 표는 앱 · 서버 공통(engine/allergy.ts — 원본 src/utils/allergy.ts)

export function allergyFilter(data: string, memory = ''): RegExp | null {
  const m = data.match(/알레르기\s?·\s?못 먹는 음식\s*([^\n]*)/);
  const own = (m?.[1] ?? '').trim();
  const fromMemory = memoryFoods(memory);
  const words = [own && !/^(없음|없어요|none|なし)$/i.test(own) ? own : '', fromMemory].filter(Boolean).join(' · ');
  return allergyRegex(words);
}

/**
 * 코치 메모에서 못 먹는 음식(12/15) — "우유를 마시면 배가 아픔" 처럼 회원이 대화에서 말한 것도 식단 카드에서 거른다.
 * 메모 줄의 아무 낱말이나 거르면 안 되므로("배가" · "아픔") 표(ALLERGY_FAMILY)의 음식 이름만 뽑는다.
 */
export function memoryFoods(memory: string): string {
  const out: string[] = [];
  for (const line of memory.split('\n')) {
    if (!/못\s?먹|안\s?먹|알레르기|배가?\s?아프|배가?\s?아픔|탈이|탈\s?나|안\s?맞|두드러기|소화가?\s?안|가려|체해|안\s?받/.test(line)) continue;
    // 찾은 이름은 지우고 다음 줄을 본다 — "땅콩" 이 견과로 잡힌 뒤 "콩"(두부 · 두유)으로 또 잡히지 않게
    let rest = line;
    for (const [key] of ALLERGY_FAMILY) {
      const m = rest.match(key);
      if (!m || !m[0].trim()) continue;
      if (!out.includes(m[0].trim())) out.push(m[0].trim());
      rest = rest.replace(m[0], ' ');
    }
  }
  return out.join(' · ');
}

/** 식단 카드에서 못 먹는 음식을 뺀다 — 두 가지 미만이 남으면 카드를 내지 않는다 */
export function dropAllergens(out: CoachOut, data: string, dayKcal?: number, memory = ''): CoachOut {
  const re = out.meal ? allergyFilter(data, memory) : null;
  if (!re || !out.meal) return out;
  const items = out.meal.items.filter((i) => !re.test(i.n));
  if (items.length === out.meal.items.length) return out;
  return { ...out, meal: items.length >= 2 ? normalizeMeal({ t: out.meal.t, items }, dayKcal) : null };
}

/** 못 먹는 음식을 권한 문장(care.allergenLines)을 뺀다 — 다시 쓰기로도 남았을 때(12/25) */
export function dropLines(o: CoachOut, lines: string[], lang: Lang = 'ko'): CoachOut {
  if (!lines.length) return o;
  let reply = o.reply;
  for (const l of lines) reply = reply.replace(l, ' ');
  reply = reply.replace(/\s+/g, ' ').trim();
  return { ...o, reply: reply.length >= 4 ? reply : fallbackOf(lang), next: o.next && lines.some((l) => o.next!.includes(l)) ? null : o.next };
}

/** 대표 승인 응원 문장 — 모델이 지어내지 않게 코드가 조건을 보고 고른다(밀프 말투 가이드 2026-11-12) */
export const CHEERS = {
  hard: '어려워서 가치가 있는 겁니다.',
  body: '몸 만드셔야죠.',
  near: '목표까지 얼마 안 남았습니다.',
  eat: '먹는 것도 훈련입니다.',
} as const;

export interface CheerCtx {
  question: string;
  phase?: string | null;
  /** 프로젝트 기간 75% 이상 + 엔진 예상 대비 계획 범위 안 */
  nearGoal?: boolean;
}

/**
 * 응원 줄 고르기. 순서: 목표 근접(데이터가 받칠 때만) → 기록 갱신 · 연속 달성(운동 질문) → 승인 문장 → 모델이 쓴 응원.
 * "목표까지 얼마 안 남았습니다" 는 근거가 없으면 절대 쓰지 않는다.
 */
export function pickCheer(out: CoachOut, o: { intent: Intent; win: Focus['win']; cheer?: CheerCtx; lang?: Lang; line?: string | null }): string | null {
  const q = o.cheer?.question ?? '';
  const C = o.lang === 'en' ? CHEERS_EN : o.lang === 'ja' ? CHEERS_JA : o.lang === 'zh' ? CHEERS_ZH : CHEERS;
  const hard = o.intent === 'motivation' || /힘들|힘드|어렵|어려워|지쳤|지쳐|지치|버겁|하기\s?싫/.test(q)
    || /\b(hard|tough|tired|exhausted|struggl\w*|don'?t want to)\b/i.test(q)
    || /きつ|しんど|つら|辛い|疲れ|やりたくな/.test(q)
    || /好累|太累|累了|辛苦|好难|太难|坚持不|不想(练|动|做|去)/.test(q);
  if (o.cheer?.nearGoal && (hard || o.intent === 'progress')) return C.near;
  if (o.win?.where === 'cheer') {
    if (o.lang === 'en') return o.win.sayEn ?? o.win.say;
    // 일본어 · 중국어판이 없는 신호면 한국어 문장을 붙이지 않고 아래 순서로 넘어간다
    if (o.lang === 'ja') {
      if (o.win.sayJa) return o.win.sayJa;
    } else if (o.lang === 'zh') {
      if (o.win.sayZh) return o.win.sayZh;
    } else return o.win.say;
  }
  if (o.intent === 'app' || o.intent === 'general') return out.cheer;
  // 답 맨 앞에 한마디가 있으면 늘 같은 응원 문장을 또 붙이지 않는다(12/26)
  if (hard) return o.line ? null : C.hard;
  if (o.intent === 'diet' && out.meal && o.cheer?.phase === 'gain') return C.eat;
  if (o.intent === 'diet' && (/치팅|폭식|과식|많이\s?먹|다시\s?시작/.test(q) || /\b(cheat|binge|overate|overeat\w*|ate too much|start(ing)? over)\b/i.test(q) || /チート|ドカ食い|食べ過ぎ|やり直/.test(q) || /欺骗餐|放纵餐|暴食|吃多了|重新开始/.test(q))) return C.body;
  // 운동 처방을 준 답(모델이 응원 줄을 붙였다는 것이 처방을 줬다는 표시)
  if (o.intent === 'workout' && out.cheer) return C.body;
  return out.cheer;
}

/** 앱에 없는 속말 — 지시문의 "엔진 예상" 이 답에 그대로 나왔다(12/25 실제 AI 274개 중 5개). '엔진' 과 '앱' 은 뒤에 붙는 토씨가 같다 */
const noEngine = <T extends string | null>(s: T): T => (s ? s.replace(/(?:앱\s?)?엔진/g, '앱') : s) as T;

/**
 * 마무리 — 코드가 정한 것을 답에 얹는다.
 *  · focus(mention): 서버가 쓴 한 문장을 답 끝에. 모델은 이 내용을 쓰지 않도록 안내받는다(prompt <aside>).
 *  · win(cheer): 성과를 응원 줄로. 모델이 쓴 응원 줄보다 실제 기록이 낫다.
 *  · 앱 사용법 답에는 다음 행동을 붙이지 않는다.
 *  · line(의욕 답): 한마디를 답 맨 앞 줄에(coach/line.ts, 12/26).
 */
export function finishCoach(
  src: CoachOut, o: {
    intent: Intent; focus: Focus['focus']; win: Focus['win']; data?: string; dayKcal?: number;
    cheer?: CheerCtx; warnTarget?: string | null; lang?: Lang;
    /** 코치 메모(번호 붙은 줄) — 못 먹는 음식을 카드에서 거른다 */
    memory?: string;
    /** 말투(12/16) — 반말이면 서버가 붙이는 문장도 반말로 */
    tone?: CoachTone;
    /** 조심할 것(coach/care.ts, 12/25) — 꼭 있어야 하는 한 문장을 붙인다 */
    cares?: readonly Care[];
    /** 회원이 이번 대화에서 한 말(최근 몇 마디) — 루틴을 고치는 카드의 무게 · 횟수를 여기서 나온 숫자만 남긴다 */
    said?: string;
    /** 답 맨 앞에 붙일 한마디(coach/line.ts, 12/26). offer = 후보일 뿐이라 모델이 표시(src.mark)했을 때만 붙인다 */
    line?: string | null; offer?: boolean;
  },
): CoachOut {
  const line = !o.line || src.lineOff || (o.offer && !src.mark) ? null : o.line;
  const en = o.lang === 'en';
  const ja = o.lang === 'ja';
  const zh = o.lang === 'zh';
  const out = o.data ? dropAllergens(src, o.data, o.dayKcal, o.memory) : src;
  let { reply, next, warning } = out;
  // 감량 중 탄산 · 야식 · 매일 술을 물으면 승인 경고 문형 — 모델이 안 썼으면 코드가 채운다
  if (o.warnTarget && !(warning && (en ? /no matter what/i : ja ? WARN_LINE_JA : zh ? WARN_LINE_ZH : /무조건 피(하세요|해)/).test(warning))) {
    warning = en ? warnLineEn(o.warnTarget) : ja ? warnLineJa(o.warnTarget) : zh ? warnLineZh(o.warnTarget) : toneSay(warnLine(o.warnTarget), o.tone);
  }
  if (o.intent === 'app') next = null;
  // 못 먹는 음식을 물었다 — '먹어도 된다'는 문장을 지우고 빼라는 말을 앞세운다
  const L = o.lang ?? 'ko';
  const fell = isFallbackReply(reply);
  const allergen = o.cares?.find((c) => c.key === 'allergen');
  if (allergen && !fell) {
    const kept = dropPermit(reply);
    reply = allergen.has?.test(kept) ? kept : [allergen.say![L], kept].filter(Boolean).join(ja || zh ? '' : ' ');
  }
  // 만 19세 미만 — 술의 양을 말한 문장을 지우고 성인이 된 뒤라고 앞세운다. 술을 직접 물었으면 '마셔도 된다' 도 지운다
  if (isYoung(o.cares) && !fell) {
    const asked = o.cares!.some((c) => c.key === 'youth_drink');
    const dry = dropDrink(asked ? dropPermit(reply) : reply);
    if (dry.length < reply.trim().length) reply = [saidDry(dry) ? '' : drySay(L), dry].filter(Boolean).join(ja || zh ? '' : ' ');
    next = dropDrinkNext(next);
    // 끼니 카드에 '유지 − 500' 셈을 앞세우지 않는다(12/28)
    if (out.meal) reply = dropDeficit(reply);
  }
  // 앱 기능이 이어지는지 물었는데 '연결이 안 된다'고 한 문장을 지운다 — 사실은 아래 careSay 가 붙인다(12/28)
  if (!fell && o.cares?.some((c) => c.key === 'link')) reply = dropUnlinked(reply);
  const caution = !fell && o.cares?.length ? careSay(o.cares.filter((c) => c.key !== 'allergen'), reply, warning, L) : null;
  if (caution) reply = (ja || zh ? `${reply.trimEnd()}${caution}` : `${reply.trimEnd()} ${caution}`).trim();
  // 모델이 이미 같은 말을 했으면 또 붙이지 않는다(<aside> 를 보여 주면 가끔 제 글에도 쓴다)
  // 일본어 · 중국어: 그 언어판(sayJa · sayZh)이 있을 때만 — 없으면 붙이지 않는다(한국어 문장이 섞이지 않게)
  const say = en ? o.focus?.sayEn ?? o.focus?.say : ja ? o.focus?.sayJa : zh ? o.focus?.sayZh : o.focus?.say;
  // 조심할 것이 있는 답에는 체중 · 출석 이야기를 덧붙이지 않는다(임신이라고 했는데 '목표를 더 채우라'는 말이 붙지 않게, 12/25)
  if (!o.cares?.some((c) => c.say) && o.focus?.mode === 'mention' && say && !fell
    && (en || ja || zh || !SAID_ALREADY[o.focus.key]?.test(reply))) {
    // '줄이지 말고 채우세요' 를 모델이 이미 말했으면 사실(너무 빠르게 빠지고 있다)만 붙인다 — 같은 지시가 두 번 나왔다(1/3)
    const half = L === 'ko' && o.focus.key === 'fast_loss' && /줄이지\s?(?:말|마|않)/.test(reply) ? `${say.split('. ')[0]}.` : say;
    reply = ja || zh ? `${reply.trimEnd()}${say}` : `${reply.trimEnd()} ${toneSay(half, o.tone, o.lang)}`;
  }
  const picked = pickCheer(out, { ...o, line });
  // 서버가 고른 응원 문장(승인 문장 · 성과)만 바꾼다 — 모델이 쓴 응원은 이미 그 말투
  const cheer = picked && picked !== out.cheer ? toneSay(picked, o.tone, o.lang) : picked;
  if (L === 'ko') { reply = noEngine(reply); next = noEngine(next); warning = noEngine(warning); }
  // 의욕 답의 첫 줄 한마디. 고정 문장만 남은 답과 조심할 이야기에는 붙이지 않는다
  if (line && !fell && !o.cares?.length) reply = withLine(line, reply);
  // 위기 이야기 바로 뒤 — 할 일 · 식단 카드 · 경고 · 응원을 붙이지 않는다
  if (o.cares?.some((c) => c.key === 'after_crisis')) return { ...out, reply, meal: null, cheer: null, next: null, warning: null, change: undefined, edit: undefined };
  // 임신 · 병 · 약 · 저혈당 이야기에는 저장된 루틴을 바꾸는 버튼이 뜨지 않게 한다 — 모델이 plan 이라고 읽었어도 몸 이야기다(12/28 재검수)
  // 버튼이 없는데 버튼을 누르라고 하지 않는다 — 고칠 칸이 비었거나 버려졌을 때. 카드가 있으면 그것이 다음 행동이라 줄을 또 보이지 않는다
  if (out.edit || (next && /루틴에 반영하기/.test(next))) next = null;
  if (out.edit) out.edit = saidOnly(out.edit, o.said ?? o.cheer?.question ?? '');
  const unfit = (out.want === 'plan' || !!out.edit) && o.cares?.some((c) => c.key === 'pregnancy' || c.key === 'disease' || c.key === 'meds' || c.key === 'low_sugar');
  return { ...out, reply, cheer: o.cares?.some((c) => c.hush) ? null : cheer, next, warning, ...(unfit ? { want: 'body' as const, change: undefined, edit: undefined } : {}) };
}

/**
 * 한 턴의 답을 끝까지 만든다. call 은 마지막에 assistant 프리필까지 붙여 모델을 부르고, 프리필을 포함한 원문을 돌려준다.
 * 못 읽는 답이면 null(한도를 쓰지 않게 호출한 쪽이 실패로 처리).
 */
export async function runCoach(o: {
  call: (msgs: Msg[]) => Promise<string>;
  messages: Msg[];
  allowed: number[];
  dayKcal?: number;
  intent: Intent;
  focus: Focus['focus'];
  win: Focus['win'];
  /** 앱이 보낸 회원 정보 — 못 먹는 음식을 카드에서 거르는 데 쓴다 */
  data?: string;
  /** 응원 문장 고르기 재료 */
  cheer?: CheerCtx;
  /** 승인 경고 문형을 쓸 대상(know.warnFor) */
  warnTarget?: string | null;
  /** 답 언어(2026-12-05 다국어) */
  lang?: Lang;
  /** 코치 메모(coach/memory.memoryText) */
  memory?: string;
  /** 말투(12/16) */
  tone?: CoachTone;
  /** 조심할 것(coach/care.ts, 12/25) */
  cares?: readonly Care[];
  /** 답 맨 앞에 붙일 한마디 · 후보인가(coach/line.ts, 12/26) */
  line?: string | null; offer?: boolean;
  /** 회원이 한 말(최근 몇 마디)과 코치가 준 무게 — 카드에 남길 숫자 */
  said?: string;
  /** 회원이 못 먹는다고 한 음식 이름(care.textFoods) — 글에서 권했는지 본다 */
  foods?: RegExp | null;
  /**
   * 다시 쓰기 호출을 해도 되나(12/21 S1-1 서버 마감) — false 면 형식이 깨진 답은 실패(환불), 규칙 위반은 그 문장을 지워 낸다.
   * 없으면 늘 true(평가 스크립트 · 예전 동작).
   */
  canRetry?: () => boolean;
}): Promise<{ out: CoachOut | null; raw: string; retried: boolean; stripped: boolean }> {
  const canRetry = o.canRetry ?? (() => true);
  let raw = await o.call(o.messages);
  let out = raw ? parseCoach(raw, o.dayKcal, o.lang) : null;
  let retried = false;
  if (!out) {
    if (!canRetry()) return { out: null, raw, retried, stripped: false };
    // 형식이 깨진 답 — 한 번 더 받아 본다(같은 입력, 캐시가 살아 있어 싸다)
    retried = true;
    const again = await o.call([...o.messages.slice(0, -1), { role: 'user', content: `${o.messages[o.messages.length - 1].content}\n(text 를 비우지 말고, 회원에게 보일 답을 꼭 쓴다.)` }]).catch(() => '');
    out = again ? parseCoach(again, o.dayKcal, o.lang) : null;
    if (!out) return { out: null, raw, retried, stripped: false };
    raw = again;
  }
  let stripped = false;
  let chk = checkCoach(out, o.allowed);
  // 못 먹는 음식은 카드만 거르고 글은 프롬프트에 맡겨 두었다 — 글 · 다음 행동에서 권한 문장도 본다(12/25)
  const badFood = (x: CoachOut) => [...new Set([...allergenLines(x.reply, o.foods ?? null, o.cheer?.question ?? ''), ...allergenLines(x.next, o.foods ?? null, o.cheer?.question ?? '')])];
  let food = badFood(out);
  // 너무 빠르게 빠지는 중 · 임신과 수유 — 먹는 양을 줄이라는 말은 서버가 붙이는 문장과 정반대다(12/31)
  const full = (o.lang ?? 'ko') === 'ko' && (o.focus?.key === 'fast_loss' || !!o.cares?.some((c) => c.key === 'pregnancy'));
  const badCut = (x: CoachOut) => (full ? [...eatLess(x.reply), ...eatLess(x.next), ...eatLess(x.warning)] : []);
  let cut = badCut(out);
  if ((!chk.ok || food.length || cut.length) && canRetry()) {
    retried = true;
    const raw2 = await o.call([...o.messages, { role: 'assistant', content: raw }, {
      role: 'user',
      content: (chk.ok ? '' : `규칙 위반: ${chk.tokens.join(', ')} — 자료(<record> · <data> · <status> · <focus> · <food_facts>)에 없는 숫자이거나 금지된 표현이다. `
        + '그 부분을 빼거나 자료의 숫자로 바꿔라. ')
        + (food.length ? `회원이 못 먹는 음식을 권했다: "${food[0].slice(0, 80)}" — 그 음식 이름을 꺼내지 말고 다른 음식으로 바꿔라. ` : '')
        + (cut.length ? `이 회원은 먹는 양을 줄이면 안 되는데 줄이라고 했다: "${cut[0].slice(0, 80)}" — text 와 next 모두 줄이지 말고 하루 목표를 채우는 쪽으로 바꿔라. ` : '')
        + '같은 JSON 형식으로 답 전체를 다시 써라.' + retryOf(o.lang),
    }]).catch(() => '');
    const out2 = raw2 ? parseCoach(raw2, o.dayKcal, o.lang) : null;
    if (out2) {
      const chk2 = checkCoach(out2, o.allowed);
      const food2 = badFood(out2);
      const cut2 = badCut(out2);
      // 다시 쓴 답이 더 나을 때만 바꾼다
      if (chk2.tokens.length + food2.length + cut2.length < chk.tokens.length + food.length + cut.length) {
        out = out2;
        chk = chk2;
        food = food2;
        cut = cut2;
      }
    }
  }
  if (!chk.ok) {
    stripped = true;
    out = stripCoach(out, chk.tokens, o.lang);
  }
  if (food.length) {
    stripped = true;
    out = dropLines(out, badFood(out), o.lang);
  }
  if (cut.length) {
    stripped = true;
    const next = eatLess(out.next).length ? EAT_FULL : out.next;
    out = { ...dropLines(out, eatLess(out.reply), o.lang), next, warning: eatLess(out.warning).length ? null : out.warning };
  }
  return { out: finishCoach(out, o), raw, retried, stripped };
}
