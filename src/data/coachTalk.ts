/**
 * 2D 코치의 일상 말(12/29 대표: "일상에서 발생할 수 잇는 모든 경우의 수에 대해 친구처럼 가끔 동기부여도 해주고 '상호작용' 키워드를 명심해. 이건 api없이 코드에 넣어두면 가능하잖여").
 * 상황 하나 = 언제(when) · 뭐라고(lines) · 회원이 고를 답(picks). 고르는 규칙은 utils/coachDaily.ts, 사실을 모으는 곳은 services/coachTalkNow.ts.
 *
 * 줄을 더할 때
 *  · 앱이 아는 사실만 말한다. 날씨 · 기분 · 직장 일은 모른다. 모르면 묻는다.
 *  · 친구처럼 편한 해요체, 두 문장까지. 놀리기 · 죄책감 · 몸매 평가 · 굶으라는 뜻 · 효과 약속 · 확인 못 한 숫자 · 줄표는 쓰지 않는다.
 *  · 운동하자고 부추기는 상황에는 push 를 단다. 아프거나 힘들다고 한 회원에게는 나오지 않는다.
 *  · 음식 이름을 글에 직접 적지 않는다(못 먹는 음식일 수 있다). 회원이 오늘 적은 것만 {food} 로 부른다(ate). 무엇을 먹었든 나무라거나 점수를 매기지 않는다. 먹는 이야기에는 food 를 단다. 먹는 일로 힘들어한 회원에게는 나오지 않는다.
 *  · 축하하는 말에는 cheer 를 단다. 하루에 하나만, 결제 이야기가 있는 날에는 쉰다.
 *  · 네 언어의 ui.json 에 같이 넣는다. {d} 운동 날 이름 · {ex} 종목 · {n} 수.
 */
import { pctSay, RUN_WEEKS, type PctTold } from '../utils/stageCheer';
import type { AskTab } from '../utils/coachBook';
import { CARE_REPLIES, CARE_TALKS, PAUSE_PICK, type CareAns, type CareFacts } from './careTalk';

/** 회원이 고른 답 — 기기에 적어 두고 다음 날 이어서 쓴다 */
export type Ans =
  | 'good' | 'tired' | 'busy' | 'go' | 'later' | 'easy' | 'hard' | 'hurt' | 'healed' | 'still'
  | 'slept' | 'badSleep' | 'out' | 'home' | 'unsure' | 'ate' | 'notYet' | 'noMeal' | 'lots' | 'some'
  | 'rough' | 'proud' | 'appOk' | 'stiff' | 'heavy' | 'oneMore' | 'weigh' | 'check' | 'rest' | 'noPower' | 'like' | 'am' | 'noon' | 'pm' | 'okay' | CareAns;

export type Holiday = 'newyear' | 'eve' | 'seol' | 'chuseok';
/** 앱이 실제로 아는 것만 */
export interface Facts extends CareFacts {
  /** 0~23 · 0=일 */
  hour: number; dow: number; holiday: Holiday | null;
  /** 가입하고 지난 날(가입한 날 0) */
  joined: number;
  /** 오늘 할 날 · 걸리는 시간(분) · 그날 종목 이름들 */
  day: string | null; mins: number; moves: readonly string[];
  /** 오늘 끝냈나 · 몇 시간 전 · 그 운동의 이름 · 계획의 절반도 못 했나 */
  done: boolean; doneAgo: number; doneName: string; partial: boolean;
  /** 저장된 운동 수(전부) · 마지막 운동 뒤 지난 날(없으면 null, 오늘 했으면 그 앞의 운동까지) · 어제 했나 */
  total: number; gap: number | null; didYesterday: boolean;
  /** 이번 주 루틴 운동 날 · 유산소까지 센 날(오늘 탭의 숫자) */
  week: number; weekAll: number; weekGoal: number; streak: number;
  /** 유산소까지 마지막으로 움직인 지 · 앱을 안 켠 지(모르면 null) */
  idle: number | null; away: number | null;
  /** 알림 설정에서 쉬는 날로 정한 요일 */
  offDay: boolean;
  /** 오늘 새 최고 기록 종목 · 세 번째 같은 기록인 오늘 종목 */
  pr: string | null; stuck: string | null;
  /** 오늘 적은 끼니 · 오늘 먹은 양과 목표 · 지난 7일 가운데 끼니를 적은 날 */
  slots: readonly string[]; /** 끼니마다 부를 음식 이름 하나(utils/ateName). 부르기 어색하면 없다 */ ate: Readonly<Record<string, string>>; kcal: number; kcalGoal: number; protein: number; proteinGoal: number; mealDays: number;
  /** 체중을 잰 지(일, 없으면 null) · 지난 2주 흐름이 목표와 같은 쪽인가 */
  weighed: number | null; trend: 'with' | 'against' | null;
  /** 체크인까지 남은 날(0 아래면 지났다) · 목표 몸까지 % */
  checkin: number | null; pct: number | null;
  /** 지금 아픈 곳으로 골라 둔 것이 있나 · 요 며칠 아프다 · 힘들다고 했나 */
  pain: boolean; soft: boolean;
  /** 음식 · 체중 이야기를 하지 않는다 */
  noFood: boolean;
  /** 코치에게 글을 쓸 수 있는 요금제 */
  canChat: boolean;
  /** 어제 고른 답들 · 좋아한다고 고른 종목 · 편하다고 고른 시간 */
  before: readonly Ans[]; like: string | null; when: 'am' | 'noon' | 'pm' | null;
  /** 한 주도 안 거르고 운동한 주 수 · 오늘이 만난 지 꼭 몇 달인 날이면 그 수(utils/stageCheer.ts) · 무료 기간을 쓰는 중인가 */
  run?: number; months?: number; trial?: boolean;
  /** 이 프로젝트의 진행률로 마지막에 말한 것 · 프로젝트를 시작한 지 며칠 */
  pctTold?: PctTold | null; pctDays?: number;
  /** 2027년 1월에만 : 새해 첫 주(1월 4~10일)인가 · 오늘 새 기록이 작년에 들던 무게를 넘었나 */
  y27?: { week1: boolean; overLast: boolean } | null;
  /** 진행률이 지난주보다 내려갔거나 체중이 너무 빠르게 빠진다 : 진행률로 칭찬하지 않는다 */
  pctHush?: boolean;
}

export type Act = 'light' | 'short' | 'healed' | 'tune' | 'start' | 'eat' | 'log' | 'diet' | 'weigh' | 'check' | 'coach';
export interface Pick { a: Ans; label: string; /** 이 상황에서만 다른 말로 받을 때 */ re?: string }
export interface Talk {
  id: string;
  tabs: readonly AskTab[];
  /** 큰 것이 먼저. 5 이어 가기 · 특별한 날, 4 방금 생긴 일, 3 사정, 2 물어보기, 1 인사 */
  rank: 1 | 2 | 3 | 4 | 5;
  /** 며칠 뒤에 다시 할 수 있나 */
  every: number;
  when: (f: Facts) => boolean;
  lines: readonly string[];
  /** 오늘 그 끼니에 적은 음식을 부르는 글({food}). 부를 이름이 있으면 이쪽이 먼저, 다 썼으면 lines */
  ate?: { slot: string; lines: readonly string[] };
  picks?: readonly Pick[];
  /** 고를 답이 오늘 종목 이름들 */
  pickMoves?: true;
  vars?: (f: Facts) => Record<string, string | number>;
  push?: true; food?: true;
  /** 축하하는 말. 결제 이야기가 있는 날과 이미 하나 축하한 날에는 나오지 않는다(utils/nudgeLedger.ts) */
  cheer?: true;
  /** 크게 축하하는 고비(절반 · 90%) : 색종이까지 */
  big?: true;
  /** 하루의 첫 인사가 아니어도 나온다(방금 생긴 일) */
  any?: true;
  /** 이 뒤에 옛 한마디를 붙여도 좋은 묶음(data/quotes.ts) */
  quote?: 'morning' | 'evening' | 'after' | 'monday' | 'weekend' | 'gap3' | 'busy' | 'back';
}

const am = (f: Facts) => f.hour >= 5 && f.hour < 11;
const noon = (f: Facts) => f.hour >= 11 && f.hour < 14;
const pm = (f: Facts) => f.hour >= 14 && f.hour < 18;
const eve = (f: Facts) => f.hour >= 18 && f.hour < 22;
const night = (f: Facts) => f.hour >= 22 || f.hour < 4;
const wake = (f: Facts) => !night(f);
/** 오늘 할 운동이 남았다 */
const todo = (f: Facts) => !!f.day && !f.done && wake(f);
/** 루틴도 유산소도 쉰 지 — 유산소만 하던 회원에게 며칠 만이라고 하지 않는다 */
const rested = (f: Facts, from: number, to: number) => f.gap !== null && f.gap >= from && f.gap < to && (f.idle ?? 0) >= f.gap;
const full = (f: Facts) => f.weekGoal > 0 && f.week >= f.weekGoal;
const dow = (f: Facts, ...d: number[]) => d.includes(f.dow);
const HOME = ['home'] as const;
const FEEL: readonly Pick[] = [{ a: 'good', label: '좋은 편이에요' }, { a: 'tired', label: '피곤해요' }, { a: 'busy', label: '오늘은 바빠요' }];
const GOING: readonly Pick[] = [{ a: 'go', label: '할래요' }, { a: 'tired', label: '피곤해요' }, { a: 'busy', label: '시간이 없어요' }];
const SOON: readonly Pick[] = [{ a: 'go', label: '할래요' }, { a: 'tired', label: '피곤해요' }, { a: 'later', label: '내일 할래요' }];
const PAIN: readonly Pick[] = [{ a: 'healed', label: '나아졌어요' }, { a: 'still', label: '아직 아파요' }];
const d = (f: Facts) => ({ d: f.day ?? '' });

const says = (f: Facts) => f.pctHush ? null : pctSay(f.pct, f.pctTold, f.pctDays ?? 0);
const PCT = { cheer: true, food: true, tabs: ['home', 'my'], rank: 4, vars: (f: Facts) => ({ n: f.pct ?? 0, m: Math.floor((f.pct ?? 0) / 10) * 10 + 10, r: 100 - (f.pct ?? 0) }) } as const;
const pctAt = (n: number, line: string, big?: true): Talk => ({
  ...PCT, id: `pct${n}`, every: 14, lines: [line], ...(big ? { big } : {}),
  when: (f) => { const x = says(f); return !!x && 'at' in x && x.at === n && f.joined > 7 && wake(f); },
});
const pctUp = (id: string, first: boolean, lines: readonly string[]): Talk => ({
  ...PCT, id, every: 14, lines, vars: (f) => { const x = says(f); return { ...PCT.vars(f), u: x && 'up' in x ? x.up : 0 }; },
  when: (f) => { const x = says(f); return !!x && 'up' in x && x.first === first && wake(f); },
});
const HALF = pctAt(50, '목표 몸까지 {n}%, 절반을 채우셨어요. 전부 직접 해내신 거예요.', true);
const PCTS: readonly Talk[] = [
  // 시작한 이유를 적어 둔 회원에게는 절반 온 날 그 말을 돌려준다(12/30 케어 ⑦)
  { ...HALF, id: 'pct50why', lines: ['목표 몸까지 {n}% 왔어요. “{said}”라고 적으셨죠. 남은 절반도 같이 가요.'], when: (f) => !!f.why && HALF.when(f), vars: (f) => ({ ...PCT.vars(f), said: f.why ?? '' }) },
  pctAt(10, '첫 10%가 제일 어려워요. 넘으셨어요.'),
  pctAt(20, '목표 몸까지 {n}% 왔어요. 방향 잘 잡으셨어요.'),
  pctAt(30, '{n}%예요. 10%를 벌써 세 번 넘으셨어요.'),
  pctAt(40, '목표 몸까지 {n}% 왔어요. 절반이 가까워졌어요.'),
  HALF,
  pctAt(60, '{n}% 왔어요. 이제 온 길이 남은 길보다 길어요.'),
  pctAt(70, '목표 몸까지 {n}% 왔어요. 처음보다 훨씬 가까워졌어요.'),
  pctAt(80, '{n}%예요. 이제 {r}%만 남았어요.'),
  pctAt(90, '{n}%까지 해내셨어요. 목표 몸이 바로 앞이에요. 정말 대단하세요.', true),
  pctUp('pctUp', false, ['지난번보다 {u}% 더 왔어요. 다음은 {m}%예요.', '그사이 {u}% 더 오셨어요. 지금 {n}%예요.', '{n}%까지 왔어요. 지난번보다 {u}% 올랐어요.']),
  pctUp('pctFirst', true, ['시작한 날보다 {u}% 왔어요. 다음은 {m}%예요.']),
];

export const TALKS: readonly Talk[] = [
  // ─── 특별한 날 ───
  { id: 'newyear', tabs: HOME, rank: 5, every: 300, when: (f) => f.holiday === 'newyear' && wake(f),
    lines: ['새해 복 많이 받으세요. 올해 같이 잘해 봐요.', '새해 첫날이네요. 올해도 하나씩 천천히 해요.', '새해가 밝았어요. 올 한 해도 건강하세요.'] },
  { id: 'eve', tabs: HOME, rank: 5, every: 300, when: (f) => f.holiday === 'eve' && wake(f),
    lines: ['올해 마지막 날이에요. 한 해 동안 고생 많으셨어요.', '오늘이 올해의 끝이네요. 내년에도 이어서 해요.'] },
  { id: 'seol', tabs: HOME, rank: 5, every: 2, when: (f) => f.holiday === 'seol' && wake(f),
    lines: ['설 잘 보내고 계세요? 오늘은 편하게 쉬세요.', '새해 복 많이 받으세요. 운동은 연휴 끝나고 이어도 돼요.', '설 연휴네요. 푹 쉬는 것도 계획이에요.'] },
  { id: 'chuseok', tabs: HOME, rank: 5, every: 2, when: (f) => f.holiday === 'chuseok' && wake(f),
    lines: ['추석 잘 보내고 계세요? 오늘은 편하게 쉬세요.', '추석 연휴네요. 푹 쉬는 것도 계획이에요.', '즐거운 추석이에요. 운동은 연휴 끝나고 이어도 돼요.'] },
  { id: 'day100', cheer: true, tabs: HOME, rank: 5, every: 300, when: (f) => f.joined === 100 && wake(f),
    lines: ['저랑 만난 지 100일째예요. 여기까지 같이 와 주셔서 고마워요.'] },
  { id: 'year1', cheer: true, tabs: HOME, rank: 5, every: 300, when: (f) => f.joined === 365 && wake(f),
    lines: ['저랑 만난 지 1년이 됐어요. 앞으로도 같이 해요.'] },

  // ─── 어제 하신 말을 이어서 ───
  { id: 'yHurt', tabs: ['home', 'plan'], rank: 5, every: 1, when: (f) => (f.before.includes('hurt') || f.before.includes('still')) && wake(f),
    lines: ['어제 아프다고 하신 데는 좀 어때요?', '아프다고 하신 곳, 오늘은 괜찮으세요?', '몸은 좀 어때요? 어제 아프다고 하셔서요.'], picks: PAIN },
  { id: 'yTired', tabs: HOME, rank: 5, every: 1, when: (f) => f.before.includes('tired') && wake(f) && !f.done,
    lines: ['어제 피곤하다고 하셨는데 오늘은 어때요?', '어제보다 몸은 좀 가벼우세요?', '좀 쉬셨어요? 어제 피곤하다고 하셨잖아요.', '피곤한 건 좀 풀렸어요?'], picks: [{ a: 'good', label: '괜찮아졌어요' }, { a: 'tired', label: '아직 피곤해요', re: 'tiredAgain' }] },
  { id: 'yRough', tabs: HOME, rank: 5, every: 1, when: (f) => f.before.includes('rough') && wake(f),
    lines: ['어제 힘들다고 하셨는데 오늘은 좀 어때요?', '오늘은 어제보다 좀 나으세요?'], picks: [{ a: 'good', label: '좀 나아요' }, { a: 'rough', label: '아직 힘들어요' }] },
  { id: 'yBusy', tabs: HOME, rank: 5, every: 2, push: true, when: (f) => f.before.includes('busy') && todo(f),
    lines: ['어제는 바쁘셨죠. 오늘은 시간이 좀 나요?', '어제 시간이 없다고 하셨는데 오늘은 어때요?', '오늘은 어제보다 여유가 있어요?'], picks: [{ a: 'go', label: '오늘은 돼요' }, { a: 'busy', label: '오늘도 바빠요' }] },
  { id: 'yOut', tabs: ['home', 'diet'], rank: 5, every: 1, food: true, when: (f) => f.before.includes('out') && wake(f),
    lines: ['어제 저녁 자리는 잘 다녀오셨어요?', '어제 밖에서 드신다고 했죠. 맛있게 드셨어요?', '어제 저녁은 어떠셨어요?'], picks: [{ a: 'lots', label: '많이 먹었어요' }, { a: 'some', label: '적당히 먹었어요' }] },
  { id: 'yStiff', tabs: ['home', 'plan'], rank: 5, every: 1, when: (f) => f.before.includes('stiff') && wake(f),
    lines: ['어제 뻐근하다고 하셨는데 좀 풀렸어요?', '뻐근한 데는 좀 나아졌어요?'], picks: [{ a: 'good', label: '풀렸어요' }, { a: 'stiff', label: '아직 뻐근해요' }, { a: 'hurt', label: '아파요' }] },
  { id: 'ySleep', tabs: HOME, rank: 5, every: 1, when: (f) => f.before.includes('badSleep') && am(f),
    lines: ['어제 잠을 설쳤다고 하셨는데 간밤엔 어땠어요?', '오늘은 좀 주무셨어요?', '간밤에는 푹 주무셨어요?'], picks: [{ a: 'slept', label: '잘 잤어요' }, { a: 'badSleep', label: '또 설쳤어요', re: 'badSleepAgain' }] },
  { id: 'yHard', tabs: ['home', 'plan'], rank: 5, every: 3, when: (f) => f.before.includes('hard') && wake(f) && !f.done,
    lines: ['어제 운동 힘드셨죠. 오늘 몸은 어때요?', '어제 운동이 힘들었다고 하셨는데, 몸은 괜찮아요?', '어제 고생 많으셨어요. 뻐근한 데는 없어요?'], picks: [{ a: 'good', label: '거뜬해요' }, { a: 'stiff', label: '뻐근해요' }, { a: 'hurt', label: '아파요' }] },
  { id: 'yLater', tabs: HOME, rank: 5, every: 2, push: true, when: (f) => f.before.includes('later') && todo(f) && !f.offDay,
    lines: ['어제 내일 하자고 하셨죠. 오늘 {d} 해 볼까요?', '오늘 하자고 하셨던 {d}, 지금 어때요?', '{d}, 오늘 하기로 하셨죠. 해 볼까요?'], picks: GOING, vars: d },

  // ─── 새해 2027 (12/29 대표 승인). 2월이면 저절로 빠진다 ───
  { id: 'y27Week', cheer: true, tabs: HOME, rank: 5, every: 300, any: true, when: (f) => !!f.y27?.week1 && f.done && f.weekGoal > 1 && f.week === f.weekGoal && f.doneAgo < 6,
    lines: ['2027년 첫 주를 지켰어요. 이런 주가 쉰한 번 남았어요.'] },
  { id: 'y27Pr', cheer: true, tabs: HOME, rank: 5, every: 7, any: true, when: (f) => !!f.y27?.overLast && f.done && !!f.pr && f.doneAgo < 4,
    lines: ['{ex} 새 기록이에요. 작년의 나는 못 들던 무게예요.'], vars: (f) => ({ ex: f.pr ?? '' }), picks: [{ a: 'proud', label: '뿌듯해요' }, { a: 'hard', label: '힘들었어요' }] },
  // 하루 빠진 다음 날. 빠졌다고 말하지 않는다
  { id: 'y27Gap', tabs: HOME, rank: 3, every: 6, push: true, when: (f) => !!f.y27 && rested(f, 2, 3) && todo(f) && !full(f) && !f.offDay && !f.soft,
    lines: ['칸은 그대로 있어요. 오늘 이어서 채워요.'], picks: GOING },

  // ─── 방금 생긴 일 ───
  { id: 'doneFirst', cheer: true, tabs: HOME, rank: 4, every: 300, any: true, when: (f) => f.done && f.total === 1 && f.doneAgo < 6,
    lines: ['첫 운동을 끝내셨네요. 해 보니 어떠셨어요?'], picks: [{ a: 'easy', label: '할 만했어요' }, { a: 'hard', label: '힘들었어요' }, { a: 'hurt', label: '아픈 데가 있어요' }] },
  { id: 'donePartial', tabs: HOME, rank: 4, every: 3, any: true, when: (f) => f.done && f.partial && f.doneAgo < 4,
    lines: ['하신 만큼 그대로 남겨 뒀어요. 오늘은 좀 어려우셨어요?', '여기까지 한 것도 운동이에요. 오늘은 어떠셨어요?', '오늘은 짧게 하셨네요. 몸은 괜찮으세요?'],
    picks: [{ a: 'busy', label: '시간이 없었어요', re: 'cutBusy' }, { a: 'noPower', label: '힘이 없었어요' }, { a: 'hurt', label: '아팠어요' }] },
  { id: 'doneMile', cheer: true, tabs: HOME, rank: 4, every: 5, any: true, when: (f) => f.done && f.doneAgo < 6 && [10, 30, 50, 100, 150, 200, 300, 365, 500].includes(f.total),
    lines: ['오늘로 {n}번째 운동이에요. 꾸준히 쌓으셨네요.', '벌써 {n}번째예요. 이만큼 오신 거 대단해요.'], vars: (f) => ({ n: f.total }) },
  { id: 'donePr', cheer: true, tabs: HOME, rank: 4, every: 3, any: true, when: (f) => f.done && !!f.pr && f.total > 3 && f.doneAgo < 4,
    lines: ['{ex} 새 기록이에요. 오늘 정말 잘하셨어요.', '오늘 {ex}에서 최고 기록 나왔어요. 기분 어떠세요?', '{ex}, 지금까지 중에 제일 잘하셨어요.', '{ex} 기록이 또 올랐네요. 뿌듯하시겠어요.'], vars: (f) => ({ ex: f.pr ?? '' }), picks: [{ a: 'proud', label: '뿌듯해요' }, { a: 'hard', label: '힘들었어요' }] },
  { id: 'doneBack', tabs: HOME, rank: 4, every: 7, any: true, when: (f) => f.done && rested(f, 5, 9999) && f.doneAgo < 4,
    lines: ['오랜만에 하셨네요. 할 만하셨어요?', '다시 시작하셨네요. 오늘 어떠셨어요?', '쉬다가 다시 하는 게 쉽지 않은데 해내셨네요. 몸은 어때요?'], picks: [{ a: 'easy', label: '할 만했어요' }, { a: 'hard', label: '힘들었어요' }, { a: 'hurt', label: '아픈 데가 있어요' }] },
  // 그 주의 첫 운동을 끝낸 날에 한 번. 주 계획을 채운 날의 축하(doneWeek)와 겹치지 않는다.
  // 토요일에 시작한 사람은 나흘째 화요일에 달력으로 '2주'가 된다 : 온 지 한 주가 안 됐으면 말하지 않는다(12/30)
  { id: 'doneRun', cheer: true, tabs: HOME, rank: 4, every: 10, any: true, when: (f) => f.done && f.doneAgo < 6 && f.week === 1 && f.joined >= 7 && RUN_WEEKS.includes(f.run ?? 0),
    lines: ['{n}주 연속으로 운동하셨어요. 한 주도 안 거르셨네요.'], vars: (f) => ({ n: f.run ?? 0 }) },
  { id: 'doneWeek', cheer: true, tabs: HOME, rank: 4, every: 5, any: true, quote: 'after', when: (f) => f.done && f.weekGoal > 0 && f.week === f.weekGoal && f.doneAgo < 6,
    lines: ['이번 주 {n}번을 다 채우셨어요. 이제 마음 편히 쉬어도 돼요.', '이번 주 계획, 오늘로 끝이에요. 수고하셨어요.', '이번 주 {n}번 완료예요. 정말 수고하셨어요.', '계획한 만큼 다 하셨어요. 남은 날은 쉬어도 좋아요.'], vars: (f) => ({ n: f.weekGoal }) },
  { id: 'done', tabs: HOME, rank: 4, every: 2, any: true, when: (f) => f.done && f.doneAgo < 4,
    lines: ['{d} 끝내셨네요. 오늘은 어떠셨어요?', '수고하셨어요. 오늘 운동 어땠어요?', '오늘도 해내셨네요. 몸은 좀 어때요?', '{d} 하느라 고생하셨어요. 할 만했어요?', '오늘 운동 끝. 어떠셨는지 궁금해요.', '잘하셨어요. 오늘은 할 만했어요?'],
    vars: (f) => ({ d: f.doneName }), picks: [{ a: 'easy', label: '할 만했어요' }, { a: 'hard', label: '힘들었어요' }, { a: 'hurt', label: '아픈 데가 있어요' }] },
  { id: 'doneSay', tabs: HOME, rank: 4, every: 3, any: true, quote: 'after', when: (f) => f.done && f.doneAgo < 4,
    lines: ['수고하셨어요. 물 한 잔 드시고 쉬세요.', '오늘 할 일 하나 끝내셨네요. 푹 쉬세요.', '{d} 끝. 남은 하루는 편하게 보내세요.', '오늘도 하셨네요. 이제 편하게 쉬세요.', '잘하셨어요. 다음은 언제든 이어서 하면 돼요.'], vars: (f) => ({ d: f.doneName }) },
  { id: 'checkin', tabs: ['home', 'my'], rank: 4, every: 4, when: (f) => f.checkin !== null && f.checkin <= 0 && wake(f),
    lines: ['4주 체크인 할 때예요. 체중만 적으면 계획을 다시 봐 드려요.', '체크인할 때가 됐어요. 체중만 적으면 끝나요.', '4주가 지났네요. 얼마나 왔는지 같이 볼까요?'], picks: [{ a: 'check', label: '할게요' }, { a: 'okay', label: '다음에요', re: 'fine' }], food: true },
  { id: 'months', cheer: true, tabs: HOME, rank: 5, every: 20, when: (f) => !!f.months && f.months !== 12 && f.total > 0 && (f.idle ?? 99) <= 14 && wake(f),
    lines: ['저랑 만난 지 {n}개월이에요. 이번 달도 옆에서 같이할게요.'], vars: (f) => ({ n: f.months ?? 0 }) },
  // 목표 몸까지 10%마다 한 번, 그 사이에는 두 주에 한 번까지(utils/stageCheer.ts pctSay). 내려갔거나 그대로면 아무 말도 하지 않는다
  ...PCTS,

  // ─── 처음 며칠 ───
  { id: 'new2', tabs: HOME, rank: 3, every: 300, when: (f) => f.joined === 1 && f.total > 0 && wake(f),
    lines: ['둘째 날이네요. 오늘도 와 주셔서 고마워요.'] },
  { id: 'newTell', tabs: HOME, rank: 3, every: 300, when: (f) => f.joined >= 2 && f.joined <= 9 && f.canChat && wake(f), food: true,
    lines: ['먹은 걸 저한테 글로 적어 주셔도 돼요. 식단에 담을지 제가 여쭤볼게요.'] },
  { id: 'newMove', tabs: ['plan', 'home'], rank: 3, every: 300, when: (f) => f.joined >= 3 && f.joined <= 12 && f.canChat && wake(f),
    lines: ['하기 싫은 종목이 있으면 저한테 말해 주세요. 다른 걸로 바꿔 드릴게요.'] },
  // 무료 기간을 쓰는 사람에게는 일주일째 물음(CoachMoment)이 같은 것을 묻는다. 두 번 묻지 않는다
  { id: 'newWeek', tabs: HOME, rank: 3, every: 300, when: (f) => f.joined === 7 && !f.trial && wake(f),
    lines: ['저랑 만난 지 일주일이에요. 앱은 쓸 만하세요?'], picks: [{ a: 'appOk', label: '쓸 만해요', re: 'appGood' }, { a: 'okay', label: '어려워요', re: 'appHard' }] },

  // ─── 사정 ───
  { id: 'gap3', tabs: HOME, rank: 3, every: 2, push: true, quote: 'gap3', when: (f) => rested(f, 3, 7) && todo(f) && !full(f) && !f.offDay,
    lines: ['{n}일 만이네요. 오늘은 {d}부터 이어서 할까요?', '{n}일 만이에요. 오늘 {d} 해 볼까요?', '다음은 {d} 차례예요. 오늘 이어서 해 볼까요?', '며칠 쉬었으니 첫 종목만 해 봐도 좋아요. 어때요?', '오늘은 {d} 어때요? 천천히 해도 돼요.'], vars: (f) => ({ n: f.gap ?? 0, d: f.day ?? '' }), picks: GOING },
  { id: 'gap7', tabs: HOME, rank: 3, every: 3, push: true, quote: 'back', when: (f) => rested(f, 7, 21) && (f.away ?? 0) >= 5 && todo(f),
    lines: ['오랜만이에요. 오늘 가볍게 해 볼까요?', '{n}일 만이네요. 몸만 풀어도 충분해요. 해 볼까요?', '돌아오셨네요. 하던 데서 그대로 이어 갈까요?', '다시 봐서 반가워요. 오늘은 첫 종목만 어때요?'], vars: (f) => ({ n: f.gap ?? 0 }), picks: GOING },
  { id: 'gap21', tabs: HOME, rank: 3, every: 5, when: (f) => rested(f, 21, 9999) && !f.shook && (f.away ?? 0) >= 14 && wake(f) && !f.done,
    lines: ['정말 오랜만이에요. 다시 천천히 해 볼까요?', '다시 와 주셨네요. 처음부터 천천히 해도 돼요.', '반가워요. 오늘은 둘러보기만 해도 괜찮아요.'], picks: [{ a: 'go', label: '다시 해 볼래요' }, { a: 'rest', label: '오늘은 쉴래요' }, { a: 'okay', label: '구경만 할게요', re: 'fine' }] },
  // 앱은 켜고 있었으니 '돌아오셨네요' 라고 하지 않는다
  { id: 'gapHere', tabs: HOME, rank: 3, every: 5, push: true, when: (f) => rested(f, 7, 9999) && (f.away ?? 0) < 5 && todo(f) && !f.offDay,
    lines: ['지난 운동 뒤로 {n}일 됐네요. 오늘 가볍게 해 볼까요?', '오늘은 첫 종목 하나만 해 볼까요? 천천히 해도 돼요.', '몸만 가볍게 풀어 볼까요? 짧아도 괜찮아요.'], vars: (f) => ({ n: f.gap ?? 0 }), picks: SOON },
  { id: 'noStart', tabs: HOME, rank: 3, every: 2, push: true, when: (f) => f.total === 0 && f.joined >= 1 && todo(f),
    lines: ['첫 운동은 짧아도 돼요. 오늘 한 종목만 해 볼까요?', '아직 첫 기록 전이네요. 오늘 어때요?', '시작이 제일 막막하죠. 제가 옆에서 하나씩 알려 드릴게요.', '처음엔 무게 말고 자세만 봐도 충분해요. 해 볼까요?'], picks: SOON },
  { id: 'restDay', tabs: HOME, rank: 3, every: 2, when: (f) => f.offDay && !f.done && wake(f),
    lines: ['오늘은 쉬는 날이네요. 푹 쉬세요.', '쉬는 날이에요. 산책 정도면 충분해요.', '오늘은 쉬기로 한 날이죠. 잘 쉬는 것도 실력이에요.', '쉬는 날 잘 보내고 계세요?'] },
  { id: 'weekFull', cheer: true, tabs: HOME, rank: 3, every: 2, when: (f) => full(f) && !f.done && wake(f),
    lines: ['이번 주 {n}번은 이미 채우셨어요. 오늘은 쉬어도 돼요.', '이번 주 할 만큼 하셨어요. 편하게 보내세요.', '계획은 다 지키셨네요. 더 하고 싶으시면 하셔도 돼요.'], vars: (f) => ({ n: f.weekGoal }) },
  { id: 'weekOne', tabs: HOME, rank: 3, every: 6, push: true, when: (f) => todo(f) && f.weekGoal > 1 && f.week === f.weekGoal - 1 && f.weekAll === f.week && !f.offDay,
    lines: ['한 번만 더 하면 이번 주 계획을 다 채워요.', '이번 주 마지막 한 번이 남았어요. {d} 차례예요.', '이번 주 {n}번 하셨어요. 딱 하나 남았네요.'], vars: (f) => ({ d: f.day ?? '', n: f.week }), picks: GOING },
  { id: 'yDid', tabs: HOME, rank: 3, every: 6, when: (f) => f.didYesterday && !f.before.length && !f.done && wake(f),
    lines: ['어제 운동하셨죠. 오늘 몸은 어때요?', '어제 운동하고 뻐근한 데는 없으세요?', '어제 고생하셨어요. 몸은 좀 어때요?'], picks: [{ a: 'good', label: '거뜬해요' }, { a: 'stiff', label: '뻐근해요' }, { a: 'hurt', label: '아파요' }] },
  { id: 'streak', cheer: true, tabs: HOME, rank: 3, every: 5, when: (f) => f.streak >= 3 && !f.done && wake(f),
    lines: ['{n}일 연속이네요. 오늘 몸은 어때요?', '요즘 매일 하시네요. 몸은 괜찮으세요?', '{n}일째 이어 오셨어요. 힘들면 하루 쉬어도 돼요. 어떠세요?'], vars: (f) => ({ n: f.streak }), picks: [{ a: 'good', label: '거뜬해요' }, { a: 'tired', label: '좀 지쳐요' }, { a: 'hurt', label: '아픈 데가 있어요' }] },
  { id: 'painOn', tabs: ['plan', 'home'], rank: 3, every: 7, when: (f) => f.pain && !f.done && wake(f),
    lines: ['아픈 곳은 좀 어때요? 지금은 피해서 짜 드리고 있어요.', '아프다고 하신 곳, 아직 그대로예요?', '아픈 곳은 피해서 하고 있어요. 이제 좀 괜찮아요?'], picks: PAIN },
  { id: 'stuck', tabs: ['plan'], rank: 3, every: 10, push: true, any: true, when: (f) => !!f.stuck && todo(f) && !f.pain,
    lines: ['{ex} 기록이 세 번째 그대로예요. 하실 때 어떠세요?', '{ex}, 지난 세 번이 똑같네요. 좀 버거우세요?'], vars: (f) => ({ ex: f.stuck ?? '' }), picks: [{ a: 'heavy', label: '버거워요' }, { a: 'oneMore', label: '할 만해요' }] },
  { id: 'liked', tabs: ['plan', 'home'], rank: 3, every: 8, push: true, when: (f) => !!f.like && todo(f) && !full(f) && f.moves.includes(f.like),
    lines: ['오늘은 좋아하시는 {ex} 있는 날이에요.', '{ex} 하는 날이 왔어요. 좋아한다고 하셨잖아요.'], vars: (f) => ({ ex: f.like ?? '' }) },
  { id: 'yourTime', tabs: HOME, rank: 3, every: 4, push: true, when: (f) => todo(f) && !full(f) && !f.offDay && ((f.when === 'am' && am(f)) || (f.when === 'noon' && noon(f)) || (f.when === 'pm' && f.hour >= 17 && f.hour < 21)),
    lines: ['편하다고 하신 시간이에요. 오늘은 {d} 차례예요.', '슬슬 운동할 시간이네요. {d} 준비됐어요.', '이 시간이 좋다고 하셨죠. {d}, 지금 어때요?'], vars: d, picks: SOON },
  { id: 'weighAsk', tabs: ['home', 'my'], rank: 3, every: 6, food: true, when: (f) => am(f) && f.weighed !== null && f.weighed >= 7,
    lines: ['체중 적은 지 {n}일 됐어요. 오늘 아침에 한번 재 볼까요?', '일주일에 한 번이면 충분해요. 오늘 체중 적어 둘까요?', '아침이니 체중 한번 적어 둘까요? 숫자는 그냥 기록이에요.'], vars: (f) => ({ n: f.weighed ?? 0 }), picks: [{ a: 'weigh', label: '적을게요' }, { a: 'okay', label: '다음에요', re: 'fine' }] },
  { id: 'trendWith', tabs: ['my', 'home'], rank: 3, every: 14, food: true, when: (f) => f.trend === 'with' && wake(f),
    lines: ['지난 2주 체중이 계획한 쪽으로 가고 있어요. 지금처럼만 하면 돼요.', '체중이 계획대로 움직이고 있어요. 잘하고 계세요.'] },
  { id: 'trendAgainst', tabs: ['my'], rank: 3, every: 14, food: true, when: (f) => f.trend === 'against' && wake(f),
    lines: ['지난 2주 체중이 계획과 조금 다르게 움직였어요. 다음 체크인에서 같이 맞춰 봐요.', '체중이 계획과 조금 다르게 가고 있어요. 그럴 때도 있으니 천천히 봐요.'] },
  { id: 'proteinLeft', tabs: ['diet', 'home'], rank: 3, every: 3, food: true, any: true, when: (f) => f.hour >= 17 && f.hour < 21 && f.slots.length >= 2 && !f.slots.includes('저녁') && f.proteinGoal > 0 && f.protein < f.proteinGoal * 0.6, // i18n-skip
    ate: { slot: '점심', lines: ['점심은 {food} 드셨네요. 단백질이 {n}g 남았는데, 저녁은 어디서 드세요?'] }, // i18n-skip
    lines: ['오늘 단백질이 {n}g 남았어요. 저녁은 어디서 드세요?', '오늘 단백질이 아직 좀 남았어요. 저녁은 어디서 드세요?'], vars: (f) => ({ n: Math.round(f.proteinGoal - f.protein) }), picks: [{ a: 'home', label: '집에서요', re: 'proteinHome' }, { a: 'out', label: '밖에서요', re: 'proteinOut' }, { a: 'unsure', label: '아직 몰라요', re: 'proteinUnsure' }] },
  { id: 'fullDay', tabs: ['diet'], rank: 3, every: 4, food: true, any: true, when: (f) => f.hour >= 18 && f.kcalGoal > 0 && f.kcal > f.kcalGoal * 1.15,
    lines: ['오늘은 든든하게 드셨네요. 내일은 평소대로 드시면 돼요.', '많이 드신 날도 있죠. 내일 굶지 말고 평소처럼 드세요.', '하루쯤 많이 드셔도 괜찮아요. 편하게 쉬세요.'] },
  { id: 'little', tabs: ['diet'], rank: 3, every: 6, food: true, any: true, when: (f) => f.hour >= 19 && f.kcalGoal > 0 && f.kcal < f.kcalGoal * 0.6 && ['아침', '점심', '저녁'].every((x) => f.slots.includes(x)), // i18n-skip
    lines: ['오늘은 좀 적게 드셨네요. 출출하면 더 드셔도 돼요.', '적힌 양이 좀 적어요. 빠뜨린 게 있으면 더 적어 두세요.'] },
  { id: 'proteinFull', tabs: ['diet'], rank: 3, every: 8, food: true, any: true, when: (f) => f.proteinGoal > 0 && f.protein >= f.proteinGoal && f.kcal <= f.kcalGoal * 1.15,
    lines: ['오늘 단백질은 다 채우셨어요. 남은 끼니는 편하게 드세요.', '단백질 목표를 채우셨네요. 잘 챙겨 드셨어요.'] },
  { id: 'mealWeek', tabs: ['diet'], rank: 3, every: 14, food: true, when: (f) => f.mealDays >= 5 && wake(f),
    lines: ['지난 일주일 중 {n}일이나 식단을 적으셨어요. 꼼꼼하시네요.', '식단을 {n}일 적으셨네요. 이만큼이면 흐름이 보여요.'], vars: (f) => ({ n: f.mealDays }) },
  { id: 'threeMeals', tabs: ['diet'], rank: 3, every: 5, food: true, any: true, when: (f) => f.hour >= 17 && f.kcal >= f.kcalGoal * 0.6 && ['아침', '점심', '저녁'].every((x) => f.slots.includes(x)), // i18n-skip
    ate: { slot: '저녁', lines: ['저녁은 {food} 드셨네요. 오늘 세 끼 다 적으셨어요.'] }, // i18n-skip
    lines: ['오늘 세 끼 다 적으셨네요. 이 기록이 나중에 큰 도움이 돼요.', '하루치 식단이 다 찼어요. 잘 챙기셨네요.'] },

  // ─── 끼니때 ───
  { id: 'breakfast', tabs: ['diet', 'home'], rank: 2, every: 4, food: true, any: true, when: (f) => f.hour >= 7 && f.hour < 11 && !f.slots.includes('아침'), // i18n-skip
    lines: ['아침은 드셨어요?', '아침 챙겨 드셨어요?', '오늘 아침은 어떻게 하셨어요?'], picks: [{ a: 'ate', label: '먹었어요' }, { a: 'notYet', label: '아직이에요' }, { a: 'noMeal', label: '원래 안 먹어요' }] },
  { id: 'lunch', tabs: ['diet', 'home'], rank: 2, every: 3, food: true, any: true, when: (f) => f.hour >= 12 && f.hour < 15 && !f.slots.includes('점심'), // i18n-skip
    ate: { slot: '아침', lines: ['아침은 {food} 드셨네요. 점심은 드셨어요?', '아침에 {food} 드셨죠. 점심도 챙겨 드셨어요?'] }, // i18n-skip
    lines: ['점심은 드셨어요?', '점심 맛있게 드셨어요?', '점심시간이네요. 식사는 하셨어요?', '점심은 챙겨 드셨어요?'], picks: [{ a: 'ate', label: '먹었어요' }, { a: 'notYet', label: '아직이에요' }] },
  { id: 'lunchHad', tabs: ['home', 'diet'], rank: 2, every: 5, food: true, any: true, when: (f) => f.hour >= 12 && f.hour < 16 && !!f.ate.점심, // i18n-skip
    lines: [], ate: { slot: '점심', lines: ['점심은 {food} 드셨네요. 남은 하루도 힘내세요.', '점심에 {food} 드셨군요. 남은 하루도 편하게 보내세요.', '점심으로 {food} 드셨네요. 물 한 잔 드시고 이어 가세요.'] } }, // i18n-skip
  { id: 'dinnerPlan', tabs: ['home', 'diet'], rank: 2, every: 4, food: true, any: true, when: (f) => f.hour >= 16 && f.hour < 19 && !f.slots.includes('저녁'), // i18n-skip
    ate: { slot: '점심', lines: ['점심은 {food} 드셨네요. 저녁은 어디서 드세요?', '점심에 {food} 드셨죠. 저녁은 어떻게 하실 거예요?'] }, // i18n-skip
    lines: ['오늘 저녁은 어디서 드세요?', '저녁은 어떻게 하실 거예요?', '오늘 저녁 약속 있으세요?'], picks: [{ a: 'home', label: '집에서 먹어요' }, { a: 'out', label: '밖에서 먹어요' }, { a: 'unsure', label: '아직 몰라요' }] },
  { id: 'dinner', tabs: ['diet'], rank: 2, every: 3, food: true, any: true, when: (f) => f.hour >= 19 && f.hour < 22 && !f.slots.includes('저녁'), // i18n-skip
    ate: { slot: '점심', lines: ['점심은 {food} 드셨네요. 저녁은 드셨어요?', '점심에 {food} 드셨죠. 저녁도 챙겨 드셨어요?'] }, // i18n-skip
    lines: ['저녁은 드셨어요?', '저녁 맛있게 드셨어요?', '오늘 저녁은 챙겨 드셨어요?'], picks: [{ a: 'ate', label: '먹었어요' }, { a: 'notYet', label: '아직이에요' }] },

  // ─── 물어보기 ───
  // 한 주 계획을 다 채운 사람에게는 운동하자고 하지 않는다(!full) : '이제 쉬어도 돼요' 다음 날 '지금 시작할까요?'가 나왔다(12/30)
  { id: 'ready', tabs: ['plan'], rank: 2, every: 4, push: true, any: true, when: (f) => todo(f) && !full(f) && !f.offDay && f.total > 0,
    lines: ['오늘은 {d}, {n}분쯤 걸려요. 바로 해 볼까요?', '{d} 준비됐어요. 지금 해 볼까요?', '오늘 {d}, 할 만하시겠어요?', '{d} 차례예요. 지금 시작할까요?'], vars: (f) => ({ d: f.day ?? '', n: f.mins }), picks: GOING },
  { id: 'feel', tabs: HOME, rank: 2, every: 3, when: (f) => todo(f) && !f.offDay && f.total > 0,
    lines: ['오늘 컨디션은 어때요?', '오늘 몸은 좀 어떠세요?', '오늘 하루 어때요?', '몸 상태는 괜찮으세요?', '오늘은 힘이 좀 나요?', '요즘 컨디션 괜찮아요?'], picks: [...FEEL, { a: 'pause', label: PAUSE_PICK }] },
  { id: 'sleep', tabs: HOME, rank: 2, every: 6, when: (f) => am(f),
    lines: ['잘 주무셨어요?', '간밤에 푹 주무셨어요?', '좋은 아침이에요. 잠은 잘 주무셨어요?'], picks: [{ a: 'slept', label: '잘 잤어요' }, { a: 'badSleep', label: '설쳤어요' }] },
  { id: 'weekendPlan', tabs: HOME, rank: 2, every: 7, when: (f) => dow(f, 6, 0) && todo(f) && f.total > 0,
    lines: ['주말이네요. 오늘은 쉬실 거예요, 운동하실 거예요?', '주말이에요. 오늘은 어떻게 하실래요?'], picks: [{ a: 'rest', label: '쉬려고요' }, { a: 'go', label: '운동하려고요' }] },
  { id: 'askLike', tabs: ['home', 'plan'], rank: 2, every: 45, pickMoves: true, when: (f) => f.moves.length >= 3 && f.total >= 3 && !f.like && wake(f),
    lines: ['이 중에 제일 좋아하는 운동이 뭐예요?', '궁금한 게 있어요. 어떤 운동이 제일 좋아요?'] },
  { id: 'askWhen', tabs: HOME, rank: 2, every: 45, when: (f) => f.total >= 2 && !f.when && wake(f),
    lines: ['운동은 언제 하는 게 제일 편하세요?', '하루 중에 언제 운동하는 게 좋으세요?'], picks: [{ a: 'am', label: '아침에요' }, { a: 'noon', label: '낮에요' }, { a: 'pm', label: '저녁에요' }] },

  // ─── 요일 ───
  { id: 'mon', tabs: HOME, rank: 1, every: 7, push: true, quote: 'monday', when: (f) => dow(f, 1) && todo(f) && !f.offDay && f.weekGoal > 0,
    lines: ['새로운 한 주예요. 이번 주는 {n}번이 목표예요.', '월요일이네요. 첫 단추만 끼우면 나머지는 따라와요.', '월요일이에요. {d}부터 가볍게 시작해요.', '이번 주도 같이 가 볼까요? 오늘은 {d} 차례예요.', '한 주 시작이네요. 무리 말고 하나씩 해요.'], vars: (f) => ({ d: f.day ?? '', n: f.weekGoal }) },
  { id: 'wed', tabs: HOME, rank: 1, every: 14, when: (f) => dow(f, 3) && !f.done && (pm(f) || eve(f) || noon(f)),
    lines: ['벌써 한 주의 가운데예요. 잘 지내고 계세요?', '수요일이네요. 반이나 왔어요.', '수요일이에요. 조금만 더 힘내요.'] },
  { id: 'fri', tabs: HOME, rank: 1, every: 7, when: (f) => dow(f, 5) && (pm(f) || eve(f)),
    lines: ['금요일이네요. 한 주 동안 고생 많으셨어요.', '드디어 금요일이에요. 이번 주도 수고하셨어요.', '금요일이네요. 오늘 저녁은 편하게 보내세요.', '내일이면 주말이에요. 주말 잘 보내세요.'] },
  { id: 'sun', tabs: HOME, rank: 1, every: 7, when: (f) => dow(f, 0) && (pm(f) || eve(f)),
    lines: ['일요일이네요. 내일을 위해 푹 쉬세요.', '주말 잘 보내셨어요? 다음 주도 같이 해요.', '일요일이네요. 다음 주에도 천천히 이어 가요.'] },

  // ─── 시간대 인사 ───
  { id: 'dawn', tabs: HOME, rank: 1, every: 3, when: (f) => f.hour >= 4 && f.hour < 7,
    lines: ['일찍 일어나셨네요. 좋은 아침이에요.', '아직 이른 시간인데 벌써 일어나셨네요.', '새벽부터 부지런하시네요. 물 한 잔 드세요.', '이른 아침이에요. 천천히 몸부터 깨워요.'] },
  { id: 'amGo', tabs: HOME, rank: 1, every: 1, push: true, quote: 'morning', when: (f) => am(f) && todo(f) && !f.offDay && !full(f),
    lines: ['좋은 아침이에요. 오늘도 화이팅 해볼까요?', '좋은 아침이에요. 오늘은 {d} 차례예요.', '안녕하세요. 오늘 {d}, 같이 해 봐요.', '아침이에요. 오늘 하루도 잘 부탁해요.', '안녕하세요. {d}, 준비해 뒀어요.', '잘 오셨어요. 오늘은 {d} 차례예요.', '좋은 아침이에요. 급할 것 없이 하나씩 해요.', '오늘도 만나서 반가워요. {d} 해 볼까요?'], vars: d },
  { id: 'amHi', tabs: HOME, rank: 1, every: 1, when: (f) => am(f),
    lines: ['좋은 아침이에요. 오늘 하루도 편안하길 바라요.', '좋은 아침이에요. 물 한 잔으로 시작해요.', '안녕하세요. 오늘도 좋은 하루 보내세요.', '아침이에요. 기지개 한번 쭉 켜 볼까요?', '좋은 아침이에요. 오늘도 잘 지내 봐요.', '반가워요. 오늘은 어떤 하루가 될까요?'] },
  { id: 'noonHi', tabs: HOME, rank: 1, every: 1, quote: 'busy', when: noon,
    lines: ['점심때네요. 잠깐이라도 쉬어 가세요.', '안녕하세요. 오전은 잘 보내셨어요?', '벌써 낮이에요. 남은 하루도 힘내요.', '오늘도 반은 지나갔네요. 잠깐 쉬어요.', '잠깐 일어나서 어깨 한번 돌려 볼까요?', '반가워요. 오늘 하루 절반 왔어요.'] },
  { id: 'pmGo', tabs: HOME, rank: 1, every: 2, push: true, when: (f) => pm(f) && todo(f) && !f.offDay && !full(f),
    lines: ['오늘은 {d} 차례예요. 이따 봐요.', '나른한 오후네요. {d} 하고 나면 개운할 거예요.', '오늘 할 {d}, 편한 때 해요.', '오늘 {d}, 언제 할지만 정해 둬도 반은 한 거예요.', '저녁 전에 {d} 어때요?'], vars: d },
  { id: 'pmHi', tabs: HOME, rank: 1, every: 1, when: pm,
    lines: ['나른한 오후네요. 스트레칭 한번 해요.', '좋은 오후예요. 잠깐 쉬어 가세요.', '오래 앉아 계셨으면 잠깐 걸어 볼까요?', '안녕하세요. 남은 오후도 편하게 보내세요.', '반가워요. 물 한 잔 드시고 하세요.'] },
  { id: 'eveGo', tabs: HOME, rank: 1, every: 1, push: true, quote: 'evening', when: (f) => eve(f) && f.hour < 21 && todo(f) && !f.offDay && !full(f),
    lines: ['오늘 하루 고생하셨어요. {d}, 조금만 해 볼까요?', '저녁이네요. {d} 하고 하루를 마무리해 봐요.', '하루 끝에 나를 위한 시간이에요. {d} 어때요?', '수고 많으셨어요. 오늘은 첫 종목만 해도 괜찮아요.', '지금 시작하면 {n}분쯤 걸려요. {d} 어때요?'], vars: (f) => ({ d: f.day ?? '', n: f.mins }) },
  { id: 'eveHi', tabs: HOME, rank: 1, every: 1, when: eve,
    lines: ['오늘 하루도 고생 많으셨어요.', '좋은 저녁이에요. 편하게 보내세요.', '하루가 다 갔네요. 이제 좀 쉬세요.', '오늘 하루도 수고하셨어요. 푹 쉬세요.', '저녁이네요. 물 한 잔 드시고 쉬세요.'] },
  { id: 'nightHi', tabs: ['home', 'plan', 'diet'], rank: 3, every: 1, when: (f) => night(f) && !f.done,
    lines: ['늦었네요. 오늘은 푹 주무세요.', '아직 안 주무셨어요? 운동은 내일 해도 돼요.', '오늘 하루 수고하셨어요. 잘 자요.', '늦은 시간이에요. 휴대폰은 내려놓고 쉬세요.', '밤이 깊었네요. 내일 봐요.', '잠도 운동만큼 중요해요. 편히 주무세요.'] },
  { id: 'nightDone', tabs: HOME, rank: 3, every: 1, when: (f) => night(f) && f.done,
    lines: ['오늘 할 일 다 하셨어요. 푹 주무세요.', '운동까지 한 하루였네요. 잘 자요.', '오늘도 해내셨어요. 편한 밤 보내세요.'] },

  // ─── 아프거나 힘들다고 한 뒤 ───
  { id: 'soft', tabs: HOME, rank: 3, every: 1, when: (f) => f.soft && wake(f),
    lines: ['오늘은 무리하지 마세요. 쉬어도 괜찮아요.', '천천히 해도 돼요. 몸부터 챙기세요.', '힘든 날엔 안 해도 돼요. 기록은 어디 안 가요.', '오늘은 편한 대로 하세요. 저는 여기 있을게요.', '서두르지 않아도 돼요. 푹 쉬고 해요.'] },
  // 한 말을 끝까지 이어받는 말(data/careTalk.ts)
  ...CARE_TALKS,
];

/** 회원이 고른 답을 받는 말. act 는 실제로 이어지는 일(버튼 하나 또는 오늘 운동을 바꿀지 보여 주는 창) */
export interface Reply { lines: readonly string[]; act?: Act; /** act 를 할 수 없을 때(이미 가볍게 · 오늘 운동이 없음)의 말 */ plain?: readonly string[] }
export const REPLIES: Record<string, Reply> = {
  ...CARE_REPLIES,
  good: { lines: ['좋네요. 그 기운 그대로 가 봐요.', '다행이에요. 오늘도 잘해 봐요.', '듣기만 해도 좋네요.', '좋아요. 그럼 평소대로 가요.'] },
  tired: { lines: ['피곤하시군요. 이만큼 줄여 볼게요.', '그런 날은 가볍게 가요. 이렇게 바꿔 볼게요.'], act: 'light', plain: ['그럴 땐 쉬는 것도 좋아요. 무리하지 마세요.', '오늘은 푹 쉬세요. 내일 이어서 해도 돼요.', '말해 주셔서 고마워요. 오늘은 편하게 보내세요.'] },
  tiredAgain: { lines: ['요즘 계속 피곤하시군요. 오늘은 줄여서 가요.'], act: 'light', plain: ['계속 피곤하시군요. 오늘은 일찍 주무세요.', '며칠 피곤하셨네요. 오늘은 쉬어 가요.'] },
  stiff: { lines: ['뻐근할 땐 가볍게 움직이는 정도면 돼요.'], act: 'light', plain: ['뻐근한 건 보통 며칠 지나면 풀려요. 계속 아프면 알려 주세요.'] },
  busy: { lines: ['바쁘시군요. 짧게 줄여 볼게요.', '그럼 되는 만큼만 해요. 이렇게 줄여 볼게요.'], act: 'short', plain: ['바쁜 날도 있죠. 할 수 있을 때 이어서 해요.', '오늘은 바쁜 일부터 하세요. 루틴은 기다려요.', '알겠어요. 시간 날 때 이어서 해요.'] },
  go: { lines: ['좋아요. 바로 시작할까요?', '그럼 가 봐요. 첫 종목부터 천천히요.', '좋아요. 옆에서 같이 볼게요.'], act: 'start', plain: ['좋아요. 다음 운동 날부터 천천히 이어 가요.', '좋아요. 준비되면 언제든 시작해요.'] },
  later: { lines: ['알겠어요. 오늘은 쉬고 다음에 이어 가요.', '좋아요. 오늘은 쉬고 내일 봐요.'] },
  rest: { lines: ['좋아요. 푹 쉬고 다음에 이어 가요.', '잘 쉬세요. 쉬는 것도 계획이에요.', '그럼 오늘은 마음 편히 쉬세요.'] },
  easy: { lines: ['좋아요. 다음에도 이 느낌으로 가요.', '잘 맞았나 봐요. 다음엔 세트마다 한 개씩만 더 해 봐요.', '좋네요. 오늘 기록이 다음 기준이 돼요.'] },
  hard: { lines: ['고생하셨어요. 힘든 날도 남는 게 있어요.', '힘든데도 끝내셨네요. 오늘은 푹 쉬세요.', '수고하셨어요. 물 한 잔 드시고 쉬세요.'] },
  proud: { lines: ['저도 기뻐요. 오늘은 마음껏 뿌듯해하세요.', '그럴 만해요. 오늘 기록, 잘 남겨 뒀어요.'] },
  hurt: { lines: ['말해 주셔서 고마워요. 어디가 아픈지 고르면 그 종목은 빼 드릴게요.', '아프면 참지 마세요. 아픈 곳을 골라 두면 피해서 짜 드려요.'], act: 'tune', plain: ['아프면 쉬는 게 먼저예요. 계속 아프면 진료를 받아 보세요.', '말해 주셔서 고마워요. 오늘은 쉬고, 오래가면 병원에 가 보세요.'] },
  still: { lines: ['그럼 계속 피해서 해요. 오래가면 병원에 꼭 가 보세요.', '알겠어요. 무리하지 말고, 계속 아프면 진료를 받아 보세요.'], act: 'tune' },
  healed: { lines: ['다행이에요. 빼 둔 종목을 다시 넣어 볼게요.'], act: 'healed', plain: ['다행이에요. 그래도 오늘은 천천히 해 봐요.', '좋네요. 처음엔 가볍게 확인하면서 해요.'] },
  // 오늘 바로 넣을 운동이 없을 때(이미 끝냄 · 쉬는 날) — 아픈 곳 표시는 회원이 직접 끈다
  healedOff: { lines: ['다행이에요. 아픈 곳 표시를 끄면 뺀 종목이 다시 들어가요.'], act: 'tune', plain: ['다행이에요. 그래도 처음엔 천천히 해 봐요.'] },
  rough: { lines: ['그런 날이 이어질 때도 있죠. 오늘은 쉬어 가도 괜찮아요.', '말해 주셔서 고마워요. 오늘은 푹 쉬는 게 먼저예요.'] },
  slept: { lines: ['좋네요. 잘 잔 날은 뭘 해도 수월해요.', '다행이에요. 오늘 하루도 잘 보내세요.', '푹 주무셨다니 좋네요.'] },
  badSleep: { lines: ['잠을 설친 날은 가볍게 가요.'], act: 'light', plain: ['그런 날은 무리하지 마세요. 오늘은 일찍 주무세요.', '피곤하시겠어요. 낮에 잠깐이라도 쉬세요.'] },
  badSleepAgain: { lines: ['요즘 잠을 자꾸 설치시네요. 오늘은 줄여서 가요.'], act: 'light', plain: ['요즘 잠을 자꾸 설치시네요. 오늘은 운동보다 잠이 먼저예요.', '계속 설치시면 많이 힘들죠. 오늘은 쉬어 가요.'] },
  home: { lines: ['좋아요. 드시고 나서 식단에 적어 두세요.', '집밥 좋죠. 맛있게 드세요.', '좋네요. 천천히 맛있게 드세요.'] },
  out: { lines: ['맛있게 드세요. 메뉴를 미리 보고 싶으면 여기서 찾아볼 수 있어요.', '좋은 시간 보내세요. 뭘 먹을지 고민되면 같이 볼까요?', '재미있게 다녀오세요. 브랜드 메뉴도 여기서 찾아볼 수 있어요.'], act: 'eat' },
  unsure: { lines: ['천천히 정하세요. 고민되면 식단 탭에 오늘 메뉴가 있어요.', '괜찮아요. 거르지만 마세요.'], act: 'diet' },
  ate: { lines: ['잘하셨어요. 뭐 드셨는지 적어 둘까요?', '좋아요. 잊기 전에 적어 둘까요?', '좋아요. 지금 적으면 금방이에요.'], act: 'log' },
  notYet: { lines: ['그럼 이따 맛있게 드세요.', '알겠어요. 잊지 말고 챙겨 드세요.', '천천히 드세요. 드시고 나서 적으면 돼요.'] },
  noMeal: { lines: ['알겠어요. 그럼 아침 이야기는 한동안 안 할게요.', '사람마다 다르죠. 편한 대로 하세요.'] },
  lots: { lines: ['하루쯤 많이 드셔도 괜찮아요. 오늘은 평소대로 드세요.', '맛있었으면 됐어요. 오늘 굶지 말고 평소처럼 드세요.', '그런 날도 있어야죠. 오늘부터 다시 평소대로면 돼요.'] },
  some: { lines: ['좋네요. 맛있게 드셨으면 됐어요.', '좋은 시간 보내셨군요. 오늘도 잘 보내세요.', '다행이에요. 즐겁게 드신 게 제일이죠.'] },
  proteinHome: { lines: ['단백질 반찬부터 챙겨 드세요. 오늘 메뉴 같이 볼까요?', '집에서 드시면 고르기 쉬워요. 오늘 메뉴 한번 보세요.'], act: 'diet' },
  proteinOut: { lines: ['밖에서도 단백질이 들어간 메뉴를 먼저 고르면 돼요. 같이 찾아볼까요?', '메뉴마다 단백질이 적혀 있어요. 한번 볼까요?'], act: 'eat' },
  proteinUnsure: { lines: ['그럼 식단 탭에서 오늘 메뉴를 한번 보세요.', '못 채워도 괜찮아요. 내일 이어 가면 돼요.'], act: 'diet' },
  weigh: { lines: ['좋아요. 바로 적어 볼까요?'], act: 'weigh' },
  check: { lines: ['좋아요. 체중만 적으면 끝이에요.'], act: 'check' },
  fine: { lines: ['알겠어요. 생각날 때 하셔도 돼요.', '네, 편할 때 하세요.', '좋아요. 천천히 해요.'] },
  cutBusy: { lines: ['바쁜데도 하셨네요. 다음엔 시간을 정해 주시면 거기 맞춰 줄여 드릴게요.', '그 시간에 하신 게 어디예요. 수고하셨어요.'] },
  noPower: { lines: ['그런 날이 있어요. 오늘은 푹 쉬고 일찍 주무세요.', '여기까지 한 것만 해도 잘하신 거예요. 푹 쉬세요.'] },
  heavy: { lines: ['그럼 무게를 조금 내리고 자세부터 다시 잡아 봐요.', '무거우면 내려도 돼요. 천천히 정확하게 하는 쪽이 나아요.'] },
  oneMore: { lines: ['그럼 오늘은 마지막 세트에서 한 번만 더 해 볼까요?', '좋아요. 무게는 그대로 두고 횟수를 하나만 늘려 봐요.'] },
  like: { lines: ['{ex}, 기억해 둘게요. 다음에 또 나오면 알려 드릴게요.', '{ex} 좋아하시는군요. 잘 기억해 둘게요.'] },
  am: { lines: ['아침파시네요. 아침에 맞춰 말씀드릴게요.'] },
  noon: { lines: ['낮이 편하시군요. 그 시간에 맞춰 말씀드릴게요.'] },
  pm: { lines: ['저녁이 편하시군요. 그 시간에 맞춰 말씀드릴게요.'] },
  appGood: { lines: ['다행이에요. 앞으로도 옆에 있을게요.'] },
  appHard: { lines: ['처음엔 낯설죠. 코치 탭의 활용법을 한번 보시면 쉬워져요.'], act: 'coach' },
};
/** 버튼 글자 */
export const ACT_LABEL: Record<Exclude<Act, 'light' | 'short' | 'healed'>, string> = {
  tune: '아픈 곳 고르기', start: '바로 시작', eat: '음식 고르러 가기', log: '먹은 음식 적기', diet: '식단 탭 보기', weigh: '체중 적기', check: '체크인하기', coach: '활용법 보기',
};
/** 물음 창과 같은 때면 창 안에 먼저 건네는 짧은 인사(물음은 창에 있다) */
export const HELLO: Record<'am' | 'noon' | 'pm' | 'eve' | 'night', readonly string[]> = {
  am: ['좋은 아침이에요.', '잘 오셨어요. 좋은 아침이에요.', '안녕하세요, 좋은 아침이에요.'],
  noon: ['안녕하세요, 점심때네요.', '반가워요. 오전도 고생하셨어요.'],
  pm: ['안녕하세요, 좋은 오후예요.', '반가워요. 오후도 힘내세요.'],
  eve: ['좋은 저녁이에요.', '오늘 하루 고생하셨어요.', '안녕하세요, 좋은 저녁이에요.'],
  night: ['늦은 시간까지 고생하셨어요.', '오늘 하루도 수고하셨어요.'],
};
