/**
 * 앞 대화에서 무엇을 읽을까(2027-01-03 대표: "단순히 갯수로 가져오는 게 아니라 유의미한 것들을 가져와서").
 *
 * 앱은 폰에 남은 대화를 통째로 보낸다(서버에는 저장하지 않는다). 여기서
 *  · 방금까지 주고받은 것(RECENT 번)은 그대로 두고
 *  · 그보다 앞의 것은 이번 질문과 같은 이야기(종목 · 음식 · 부위 · 계획)가 나온 것만 고른다. 흔한 낱말보다 그 회원 대화에 드문 낱말이 겹칠수록 먼저
 *  · "저번에 말한 거" 처럼 앞 이야기를 가리키면 더 많이 본다
 * 어제와 그제가 섞이지 않게 날이 바뀐 회원 말 앞에 [12/28] 을 붙인다. 순수 함수.
 */
import { EX_META } from './catalog';

export interface TalkMsg { role: 'user' | 'assistant'; content: string; /** 그 말을 한 날(YYYY-MM-DD) — 옛 앱은 안 보낸다 */ on?: string }

/** 그대로 두는 최근 주고받음 수 · 골라 더하는 예전 주고받음 수 */
export const RECENT = 8;
export const OLDER = 8;
/** 앞 이야기를 가리키는 말 */
const REFER = /아까|저번|전에|지난번|예전|그때|말했|말한|말씀|얘기했|이야기했|그거|그걸로|그대로|기억|earlier|last time|you said|i (?:said|told)|remember|前に|さっき|この前|言った|之前|上次|刚才|说过/i;

const TAIL = /(?:이라고|라고|에서는|에서|으로는|으로|까지|부터|하고|이랑|처럼|보다|에게|한테|이나|에는|은요|는요|이요|은|는|이|가|을|를|도|만|의|에|로|와|과|랑|요|죠|나)$/;
const STOP = new Set(['오늘', '내일', '어제', '지금', '요즘', '제가', '저는', '나는', '내가', '그럼', '그러면', '근데', '그런데', '이거', '그거', '뭐', '무엇', '어떻게', '어떤', '얼마나', '운동', '루틴', '해도', '하면', '해야', '하는', '할까', '좋아', '좋은', '회원님', '다음', '정도', '조금', '계속', '같은', '진짜', '너무', '많이', '그냥', '이번', '하루', '다시', '바꿔', '알려', '추천']);
const NAMES = [...new Set(Object.values(EX_META).map((m) => m[0].replace(/\s+/g, '').toLowerCase()).filter((n) => n.length >= 2))].sort((a, b) => b.length - a.length);

/** 낱말은 달라도 같은 이야기인 것 — "언제 하면 좋을까요" 와 "목요일은 필라테스라 못 가요" */
const KINDS: [string, RegExp][] = [
  ['#언제', /요일|매주|주말|평일|언제|이번\s?주|다음\s?주|일정|스케줄|출장|여행|야근|교대|새벽|아침마다|퇴근/],
  ['#아픔', /아프|아파|통증|시큰|저리|다쳤|수술|재활|뻐근|삐끗/],
  ['#못먹음', /알레르기|못\s?먹|안\s?먹어요|배탈|소화/],
];
/** 이 글이 무엇에 대한 이야기인가 — 종목 이름은 띄어쓰기와 상관없이 하나로 */
export function topics(text: string): Set<string> {
  const out = new Set<string>();
  let flat = text.toLowerCase().replace(/\s+/g, '');
  for (const n of NAMES) if (flat.includes(n)) { out.add(n); flat = flat.split(n).join(' '); }
  for (const w0 of text.toLowerCase().replace(/[^0-9a-z가-힣ぁ-んァ-ヶ一-龥\s]/g, ' ').split(/\s+/)) {
    const w = w0.length > 2 ? w0.replace(TAIL, '') : w0;
    if (w.length >= 2 && !STOP.has(w) && !STOP.has(w0) && !/^\d+$/.test(w)) out.add(w);
  }
  for (const [k, re] of KINDS) if (re.test(text)) out.add(k);
  return out;
}
/** 낱말이 겹치나 — '벤치' 와 '벤치프레스' 는 같은 이야기다 */
const same = (a: string, b: string): boolean => a === b || (a.length >= 2 && b.length >= 2 && (a.startsWith(b) || b.startsWith(a)));

interface Turn { at: number; msgs: TalkMsg[]; len: number; words: Set<string> }

/** list: 오래된 것부터, 마지막이 이번 질문. budget: 글자 수 상한(이번 질문 포함). 순서는 지킨다 */
export function pickTalk<T extends TalkMsg>(list: readonly T[], budget: number): T[] {
  if (!list.length) return [];
  const ask = list[list.length - 1];
  const turns: Turn[] = [];
  for (const m of list.slice(0, -1)) {
    if (m.role === 'user' || !turns.length) turns.push({ at: turns.length, msgs: [m], len: m.content.length, words: new Set() });
    else { const t = turns[turns.length - 1]; t.msgs.push(m); t.len += m.content.length; }
  }
  for (const t of turns) t.words = topics(t.msgs.map((m) => m.content).join('\n'));
  let left = budget - ask.content.length;
  const keep = new Set<number>();
  for (let i = turns.length - 1; i >= 0 && keep.size < RECENT; i--) {
    if (turns[i].len > left && keep.size) break;
    keep.add(i); left -= turns[i].len;
  }
  const older = turns.filter((t) => !keep.has(t.at));
  if (older.length) {
    // 짧은 되답("그럼 그걸로")은 바로 앞 회원 말까지 같이 본다
    const before = turns.length ? turns[turns.length - 1].msgs.find((m) => m.role === 'user')?.content ?? '' : '';
    const want = [...topics(ask.content.length < 15 ? `${before}\n${ask.content}` : ask.content)];
    const n = turns.length;
    // 거의 모든 대화에 나오는 낱말은 고르는 데 도움이 안 된다
    const rare = new Map(want.map((w) => [w, Math.log((n + 1) / (1 + turns.filter((t) => [...t.words].some((x) => same(x, w))).length)) + 0.1]));
    const score = (t: Turn) => want.reduce((a, w) => a + ([...t.words].some((x) => same(x, w)) ? rare.get(w)! : 0), 0);
    const refer = REFER.test(ask.content);
    const ranked = older.map((t) => ({ t, s: score(t) + (refer ? 0.05 + (t.at / n) * 0.3 : 0) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || b.t.at - a.t.at);
    for (const { t } of ranked.slice(0, refer ? OLDER * 2 : OLDER)) if (t.len <= left) { keep.add(t.at); left -= t.len; }
  }
  return [...turns.filter((t) => keep.has(t.at)).flatMap((t) => t.msgs as T[]), ask];
}

/** 날이 바뀐 회원 말 앞에 날짜를 붙인다. 오늘 한 말에는 붙이지 않는다 */
export function datedTalk<T extends TalkMsg>(list: readonly T[], today: string): T[] {
  let prev = '';
  return list.map((m, i) => {
    if (m.role !== 'user' || !m.on || m.on === prev || i === list.length - 1) return m;
    prev = m.on;
    return m.on === today ? m : { ...m, content: `[${Number(m.on.slice(5, 7))}/${Number(m.on.slice(8, 10))}] ${m.content}` };
  });
}

/** 질문이 짚은 종목(기록을 더 멀리까지 찾을 것) — 서버 종목표의 이름과 견준다. 최대 3개 */
export function askedExercises(question: string, ids: readonly string[]): string[] {
  const words = topics(question);
  return ids.filter((id) => {
    const n = (EX_META[id]?.[0] ?? '').replace(/\s+/g, '').toLowerCase();
    return !!n && [...words].some((w) => w === n || (w.length >= 2 && n.includes(w) && !/^(머신|덤벨|바벨|케이블|스미스|밴드|프레스|레그|컬|로우|집|상체|하체|가슴|어깨|무게|세트|횟수)$/.test(w)));
  }).slice(0, 3);
}
/** 오래된 기록까지 묻는 말 — "처음보다 · 작년 · 몇 달 · 그동안" */
export const LONG_Q = /처음|작년|올해|몇\s?달|\d+\s?개월|반년|일\s?년|1년|그동안|지금까지|여태|예전|since (?:i )?start|months?|last year|最初|去年|半年|一直/i;
