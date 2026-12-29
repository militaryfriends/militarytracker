/**
 * "뭐가 안 맞으셨어요?"에 고른 답 → 앱에 이미 있는 길(12/29). 일주일째 물음(CoachMoment)과 해지 앞 한 장(LeaveSheet)이 같이 쓴다.
 * 고른 것은 그 자리에서 길을 잇는 데만 쓴다. 저장하지도 서버로 보내지도 않는다(개인정보 방침에 없는 수집).
 * 그래서 "알려 주시면 고칠게요"라고 말하지 않는다. 없는 기능 · 깎아 준다는 말 · 붙잡는 말은 넣지 않는다.
 */
export type HelpKey = 'time' | 'hard' | 'food' | 'effect' | 'price' | 'pain' | 'done';
export interface Help {
  /** 고르는 말 */
  label: string;
  /** 받아서 하는 말 */
  line: string;
  /** 바로 갈 수 있는 곳 */
  go?: { label: string; to: string };
}
export const HELPS: Record<HelpKey, Help> = {
  time: { label: '시간이 없어요', line: '되는 시간만 골라 주세요. 거기에 맞춰 오늘 운동을 줄여 드려요.', go: { label: '시간 고르기', to: '/tabs/plan?tune=1' } },
  hard: { label: '운동이 어려워요', line: "어려운 종목은 빼고 쉬운 걸로 넣으셔도 돼요. 운동 탭의 '편집'에서 바꿀 수 있어요.", go: { label: '운동 탭 보기', to: '/tabs/plan' } },
  food: { label: '식단이 안 맞아요', line: '못 드시는 음식을 적어 두시면, 그 음식은 빼고 권해 드려요.', go: { label: '적으러 가기', to: '/profile/edit?at=food' } },
  effect: { label: '효과를 모르겠어요', line: '시작한 날의 몸과 지금 몸을 나란히 볼 수 있어요.', go: { label: '나란히 보기', to: '/project/checkin' } },
  price: { label: '비싸요', line: '기록 · 운동 · 식단 적기는 구독 없이도 무료로 계속 쓰실 수 있어요.' },
  pain: { label: '아파서 쉬어요', line: '푹 쉬세요. 다시 하실 때 아픈 곳을 골라 두시면 피해서 짜 드려요.', go: { label: '아픈 곳 고르기', to: '/tabs/plan?tune=1' } },
  done: { label: '목표를 이뤘어요', line: '정말 잘하셨어요. 지금 몸을 지키는 계획도 있어요.', go: { label: '이 몸 유지하기', to: '/project/keep' } },
};
/** 일주일째 물음에서 고르는 것(CoachSay 는 셋까지) · 해지 앞에서 고르는 것 */
export const WEEK_HELPS: readonly HelpKey[] = ['time', 'hard', 'food'];
/** running = 진행 중인 프로젝트가 있다(나란히 볼 것이 있다) · reached = 목표 몸에 닿았다. 갈 곳이 없는 답은 내놓지 않는다 */
export const leaveHelps = (running: boolean, reached: boolean): readonly HelpKey[] => ['time', ...(running ? ['effect' as const] : []), 'price', 'pain', ...(reached ? ['done' as const] : [])];
