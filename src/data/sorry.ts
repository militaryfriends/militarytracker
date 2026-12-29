/**
 * 기록이 걸린 곳에서 일이 안 됐을 때 코치가 하는 말(12/30) — 체중 · 운동 · 식단 · 루틴. 띄우는 것은 utils/sorry.ts.
 *
 * 남아 있다는 말은 정말 남는 길에서만 한다. 길은 셋이다.
 *  · hold   연결이 없어 서버에 못 올렸다. 폰에 적혀 있고, 연결된 채 앱을 쓰면 저절로 올라간다
 *           (체중 local- 기록 · pendingMeals · pendingLogs)
 *  · screen 저장이 안 됐다. 적은 것은 그 화면의 칸에만 있다. 나가면 없어진다
 *  · back   서버가 루틴을 받지 않았다. 지금 화면에는 바꾼 대로 보이지만 다음에 앱을 열면 바꾸기 전으로 돌아간다
 */
export type SorryAt = 'hold' | 'screen' | 'back' | 'none';
export interface Sorry { title: string; body: string; at: SorryAt }

const OFF = '지금 연결이 안 돼요';
const SORRY_T = '죄송해요';

export const SORRY = {
  weightHold: { title: OFF, body: '체중은 폰에 적어 뒀어요. 연결되면 제가 올려 둘게요.', at: 'hold' },
  weight: { title: SORRY_T, body: '제가 체중을 저장하지 못했어요. 적으신 숫자는 칸에 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'screen' },
  weightEdit: { title: SORRY_T, body: '제가 체중을 고치지 못했어요. 전에 적으신 기록은 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  weightDel: { title: SORRY_T, body: '제가 체중 기록을 지우지 못했어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  mealHold: { title: OFF, body: '드신 것은 폰에 적어 뒀어요. 연결되면 제가 올려 둘게요.', at: 'hold' },
  meal: { title: SORRY_T, body: '제가 식사를 저장하지 못했어요. 적으신 것은 이 화면에 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'screen' },
  mealBad: { title: SORRY_T, body: '제가 이 식사를 저장하지 못했어요. 음식 수나 칼로리가 너무 크면 안 들어가요. 적으신 것은 이 화면에 그대로 있으니 숫자를 한번 봐 주세요.', at: 'screen' },
  mealDel: { title: SORRY_T, body: '제가 이 식사를 지우지 못했어요. 기록은 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  coachMeal: { title: SORRY_T, body: '제가 식단에 담지 못했어요. 이 답은 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'screen' },
  undo: { title: SORRY_T, body: '제가 되돌리지 못했어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  diet: { title: SORRY_T, body: '식단을 짜다가 막혔어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  dietKept: { title: SORRY_T, body: '식단을 새로 짜다가 막혔어요. 지금 식단은 그대로 뒀어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  plan: { title: SORRY_T, body: '제가 바꾼 루틴을 저장하지 못했어요. 지금은 바꾼 대로 보이지만, 다음에 앱을 열면 바꾸기 전 루틴으로 돌아가요.', at: 'back' },
  planApply: { title: SORRY_T, body: '제가 루틴을 바꾸지 못했어요. 잠시 뒤에 다시 눌러 주세요.', at: 'none' },
  profile: { title: SORRY_T, body: '제가 내 정보를 저장하지 못했어요. 적으신 것은 이 화면에 그대로 있어요. 잠시 뒤에 다시 눌러 주세요.', at: 'screen' },
} as const satisfies Record<string, Sorry>;
export type SorryKey = keyof typeof SORRY;

/** 운동을 끝냈는데 아직 못 올렸을 때(요약 화면의 한 줄) — 기록은 pendingLogs 에 있다 */
export const LOG_HOLD = '제가 아직 서버에 올리지 못했어요. 기록은 폰에 그대로 있어요. 연결되면 제가 올려 둘게요.';
export const LOG_STILL = '아직 연결이 안 돼요. 기록은 폰에 그대로 있어요. 연결되면 제가 올려 둘게요.';
export const LOG_REFUSED = '죄송해요. 서버가 이 기록을 받지 않았어요. 기록은 폰에 그대로 있어요.';
/** 버튼 아래에 남는 줄 */
export const DIET_FAIL = '식단을 짜다가 막혔어요. 죄송해요. 잠시 뒤에 위 버튼을 다시 눌러 주세요.';
export const DIET_KEPT = "식단을 새로 짜다가 막혔어요. 죄송해요. 지금 식단은 그대로 뒀어요. 잠시 뒤에 'AI로 다시 채우기'를 눌러 주세요.";
export const PLAN_FAIL = '루틴을 새로 짜다가 막혔어요. 죄송해요. 지금 루틴은 그대로예요.';
