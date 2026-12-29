/**
 * 챙기는 말(12/30 케어) — 까닭 한 줄과, 한 말을 끝까지 이어받는 말. 화면에 나가는 글은 여기 한 곳이고, 네 언어의 ui.json 에 같이 넣는다.
 *  · 회원이 한 말과 앱이 바꿔 놓은 것만 적는다. 마음을 지어내는 말, 효과를 약속하는 말, 줄표는 쓰지 않는다.
 *  · 줄인 것은 "오늘만"이라고 적는다. 아픈 곳은 끌 때까지 이어지므로 "오늘만"이라고 하지 않는다.
 */
import type { WhyCut } from '../utils/careLog';
import type { Facts, Reply, Talk } from './coachTalk';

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

// ─── 끝까지 챙기기 ─────────────────────────────────────────────────────────

/** 안 맞는다고 해서 다시 바꾼 종목 · 버겁다고 해서 가볍게 잡은 무게 */
export const WHY_MEH = '{ex}{v} 안 맞는다고 하셔서 바꿨어요';
export const WHY_EASE = '버거웠다고 하셔서 {ex} 오늘 {kg}kg 가볍게 잡았어요';
export const EASED = '{ex} 오늘 {kg}kg 가볍게 잡았어요';

/** 상황표(data/coachTalk.ts)의 사실에 더하는 칸. 모으는 곳은 services/careFollow.ts */
export interface CareFacts {
  /** 오늘 할 날이 아프다고 한 곳을 크게 쓴다. j 는 부위 이름, v 는 조사, off = 지금 피하는 중 */
  hurtDay?: { j: string; v: string; off: boolean } | null;
  /** 바꿔 준 종목을 오늘 두 번째로 했다 */
  tried?: string | null;
  /** 버겁다고 한 종목이 오늘 있다 */
  heavy?: { ex: string; kg: number } | null;
}
/** 상황표의 답에 더하는 것 */
export type CareAns = 'triedOk' | 'triedNo' | 'lighter' | 'asIs';

const awake = (f: Facts) => f.hour >= 4 && f.hour < 22;
const todo = (f: Facts) => !!f.day && !f.done && awake(f);
const hurtVars = (f: Facts) => ({ d: f.day ?? '', j: f.hurtDay?.j ?? '', v: f.hurtDay?.v ?? '' });
const BOTH = ['home', 'plan'] as const;

/** 상황표에 이어 붙는 말(규칙은 그쪽 머리말 그대로) */
export const CARE_TALKS: readonly Talk[] = [
  { id: 'hurtOff', tabs: BOTH, rank: 5, every: 7, any: true, when: (f) => !!f.hurtDay?.off && todo(f), vars: hurtVars,
    lines: ['오늘 {d} 날이에요. 피해서 하고 있는 {j}{v} 좀 어때요?', '아프다고 하신 {j}{v} 오늘 어때요? {d} 날이라서요.', '{d} 하기 전에요. {j}{v} 이제 좀 괜찮아요?'],
    picks: [{ a: 'healed', label: '이제 괜찮아요' }, { a: 'still', label: '아직 아파요' }] },
  { id: 'hurtDay', tabs: BOTH, rank: 5, every: 3, any: true, when: (f) => !!f.hurtDay && !f.hurtDay.off && todo(f), vars: hurtVars,
    lines: ['오늘 {d} 날이에요. 지난번에 아프다고 하신 {j}{v} 어때요?', '{d} 시작 전에요. 아프다고 하셨던 {j}{v} 괜찮아요?', '지난번 {j} 아프다고 하셨죠. 오늘 {d} 해도 괜찮아요?'],
    picks: [{ a: 'healed', label: '이제 괜찮아요' }, { a: 'still', label: '아직 아파요', re: 'stillCare' }, { a: 'hurt', label: '오늘은 빼 주세요', re: 'offToday' }] },
  { id: 'heavyNext', tabs: BOTH, rank: 5, every: 3, any: true, when: (f) => !!f.heavy && todo(f) && !f.pain, vars: (f) => ({ ex: f.heavy?.ex ?? '', kg: f.heavy?.kg ?? 0 }),
    lines: ['지난번에 {ex} 버거우셨죠. {kg}kg 가볍게 해 볼까요?', '{ex} 무거웠다고 하셨죠. 오늘 {kg}kg 내려 볼까요?'],
    picks: [{ a: 'lighter', label: '가볍게 할게요' }, { a: 'asIs', label: '그대로 할게요' }] },
  { id: 'tried', tabs: ['home'], rank: 4, every: 3, any: true, when: (f) => f.done && !!f.tried && f.doneAgo < 4, vars: (f) => ({ ex: f.tried ?? '' }),
    lines: ['바꿔 드린 {ex}, 두 번 해 보니 할 만하세요?', '새로 넣은 {ex} 어떠셨어요? 할 만하세요?'],
    picks: [{ a: 'triedOk', label: '할 만해요' }, { a: 'triedNo', label: '안 맞아요' }, { a: 'hurt', label: '아파요' }] },
];
export const CARE_REPLIES: Record<string, Reply> = {
  stillCare: { lines: ['알겠어요. 하다가 아프면 바로 멈추세요. 오래가면 진료를 받아 보세요.'], act: 'tune' },
  offToday: { lines: ['알겠어요. 오늘은 거기를 크게 쓰는 종목을 빼 볼게요.'], act: 'tune', plain: ['알겠어요. 오늘은 그 종목을 건너뛰세요. 오래가면 진료를 받아 보세요.'] },
  triedOk: { lines: ['좋아요. 그럼 앞으로도 이걸로 할게요.', '다행이에요. 루틴에 그대로 둘게요.'] },
  triedNo: { lines: ['알겠어요. 운동 탭의 편집에서 언제든 바꿀 수 있어요.'] },
  lighter: { lines: ['좋아요. 오늘은 그만큼 내려서 해요.'] },
  asIs: { lines: ['좋아요. 버거우면 하다가 내려도 돼요.', '알겠어요. 지난번 무게 그대로 둘게요.'] },
};
