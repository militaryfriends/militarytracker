/**
 * 코치 탭에서 앱이 직접 받는 말(12/29) — "지금까지 말한 식단 반영해줘" · "벤치프레스 오늘 루틴에 추가해줘".
 * AI 는 앱에 무엇을 넣지 못한다. 그래서 이런 부탁은 앱이 바로 받아 코치 창을 연다(질문 횟수를 쓰지 않는다). 못 알아들은 말은 null: 예전처럼 AI 가 답한다.
 * 창에서 회원이 누르기 전에는 아무것도 바뀌지 않는다.
 */
import { useAppStore } from '../stores/appStore';
import type { AskView } from '../stores/coachAskStore';
import type { CoachMessage } from './aiService';
import { askNowCtx, hearReply, hearSaid, movesIn, partGone, putStyle } from './coachDo';
import { hasDetail } from '../utils/coachDetail';
import { noteTalk } from './coachTalkNow';
import { liveMove } from './coachMoves';
import { careAfter, careKind } from '../utils/coachCare';
import { alive, type CoachNote } from '../utils/coachBook';
import { applyAsk, askedRoutine, changeAsk } from '../utils/coachHearPlan';
import { hearStyle, planDays, STYLE_LABEL, styleSwaps, type HeardStyle } from '../utils/coachStyle';
import { readEx } from '../utils/coachEx';
import { appMay, planAsk, saidBefore } from '../utils/coachAsk';
import { t, tr } from '../i18n';

const DAYS_BACK = 3 * 86_400_000;
export interface Here { say: string; view: AskView | null }

const notesOf = (kind: CoachNote['kind']): CoachNote[] => {
  const now = askNowCtx();
  return useAppStore.getState().coachBook.notes.filter((n) => n.kind === kind && alive(n, now));
};
/** 기구로 바꿔 달라는 말에 — 바꿀 것이 있으면 창을, 없으면 왜 없는지를 말한다 */
function styleHere(h: HeardStyle, at: number): Here {
  const v = t(STYLE_LABEL[h.style]);
  const n = putStyle(h, at);
  if (n) return { say: t('{v} 운동으로 바꿔 드릴게요. 바뀌는 운동을 보고 눌러 주세요.', { v }), view: { notes: [n.id] } };
  const now = askNowCtx();
  const left = now.plan && now.fit ? styleSwaps(planDays(now.plan), h, now.fit, now.pain, now.shown) : [];
  return { say: left.length ? t('지금 루틴에는 {v} 운동으로 바꿀 만한 것이 없어요. 운동 탭의 편집에서 직접 고를 수 있어요.', { v }) : t('지금 루틴은 이미 {v} 운동으로 되어 있어요.', { v }), view: null };
}
/** 음식 이야기 — "바꿔줘" 가 식단 카드를 두고 한 말이면 코치가 카드를 바꿔 준다 */
const MEAL = /식단|먹|음식|끼니|메뉴|아침|점심|저녁|간식|칼로리|단백질|\b(?:meal|diet|food|eat)\b|食|饮/i;
const WORK = /루틴|운동|종목|세트|플랜|헬스|\b(?:routine|workout|exercises?|plan|sets?)\b|ルーティン|種目|トレーニング|训练|动作|计划/i;
const HOUR = 3_600_000;
/**
 * "바꿔달라고" — 무엇을 바꿀지는 앞에서 말했다(1/2 회원 의견). 마지막 답의 버튼 → 아직 안 누른 부탁 → 앞에서 말한 기구 → 코치가 적어 준 운동 차례로 찾는다.
 * 운동 이야기를 하던 중인데 찾지 못하면 어떻게 말하면 되는지 알려 준다. AI 에게 보내면 바꾸지도 못하면서 바꾼 것처럼 답한다. 운동 이야기가 아니면 null.
 */
function changeHere(text: string, at: number, before: readonly CoachMessage[], said: readonly string[]): Here | null {
  const how = changeAsk(text);
  const last = before[before.length - 1];
  if (!how || last?.meal || !useAppStore.getState().plan) return null;
  const mine = before.filter((m) => m.role === 'user' && m.at && at - m.at < 2 * HOUR).slice(-5).reverse().map((m) => m.content);
  // 식단 이야기 중이었거나 아픈 곳 이야기가 있었으면 코치가 답한다
  if (MEAL.test(mine[0] ?? '') || !planAsk(text, said)) return null;
  const reply = [...before].reverse().find((m) => m.role === 'assistant' && !m.notice && !!m.at && at - m.at < 2 * HOUR);
  const m = reply && reply === last ? liveMove(reply, before.filter((x) => x.role === 'user').map((x) => x.content)) : null;
  if (m && reply?.at) return { say: words.move(), view: { other: { key: `next:${reply.at}`, tabs: ['plan', 'home'], kind: 'next', at: reply.at, words: reply.next ?? '' } } };
  const open = [...notesOf('style'), ...notesOf('move')].filter((n) => at - n.at < 2 * HOUR).sort((a, b) => b.at - a.at)[0];
  if (open) return { say: words.move(), view: { notes: [open.id] } };
  if (how === 'do') return null;
  // 회원이 말한 것이 먼저다. 없으면 코치가 '자유중량 루틴으로 바꿔' 라고 한 것 — 그때 코치가 댄 날 이름은 회원의 말이 아니라 보지 않는다
  const own = mine.map((x) => hearStyle(x, tr)).find(Boolean);
  const his = own ? null : [reply?.next, reply?.content].flatMap((x) => (x ?? '').split(/,|[.!?。]\s/)).map((x) => hearStyle(x, tr)).find(Boolean);
  if (own ?? his) return styleHere(own ?? { style: his!.style, scope: 'plan', full: true }, at);
  if (reply && mine.some(askedRoutine)) { const n = hearReply(reply.content, reply.at!, 3); if (n) return { say: words.move(), view: { notes: [n.id] } }; }
  const work = [text, ...mine.slice(0, 2), reply?.next ?? '', reply?.content ?? ''].some((x) => WORK.test(x) || readEx(x.slice(0, 300), tr).hits.length > 0);
  if (!work) return null;
  return {
    say: t('어떻게 바꿀지 한 번만 더 알려 주세요. 이렇게 말씀하시면 바로 바꿔 드려요. 질문 횟수는 줄지 않아요.\n\n"자유중량 위주로 바꿔줘"\n"벤치프레스 대신 푸시업으로 바꿔줘"\n"오늘 등 운동 빼줘"'),
    view: null,
  };
}
const words = {
  meal: () => t('말씀하신 식사를 모아 봤어요. 맞는지 보고 담아 주세요.'),
  move: () => t('이렇게 바꾸면 될까요? 보고 눌러 주세요.'),
  other: () => t('말씀하신 것을 모아 봤어요. 보고 눌러 주세요.'),
};

/** 회원이 방금 한 말(chat 에는 아직 없다). before = 그 앞의 대화 · own = 그 가운데 회원이 스스로 쓴 말(앱이 적어 준 끼니를 뺀 것). 위기 · 섭식은 전체에서 본다 */
export function answerHere(text: string, at: number, before: readonly CoachMessage[], own: string = text): Here | null {
  noteTalk(text, at);
  // 조금 전에 위기 · 섭식 이야기를 했으면 아무것도 모으거나 권하지 않는다 — 그 말은 AI 와 정해 둔 안내가 받는다
  const said = saidBefore([...before, { role: 'user', content: text }]);
  if (careKind(text) || careAfter(said)) return null;
  const ask = applyAsk(own);
  if (!ask) {
    if (own === text && changeAsk(own)) return changeHere(text, at, before, said);
    const fresh = hearSaid(own, at);
    if (own === text && hasDetail(own) && !fresh.some((n) => n.kind !== 'style' && n.kind !== 'move')) return null;
    const st = own === text && !fresh.some((n) => n.kind !== 'style') ? hearStyle(own, tr) : null;
    if (st?.full && useAppStore.getState().plan && planAsk(text, said)) return styleHere(st, at);
    const gone = own === text && !fresh.length && planAsk(text, said) ? partGone(own) : null;
    if (gone) return { say: t('오늘 할 운동에는 {v} 운동이 없어요. 다른 날 것은 운동 탭의 편집에서 뺄 수 있어요.', { v: gone }), view: null };
    const mv = fresh.find((n) => n.kind === 'move');
    // 아픈 곳 · 몸 상태 · 못 알아들은 다른 말이 같이 있으면 그 말은 코치가 답한다(앱이 받으면 서버까지 못 간다). 알아들은 것은 말풍선 아래에 남는다
    return mv && own === text && appMay(text, said, movesIn(text)) ? { say: words.move(), view: { notes: [mv.id] } } : null;
  }
  if (ask !== 'plan') {
    // 이 기능이 생기기 전 · 다시 켜기 전에 한 말도 읽는다. 이미 적은 말은 다시 읽어도 늘지 않는다(utils/coachBook.hear)
    const since = useAppStore.getState().coachBook.since;
    for (const m of before) if (m.role === 'user' && m.at && at - m.at < DAYS_BACK && (!since || m.at < since)) hearSaid(m.content, m.at);
  }
  const last = [...before].reverse().find((m) => m.role === 'assistant' && !m.notice);
  // 마지막 답에 식단 카드가 있으면 그 카드에 담기 버튼이 있다
  const card = !!last?.meal && !last.logged && last === before[before.length - 1];
  const meals = notesOf('meal');
  const find = (): AskView | null => {
    if (ask !== 'plan' && meals.length) return { notes: meals.map((n) => n.id).slice(-6) };
    if (ask === 'diet') return null;
    const moves = [...notesOf('move'), ...notesOf('style')].sort((a, b) => a.at - b.at);
    if (moves.length) return { notes: [moves[moves.length - 1].id] };
    const from = last ? hearReply(last.content, last.at ?? at, 1) : null;
    if (from) return { notes: [from.id] };
    const m = last && liveMove(last, saidBefore([...before.slice(0, before.indexOf(last)), { role: 'user', content: '' }]));
    if (last?.at && m) return { other: { key: `next:${last.at}`, tabs: ['plan', 'home'], kind: 'next', at: last.at, words: last.next ?? '' } };
    if (ask === 'plan') return null;
    const etc = [...notesOf('weight'), ...notesOf('avoid'), ...notesOf('kit')];
    return etc.length ? { notes: [etc[etc.length - 1].id] } : null;
  };
  const view = card && ask !== 'plan' && !meals.length ? null : find();
  if (view) {
    const kind = 'notes' in view ? useAppStore.getState().coachBook.notes.find((n) => n.id === view.notes[0])?.kind : 'move';
    return { say: kind === 'meal' ? words.meal() : kind === 'move' || kind === 'style' ? words.move() : words.other(), view };
  }
  if (card) return { say: t('바로 위 식단 카드의 [식단에 담기]를 누르면 들어가요.'), view: null };
  return {
    say: ask === 'plan'
      ? t('아직 반영할 운동이 없어요. "푸시업 오늘 루틴에 추가해줘"처럼 말씀해 주세요.')
      : ask === 'diet'
        ? t('아직 담을 식사가 없어요. "점심에 김치찌개랑 밥 먹었어"처럼 말씀해 주세요.')
        : t('아직 반영할 것이 없어요. "점심에 김치찌개랑 밥 먹었어"나 "푸시업 오늘 루틴에 추가해줘"처럼 말씀해 주세요.'),
    view: null,
  };
}
