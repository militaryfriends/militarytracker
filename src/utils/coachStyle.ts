/* i18n-skip-file (알아듣는 말의 표. 화면 글은 STYLE_LABEL 만이고 사전에 있다) */
/**
 * "자유중량 위주로 바꿔줘" · "머신 말고 프리웨이트로" · "하체는 머신으로 바꿔줘"(2027-01-02 회원 의견).
 * 코치 AI 는 앱을 바꾸지 못한다. 그래서 "루틴으로 바꿔" 라고 말만 했고, "바꿔달라고" 를 다시 들은 뒤에는 엉뚱한 것을 빼라고 했다.
 * 이 말은 앱이 받는다: 루틴의 종목을 같은 부위 · 같은 움직임 가운데 그 기구로 하는 것으로 바꿔 보여 주고, 회원이 눌러야 바뀐다.
 * 같은 움직임이 없으면 지어내지 않고 그대로 둔다(레그익스텐션은 자유중량으로 할 것이 없다). 순수 함수, AI 를 부르지 않는다.
 */
import { exById, type Equip, type Part } from '../data/exercises';
import { patternOf, type Joint } from '../data/joints';
import type { Plan } from '../types';
import { readEx } from './coachEx';
import { plainKo } from './coachHear';
import { ALWAYS, CALL, PART_KO, PLEASE, TODAY, type Scope } from './coachHearPlan';
import type { KitSwap } from './coachKit';
import { substitute, type FitCtx } from './todayFit';

export type Style = 'free' | 'machine' | 'body' | 'bb' | 'db' | 'cb' | 'band';
export const STYLES: readonly Style[] = ['free', 'machine', 'body', 'bb', 'db', 'cb', 'band'];
export const STYLE_LABEL: Record<Style, string> = {
  free: '자유중량', machine: '머신', body: '맨몸', bb: '바벨', db: '덤벨', cb: '케이블', band: '밴드',
};
/** 이 말이 바라는 기구 — 종목의 eq 에 하나라도 있으면 이미 그 운동이다 */
const WANT: Record<Style, readonly Equip[]> = {
  free: ['bb', 'db', 'kb', 'plate'], machine: ['mc', 'cb', 'sm'], body: ['bw'], bb: ['bb'], db: ['db'], cb: ['cb'], band: ['band'],
};

export interface HeardStyle {
  style: Style;
  /** 오늘만인가 루틴 전체인가. null = 말하지 않았다(창에서 고른다) */
  scope: Scope | null;
  /** 말한 부위만("하체는 머신으로") */
  parts?: Part[];
  /** 한 말을 다 알아들었다 — 앱이 바로 답해도 된다. 아니면 코치가 답하고 버튼만 아래에 남는다 */
  full: boolean;
}

const NAME: readonly [Style, string][] = [
  ['free', '프리웨이트|프리웨잇|프리웨이드|자유중량|자유웨이트|바벨(?:이랑|랑|하고|과|와|이나|,|·)?(?:덤벨|아령)|(?:덤벨|아령)(?:이랑|랑|하고|과|와|이나|,|·)?바벨'],
  ['machine', '머신|기계|헬스기구|기구'], ['body', '맨몸'], ['bb', '바벨'], ['db', '덤벨|아령'], ['cb', '케이블'], ['band', '밴드'],
];
const NOUN = '(?:운동|종목|루틴|플랜|프로그램|동작|것|거|쪽|들|위주|중심|메인|기반|기구|웨이트)*';
/** 어디로 — 이것이 없으면 기구 이야기일 뿐이다("머신 바꿔줘" · "덤벨 10kg") */
const TO = `${NOUN}(?:으로|로|위주|중심|만|를|을)(?:위주|중심)?(?:으로|로|만)*`;
const NOT_DONE = '(?!도|야|서|면|준|진|졌|지|놨|놓은|둔|봤|본)';
const DO_IT = `(?:(?:바꿔|변경(?:해)?|교체(?:해)?|대체(?:해)?|수정(?:해)?|전환(?:해)?|맞춰|맞추어|채워|구성해|고쳐|진행해|해)(?:달라고|달라니까|달라구|${PLEASE}${NOT_DONE})(?:요|했잖아요?)?|(?:바꾸|변경하|교체하|대체하|전환하|하|가)(?:고싶(?:어|은데|습니다|다|음)|자)요?|(?:바꿀|변경할|교체할|할|갈)(?:래|게|게요|래요)|원해요?|원합니다|부탁(?:해|드려|드립니다)?요?)`;
const SKIP = /(?:혹시|그냥|걍|좀더|좀|더|많이|이제|기존|전체|전부다?|모두|싹다?|다(?=[§V]|$)|완전|아예|최대한|웬만하면|가능하면|되도록|우리|나의|내|제|루틴|플랜|프로그램|운동|종목|날|데이|할때|하는|있는|거|것|들|에서|에|은|는|을|를|도|의|이|가|만|로|요|ㄱㄱ|고고|제발|빨리|바로|알아서|[,.!~?ㅎㅋㅠㅜ])/g;
const tight = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[\s\-‐‑–]/g, '');

const EN = /\b(?:switch|change|swap|convert|move|make|turn|redo|rebuild)\b[^.!?]{0,40}?\b(?:to|into|with|using|for|mostly|all|only)\b[^.!?]{0,14}?\b(free[- ]?weights?|machines?|body ?weight|dumbbells?|barbells?|cables?|bands?)\b/i;
const EN_OF: readonly [RegExp, Style][] = [[/free/i, 'free'], [/machine/i, 'machine'], [/body/i, 'body'], [/dumb/i, 'db'], [/barb/i, 'bb'], [/cable/i, 'cb'], [/band/i, 'band']];
const JA = /(フリーウ[ェエ]イト|マシン|自重|ダンベル|バーベル|ケーブル|バンド)(?:中心|メイン|だけ|のみ)?(?:の)?(?:メニュー|ルーティン|種目|トレーニング|運動)?(?:に|で)(?:(?:変|替|換)えて|変更して|切り替えて|して|組み直して)/;
const ZH = /(?:换成|改成|改为|换为|变成|改用)(?:以|用)?(自由重量|器械|徒手|自重|哑铃|杠铃|绳索|弹力带)/;
const CJK_OF: Record<string, Style> = {
  フリーウェイト: 'free', フリーウエイト: 'free', マシン: 'machine', 自重: 'body', ダンベル: 'db', バーベル: 'bb', ケーブル: 'cb', バンド: 'band',
  自由重量: 'free', 器械: 'machine', 徒手: 'body', 哑铃: 'db', 杠铃: 'bb', 绳索: 'cb', 弹力带: 'band',
};

/** 어느 기구의 운동으로 바꿔 달라는 말. 종목 이름이 든 말은 종목 바꾸기(hearMove)의 몫이라 읽지 않는다 */
export function hearStyle(said: string, show: (ko: string) => string): HeardStyle | null {
  const text = plainKo(said).replace(/\s+/g, ' ').trim()
    // '내일부터 · 월요일부터' 는 하루 이야기가 아니라 앞으로다
    .replace(/(?:내일|모레|다음\s?주|다음\s?번|다음|이제|[월화수목금토일]요일)\s?부터(?:는)?/g, '앞으로 ');
  if (!text || text.length > 120 || /[⟦⟧§]/.test(text) || readEx(text, show).hits.length) return null;
  if (!/[가-힣]/.test(text)) return other(text);
  // '이거 덤벨로 바꿔줘' 는 종목 하나의 이야기다 · 세트나 무게 이야기 · 남의 말 · 하지 말라는 말
  if (/(?:^|\s)[이그저](?:거|것|걸|건|운동|종목)(?:\s|은|는|을|를|도|만)|\d|바꾸지|하지\s?마|말까|싫어졌|어제|내일|모레|[월화수목금토일]요일/.test(text)) return null;
  if (/\?|？/.test(text) && !/싶/.test(text) && !/(?:줄래요?|[줄실]\s?수\s?있[가-힣]{1,4}|실래요?|시겠어요)\s*[?？]\s*$/.test(text)) return null;
  let s = tight(text).replace(/무게(?:로|를)/g, '');
  const found: Style[] = [];
  for (const [k, re] of NAME) s = s.replace(new RegExp(re, 'g'), () => { found.push(k); return `§${STYLES.indexOf(k)}`; });
  if (!found.length) return null;
  // '머신 말고 프리웨이트로' — 앞의 것은 바라지 않는 것이다
  const not: number[] = [];
  s = s.replace(new RegExp(`§(\\d)${NOUN}(?:은|는|을|를|이|가)?(?:말고|대신에?|빼고|없이|(?:너무)?(?:싫(?:어서?|은데|으니까?)|지겨워서?|질려서?)(?:요|은데)?)`, 'g'), (_, n: string) => { not.push(Number(n)); return ''; });
  const scope: Scope | null = new RegExp(TODAY.source).test(s) ? 'today' : new RegExp(ALWAYS.source).test(s) || /루틴|플랜|프로그램|전체|전부/.test(s) ? 'plan' : null;
  s = s.replace(/전부다?|전체|자체/g, '').replace(CALL, '').replace(TODAY, '').replace(ALWAYS, '');
  const hit = new RegExp(`§(\\d)(?:${TO}|${NOUN}(?=하고싶|할래|할게|원해|짜|만들어))`).exec(s);
  let style: Style;
  let rest: string;
  if (hit) {
    style = STYLES[Number(hit[1])];
    rest = `${s.slice(0, hit.index)}§${s.slice(hit.index + hit[0].length)}`;
    if (/§\d/.test(rest)) return null;
  } else if (not.length === 1 && (not[0] === 0 || not[0] === 1) && /다른|바꿔|바꾸/.test(s)) {
    // '머신 말고 다른 걸로 바꿔줘' — 머신의 반대는 자유중량 하나뿐이다
    style = not[0] === 1 ? 'free' : 'machine';
    rest = `§${s.replace(/다른(?:것|거|걸)?(?:으로|로)?/, '')}`;
  } else return null;
  // '자유중량 루틴 짜줘' 는 새로 짜 달라는 말이라 코치가 답하고, 버튼만 아래에 남긴다
  const made = /(?:루틴|플랜|프로그램)(?:을|를)?(?:좀)?(?:짜|만들어|구성해)/.test(s);
  const done = rest.replace(new RegExp(DO_IT, 'g'), 'V').replace(new RegExp(`(?:짜|만들어)${PLEASE}${NOT_DONE}`, 'g'), made ? 'V' : '$&');
  if (!done.includes('V')) return null;
  const parts: Part[] = [];
  let left = done;
  for (const [re, ps] of PART_KO) left = left.replace(new RegExp(`(?:${re})(?=운동|종목|날|데이|루틴|은|는|만|을|를|도|[§V])`, 'g'), () => { parts.push(...ps); return ''; });
  left = left.replace(SKIP, '');
  return { style, scope, ...(parts.length ? { parts: [...new Set(parts)] } : {}), full: !made && /^(?:§V+|V+§)$/.test(left) };
}
function other(text: string): HeardStyle | null {
  if (/\?|？/.test(text) && !/^(?:can|could|would) you\b/i.test(text)) return null;
  const today = /\btoday'?s?\b|今日|今天/i.test(text), plan = /\b(?:routine|plan|program(?:me)?)\b|ルーティン|メニュー|计划/i.test(text);
  const scope: Scope | null = today ? 'today' : plan ? 'plan' : null;
  const en = EN.exec(text);
  const style = en ? EN_OF.find(([re]) => re.test(en[1]))?.[1] : CJK_OF[(JA.exec(text) ?? ZH.exec(text))?.[1] ?? ''];
  if (!style || /\b(?:don'?t|not|should i|what if|if i)\b|ないで|不要|别/i.test(text)) return null;
  return { style, scope, full: text.length <= 70 && !/[.!。！]\s*\S/.test(text) };
}

/** 이미 그 운동인가. 자유중량을 바라는 회원의 풀업 · 딥스처럼 맨몸 종목은 그대로 둔다(머신을 바라면 바꾼다). 복근 · 몸풀기는 건드리지 않는다 */
function fits(id: string, style: Style): boolean {
  const e = exById(id);
  if (!e || e.part === 'warm' || e.part === 'full') return true;
  if (e.eq.some((k) => WANT[style].includes(k))) return true;
  return style !== 'body' && (e.part === 'abs' || (style !== 'machine' && e.eq.includes('bw')));
}
export interface StyleDay { day: number; ids: readonly string[] }
/** 그 기구의 운동으로 바꿀 종목들. to 가 null 이면 같은 움직임의 운동이 없어 그대로 둔다 */
export function styleSwaps(days: readonly StyleDay[], want: Pick<HeardStyle, 'style' | 'parts'>, ctx: FitCtx, pain: readonly Joint[], shown: (id: string) => boolean = () => true): KitSwap[] {
  const { style, parts } = want;
  // 머신으로도 덤벨로도 하는 종목이 있다 — 바라는 그 기구가 정말 있을 때만(일부만 있는 머신 · 케이블은 낱개 이름으로 들어 있다)
  const have = (k: Equip) => k === 'bw' || ctx.kit.has(k) || [...ctx.kit].some((x) => x.startsWith(`${k}.`));
  return days.flatMap(({ day, ids }) => {
    const out = ids.filter((id) => !fits(id, style) && (!parts || parts.includes(exById(id)!.part)));
    const stay = ids.filter((id) => !out.includes(id));
    return out.map((from): KitSwap => {
      const pick = (eq: readonly Equip[]) => substitute(from, ctx, pain, stay, (id) => patternOf(id) === patternOf(from) && shown(id) && exById(id)!.eq.some((k) => eq.includes(k) && have(k)));
      // 위에서 당기기는 자유중량이 없다 — 풀업처럼 맨몸으로 하는 같은 움직임까지 본다
      const to = pick(WANT[style]) ?? (style === 'free' ? pick(['bw']) : null);
      if (to) stay.push(to);
      return { day, from, to };
    });
  });
}
export const planDays = (plan: Pick<Plan, 'days'>): StyleDay[] => plan.days.map((d, day) => ({ day, ids: d.ids }));
