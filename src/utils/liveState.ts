/**
 * 아이폰 잠금 화면 · 다이내믹 아일랜드에 띄울 '운동 중' 한 장(12/25)의 내용 — React Native 를 부르지 않는 순수 규칙.
 * 쉬는 중이면 끝나는 시각(iOS 가 남은 시간을 스스로 센다), 아니면 오늘 운동이 얼마나 끝났는지 막대.
 * 시험: __tests__/liveState1225.test.ts
 */
export interface LiveInput {
  /** 휴식이 끝나는 시각(epoch ms) — 쉬는 중이 아니면 null */
  restEndsAt: number | null;
  restTitle: string;
  setTitle: string;
  /** 다음에 할 것 한 줄(예: '다음: 벤치프레스 3세트 · 80kg × 10회') */
  body: string;
  /** 오늘 끝낸 세트 · 전체 세트 */
  done: number;
  total: number;
}
export interface LiveState {
  title: string;
  subtitle?: string;
  progressBar: { date: number } | { progress: number };
  imageName: string;
  dynamicIslandImageName: string;
}
/** assets/liveActivity/ 의 파일 이름(확장자 없이) */
export const LIVE_IMAGE = 'mt_logo';

export function liveState(o: LiveInput, now: number): LiveState {
  const resting = typeof o.restEndsAt === 'number' && o.restEndsAt > now;
  const progress = o.total > 0 ? Math.min(1, Math.max(0, o.done / o.total)) : 0;
  return {
    title: resting ? o.restTitle : o.setTitle,
    ...(o.body ? { subtitle: o.body } : {}),
    progressBar: resting ? { date: o.restEndsAt as number } : { progress: Math.round(progress * 100) / 100 },
    imageName: LIVE_IMAGE,
    dynamicIslandImageName: LIVE_IMAGE,
  };
}

/** 휴식이 끝나는 순간 '세트 차례'로 바꿔 그릴 때까지 남은 시간(ms) — 쉬는 중이 아니면 null */
export function liveFlipIn(o: LiveInput, now: number): number | null {
  return typeof o.restEndsAt === 'number' && o.restEndsAt > now ? o.restEndsAt - now + 400 : null;
}
