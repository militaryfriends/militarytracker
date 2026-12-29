/**
 * 앱이 이 말에서 알아들은 것(12/29) — 종류만 온다(무엇을 먹었는지 같은 내용은 없다. 그 말은 이미 질문으로 왔다).
 * 새 앱은 회원의 말풍선 아래에 담기 버튼을 띄우고, 식단 · 운동 탭에 들어가면 2D 코치 창이 넣을지 묻는다(앱 utils/coachBook.ts).
 * 코치가 "제가 기록했어요" 라고 하거나 "그런 기능은 없다" 고 하지 않게 사실만 알려 준다. 옛 앱은 이 칸을 보내지 않는다(null) — 그러면 아무 말도 하지 않는다.
 * 순수 함수.
 */
import type { Lang } from './en';

const KINDS = ['meal', 'move', 'weight', 'avoid', 'kit'] as const;
export type Heard = (typeof KINDS)[number];

export const heardOf = (raw: unknown): Heard[] | null =>
  (Array.isArray(raw) ? KINDS.filter((k) => raw.includes(k)) : null);

/** [무엇, 어디에, 버튼 글자] */
const SAY: Record<Heard, { what: string; where: string; btn: Record<Lang, string> }> = {
  meal: { what: '먹은 것', where: '식단 탭', btn: { ko: '식단에 담기', en: 'Add to diet', ja: '食事に追加', zh: '加入饮食' } },
  move: { what: '루틴에서 바꿀 운동', where: '운동 탭', btn: { ko: '루틴에 반영하기', en: 'Apply to routine', ja: 'ルーティンに反映', zh: '应用到计划' } },
  weight: { what: '오늘 잰 체중', where: '내 몸 탭', btn: { ko: '오늘 체중에 적기', en: "Log as today's weight", ja: '今日の体重に記録', zh: '记为今天的体重' } },
  avoid: { what: '못 먹는 음식', where: '내 정보', btn: { ko: '못 먹는 음식에 넣기', en: "Add to foods I can't eat", ja: '食べられないものに入れる', zh: '加入不能吃的食物' } },
  kit: { what: '가진 기구', where: '내 정보', btn: { ko: '가진 기구 고치기', en: 'Update my equipment', ja: '持っている器具を更新', zh: '更新我的器械' } },
};

/** <today> 에 얹는 줄. asked = 앱 기능이 이어지는지 · 쓰는 법을 물었다 */
export function heardText(h: Heard[] | null, lang: Lang, asked: boolean): string[] {
  if (!h) return [];
  const btn = (k: Heard) => `'${SAY[k].btn[lang]}'`;
  return [
    ...h.slice(0, 2).map((k) => `앱이 이 말에서 ${SAY[k].what}을 알아듣고 회원의 말 바로 아래에 ${btn(k)} 버튼을 띄웠다. 회원이 눌러야 ${SAY[k].where}에 들어간다. 아직 들어가지 않았다: 기록했다 · 넣었다 · 바꿨다고 하지 않고, 기록할 수 없다고도 하지 않는다. 답은 질문에 하고, 이 버튼은 말하더라도 한 문장까지만`),
    ...(asked ? [`이 앱은 회원이 대화에서 먹은 것이나 넣고 뺄 운동을 말하면 알아듣고, 식단 탭 · 운동 탭에 들어갈 때 코치 창이 넣을지 묻는다("지금까지 말한 식단 반영해줘" 라고 하면 바로 그 창이 열린다). 회원이 눌러야 들어간다. 말한 줄마다 아래에 ${btn('meal')} · ${btn('move')} 가 보인다`] : []),
  ];
}
