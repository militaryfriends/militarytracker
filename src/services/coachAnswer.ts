/**
 * 코치 탭에서 앱이 직접 받는 말(12/29) — "지금까지 말한 식단 반영해줘" · "벤치프레스 오늘 루틴에 추가해줘".
 * AI 는 앱에 무엇을 넣지 못한다. 그래서 이런 부탁은 앱이 바로 받아 코치 창을 연다(질문 횟수를 쓰지 않는다). 못 알아들은 말은 null: 예전처럼 AI 가 답한다.
 * 창에서 회원이 누르기 전에는 아무것도 바뀌지 않는다.
 */
import { useAppStore } from '../stores/appStore';
import type { AskView } from '../stores/coachAskStore';
import type { CoachMessage } from './aiService';
import { askNowCtx, hearReply, hearSaid, movesIn } from './coachDo';
import { noteTalk } from './coachTalkNow';
import { liveMove } from './coachMoves';
import { careAfter, careKind } from '../utils/coachCare';
import { alive, type CoachNote } from '../utils/coachBook';
import { applyAsk } from '../utils/coachHearPlan';
import { appMay, saidBefore } from '../utils/coachAsk';
import { t } from '../i18n';

const DAYS_BACK = 3 * 86_400_000;
export interface Here { say: string; view: AskView | null }

const notesOf = (kind: CoachNote['kind']): CoachNote[] => {
  const now = askNowCtx();
  return useAppStore.getState().coachBook.notes.filter((n) => n.kind === kind && alive(n, now));
};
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
    const fresh = hearSaid(own, at);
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
    const moves = notesOf('move');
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
    return { say: kind === 'meal' ? words.meal() : kind === 'move' ? words.move() : words.other(), view };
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
