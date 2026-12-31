/**
 * 챙기는 말(12/30 케어) — 까닭 한 줄과, 한 말을 끝까지 이어받는 말. 화면에 나가는 글은 여기 한 곳이고, 네 언어의 ui.json 에 같이 넣는다.
 *  · 회원이 한 말과 앱이 바꿔 놓은 것만 적는다. 마음을 지어내는 말, 효과를 약속하는 말, 줄표는 쓰지 않는다.
 *  · 줄인 것은 "오늘만"이라고 적는다. 아픈 곳은 끌 때까지 이어지므로 "오늘만"이라고 하지 않는다.
 */
import type { WhyCut } from '../utils/careLog';
import type { Then } from '../utils/careThen';
import { restGap, WHY_FROM, WHY_TO } from '../utils/yearScenes';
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
  /** 며칠 쉬겠다고 한 동안인가 · 오늘이 다시 시작하는 날인가 */
  resting?: boolean; restBack?: boolean;
  /** 회원이 직접 적은 '시작한 이유' 한 줄 — 오늘 돌려줘도 될 때만 · 아직 안 적어서 물어도 되는가 */
  why?: string | null; whyAsk?: boolean;
  /** 지난 운동을 한 주에 계획한 만큼 다 했다(utils/yearScenes.weekKept) — 쉬다 온 것이 아니다 */
  kept?: boolean;
  /** 오늘 '흔들릴 때' 장면을 봤다 — 같은 날 또 부추기지 않는다 */
  shook?: boolean;
  /** 쉬고 와서 아직 운동하지 않은 며칠 — '며칠 만이네요' 라고 하지 않는다 */
  fresh?: boolean;
}
/** 상황표의 답에 더하는 것 */
export type CareAns = 'why' | 'triedOk' | 'triedNo' | 'lighter' | 'asIs' | 'pause' | 'backLight' | 'backSame';

const awake = (f: Facts) => f.hour >= 4 && f.hour < 22;
const todo = (f: Facts) => !!f.day && !f.done && awake(f);
const hurtVars = (f: Facts) => ({ d: f.day ?? '', j: f.hurtDay?.j ?? '', v: f.hurtDay?.v ?? '' });
const BOTH = ['home', 'plan'] as const;

/**
 * 내 이유 되돌려주기(⑦) — 가입 일주일쯤에 한 번 묻고, 며칠 쉬다 온 날과 절반 온 날(coachTalk 의 pct50why)에만 적은 그대로 돌려준다.
 * 새해 1월에는 '흔들릴 때' 장면이 같은 일을 한다(y27).
 */
const WHY_TALKS: readonly Talk[] = [
  { id: 'whyAsk', tabs: ['home'], rank: 4, every: 300, when: (f) => !!f.whyAsk && f.joined >= WHY_FROM && f.joined <= WHY_TO && awake(f) && !f.done && !f.soft && !f.pain,
    lines: ['왜 시작하셨는지 한 줄만 적어 주실래요? 쉬다 오신 날에 제가 돌려드릴게요.'],
    picks: [{ a: 'why', label: '적어 볼게요' }, { a: 'okay', label: '괜찮아요', re: 'whyNo' }] },
  // 그날뿐인 말이라 진행률 축하보다 먼저다. 아픈 데를 물을 것이 있으면 그쪽이 먼저
  { id: 'whyBack', tabs: ['home'], rank: 5, every: 30, push: true, when: (f) => !!f.why && !f.y27 && !f.hurtDay && !f.kept && f.gap !== null && f.gap >= restGap(f.weekGoal) && (f.idle ?? 0) >= f.gap && todo(f) && !f.offDay,
    lines: ['“{said}”, 이렇게 적으셨죠. 오늘 {n}분이면 돼요.', '“{said}”, 직접 적으신 말이에요. 오늘 {n}분만 해 볼까요?'], vars: (f) => ({ said: f.why ?? '', n: f.mins }),
    picks: [{ a: 'go', label: '할래요' }, { a: 'tired', label: '피곤해요' }, { a: 'busy', label: '시간이 없어요' }] },
];

/** 이레 넘게 쉬다 온 날에는 '가볍게 시작할까요?' 창이 먼저 묻는다. 그 창의 첫 줄로 돌려준다 */
export const WHY_HELLO = '“{said}”, 이렇게 적으셨죠.';

/** 상황표에 이어 붙는 말(규칙은 그쪽 머리말 그대로) */
export const CARE_TALKS: readonly Talk[] = [
  ...WHY_TALKS,
  { id: 'restBack', tabs: BOTH, rank: 5, every: 1, any: true, when: (f) => !!f.restBack && todo(f) && !f.offDay,
    lines: ['오늘부터 다시예요. 첫날은 가볍게 할까요?', '잘 쉬고 오셨어요? 첫날이니 가볍게 할까요?', '쉬는 날이 끝났어요. 오늘은 가볍게 시작할까요?'],
    picks: [{ a: 'backLight', label: '가볍게 할게요' }, { a: 'backSame', label: '평소대로 할게요' }, { a: 'pause', label: '며칠 더 쉴게요' }] },
  { id: 'resting', tabs: ['home'], rank: 3, every: 3, when: (f) => !!f.resting && awake(f),
    lines: ['푹 쉬고 계세요? 루틴은 그대로 있어요.', '쉬는 중이시죠. 기록도 루틴도 그대로예요.', '편하게 쉬세요. 다시 시작하는 날 봐요.'] },
  { id: 'hurtOff', tabs: BOTH, rank: 5, every: 7, any: true, when: (f) => !!f.hurtDay?.off && todo(f), vars: hurtVars,
    lines: ['오늘 {d} 날이에요. 피해서 하고 있는 {j}{v} 좀 어때요?', '아프다고 하신 {j}{v} 오늘 어때요? {d} 날이라서요.', '{d} 하기 전에요. {j}{v} 이제 좀 괜찮아요?'],
    picks: [{ a: 'healed', label: '이제 괜찮아요' }, { a: 'still', label: '아직 아파요' }] },
  { id: 'hurtDay', tabs: BOTH, rank: 5, every: 3, any: true, when: (f) => !!f.hurtDay && !f.hurtDay.off && todo(f), vars: hurtVars,
    lines: ['오늘 {d} 날이에요. 지난번에 아프다고 하신 {j}{v} 어때요?', '{d} 시작 전에요. 아프다고 하셨던 {j}{v} 괜찮아요?', '지난번 {j} 아프다고 하셨죠. 오늘 {d} 해도 괜찮아요?'],
    picks: [{ a: 'healed', label: '이제 괜찮아요' }, { a: 'still', label: '아직 아파요', re: 'stillCare' }, { a: 'hurt', label: '빼 주세요', re: 'takeOut' }] },
  { id: 'heavyNext', tabs: BOTH, rank: 5, every: 3, any: true, when: (f) => !!f.heavy && todo(f) && !f.pain, vars: (f) => ({ ex: f.heavy?.ex ?? '', kg: f.heavy?.kg ?? 0 }),
    lines: ['지난번에 {ex} 버거우셨죠. {kg}kg 가볍게 해 볼까요?', '{ex} 무거웠다고 하셨죠. 오늘 {kg}kg 내려 볼까요?'],
    picks: [{ a: 'lighter', label: '가볍게 할게요' }, { a: 'asIs', label: '그대로 할게요' }] },
  { id: 'tried', tabs: ['home'], rank: 4, every: 3, any: true, when: (f) => f.done && !!f.tried && f.doneAgo < 4, vars: (f) => ({ ex: f.tried ?? '' }),
    lines: ['바꿔 드린 {ex}, 두 번 해 보니 할 만하세요?', '새로 넣은 {ex} 어떠셨어요? 할 만하세요?'],
    picks: [{ a: 'triedOk', label: '할 만해요' }, { a: 'triedNo', label: '안 맞아요' }, { a: 'hurt', label: '아파요' }] },
];
export const CARE_REPLIES: Record<string, Reply> = {
  // 적는 화면이 바로 열려서 보통은 나가지 않는다
  why: { lines: ['좋아요. 한 줄이면 돼요.'] },
  whyNo: { lines: ['알겠어요. 나중에 설정의 ‘코치가 기억하는 것’에서 적으셔도 돼요.'] },
  stillCare: { lines: ['알겠어요. 하다가 아프면 바로 멈추세요. 오래가면 진료를 받아 보세요.'], act: 'tune' },
  takeOut: { lines: ['알겠어요. 괜찮다고 하실 때까지 거기를 크게 쓰는 종목은 빼 볼게요.'], act: 'tune', plain: ['알겠어요. 오늘은 그 종목을 건너뛰세요. 오래가면 진료를 받아 보세요.'] },
  triedOk: { lines: ['좋아요. 그럼 앞으로도 이걸로 할게요.', '다행이에요. 루틴에 그대로 둘게요.'] },
  triedNo: { lines: ['알겠어요. 운동 탭의 편집에서 언제든 바꿀 수 있어요.'] },
  lighter: { lines: ['좋아요. 오늘은 그만큼 내려서 해요.'] },
  // 창을 열 수 없을 때만 나간다(이미 쉬는 중)
  pause: { lines: ['알겠어요. 편하게 쉬세요.'] },
  backLight: { lines: ['좋아요. 오늘은 천천히 시작해요.'] },
  backSame: { lines: ['좋아요. 하던 대로 시작해요.', '알겠어요. 오늘 운동은 그대로 둘게요.'] },
  asIs: { lines: ['좋아요. 버거우면 하다가 내려도 돼요.', '알겠어요. 지난번 무게 그대로 둘게요.'] },
};

// ─── 쉬어 가기 ─────────────────────────────────────────────────────────────

export const PAUSE_PICK = '며칠 쉴게요';
export const PAUSE_ASK = {
  title: '얼마나 쉬어 갈까요?', go: '쉬어 가기',
  /** 주 연속이 있을 때 · 없을 때 */
  run: '쉬는 동안 운동 알림은 꺼 두고, 주 연속 기록은 그대로 둘게요.', plain: '쉬는 동안 운동 알림은 꺼 둘게요.',
};
/** {d} 다시 시작하는 날 */
export const PAUSED = '다녀오세요. {d}에 다시 부를게요.';
/** 결석 알림을 꺼 둔 회원에게는 그날 부르지 않는다 */
export const PAUSED_OFF = '다녀오세요. {d}부터 다시 해요.';
export const EASED_BACK = '오늘만 가볍게 줄였어요';
/** 설정 › 알림 */
export const PAUSE_SET = {
  title: '며칠 쉬어 가기', sub: '운동 알림을 잠깐 꺼요. 주 연속 기록은 2주까지 그대로 둬요. 구독 알림은 그대로 와요.',
  on: '{d}까지 쉬는 중이에요', end: '지금 끝내기', ended: '쉬기를 끝냈어요',
};
/** 다시 시작하는 날 아침의 알림 */
export const BACK_NOTICE = { title: '오늘부터 다시예요', body: '첫날은 가볍게 해도 돼요. 루틴은 그대로 있어요.' };

// ─── 부르는 이름 ───────────────────────────────────────────────────────────
export const CALL_SET = {
  title: '코치가 부르는 이름', empty: '부르지 않기', like: '인사할 때 가끔 {name}님이라고 불러요.', none: '이름 없이 말해요.',
  bad: '글자로만 12자까지 적어 주세요. 숫자나 기호가 있으면 부르기 어려워요.',
};

// ─── 그때와 지금 ───────────────────────────────────────────────────────────
/** [기기에 있는 것이 첫 기록일 때, 아닐 때] */
export const THEN_LINE: Record<Then['kind'], readonly [string, string]> = {
  kg: ['{n}주 전 첫 {ex}{v} {a}kg이었어요. 오늘은 {b}kg이에요.', '{n}주 전 {ex}{v} {a}kg이었어요. 오늘은 {b}kg이에요.'],
  reps: ['{n}주 전 첫 {ex}{v} {a}번이었어요. 오늘은 {b}번이에요.', '{n}주 전 {ex}{v} {a}번이었어요. 오늘은 {b}번이에요.'],
  sec: ['{n}주 전 첫 {ex}{v} {a}초였어요. 오늘은 {b}초예요.', '{n}주 전 {ex}{v} {a}초였어요. 오늘은 {b}초예요.'],
};
