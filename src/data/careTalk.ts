/**
 * 챙기는 말(12/30 케어) — 까닭 한 줄. 화면에 나가는 글은 여기 한 곳이고, 네 언어의 ui.json 에 같이 넣는다.
 *  · 회원이 한 말과 앱이 바꿔 놓은 것만 적는다. 마음을 지어내는 말, 효과를 약속하는 말, 줄표는 쓰지 않는다.
 *  · 줄인 것은 "오늘만"이라고 적는다. 아픈 곳은 끌 때까지 이어지므로 "오늘만"이라고 하지 않는다.
 */
import type { WhyCut } from '../utils/careLog';

export const WHY_LIGHT: Record<WhyCut, string> = {
  tired: '피곤하다고 하셔서 오늘만 가볍게 줄였어요',
  badSleep: '잠을 설쳤다고 하셔서 오늘만 가볍게 줄였어요',
  stiff: '뻐근하다고 하셔서 오늘만 가볍게 줄였어요',
  busy: '바쁘다고 하셔서 오늘만 가볍게 줄였어요',
  back: '{n}일 쉬고 오셔서 오늘만 가볍게 줄였어요',
  resume: '쉬고 오신 첫날이라 오늘만 가볍게 줄였어요',
  said: '말씀하신 대로 오늘은 가볍게 줄였어요',
};
export const WHY_MINS = { busy: '바쁘다고 하셔서 오늘은 {n}분에 맞췄어요', said: '말씀하신 대로 오늘은 {n}분에 맞췄어요' };
export const WHY_PAIN = '{j}{v} 아프다고 하셔서 오늘 운동을 바꿨어요';
export const WHY_ROW = '{j}{v} 아프다고 하셔서 {ex} 대신 넣었어요';
export const WHY_SAID = '말씀하신 대로 오늘 운동을 바꿨어요';
export const WHY_SKIP = '{ex} 기록이 세 번 없어서 바꿨어요';
export const WHY_KIT = '{k}{v} 없다고 하셔서 바꿨어요';
export const WHY_FOOD = '{w}{v} 못 드신다고 하셔서 뺐어요';
