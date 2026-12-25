/**
 * 화면 둘러보기의 2D 코치(12/25 대표 "응 ㄱㄱ 넣어보자") — 어디에 설지 · 언제 어떻게 움직일지 계산만. 그리는 곳은 src/components/TourCoach.tsx.
 *
 *  · 일곱 단계 중 셋에만 나온다: 첫인사(손가락) · 코치 소개(꾸벅) · 마지막 '시작'(엄지). 나머지는 밝힌 곳이 말풍선 바로 위라 코치가 가린다.
 *    어느 단계인지는 src/utils/tour.ts 의 `coach`. 밝힌 곳이 위에 있거나 자리가 모자라면 그 단계라도 나오지 않는다.
 *  · 올라와서 한 번 움직이고 가만히 있는다. 튀지 않는다. 글은 더하지 않는다 — 말은 말풍선이 한다.
 * 자리는 전부 pt, 그림 원본의 왼쪽 위 기준(assets/tour/coach_*.png 는 네 배 크기).
 */
import { easeOutCubic, seg } from '../components/brand/intro';
import type { Box } from './tour';

/** finger 손가락 하나 · nod 꾸벅 · thumb 한 번 더 일어서며 엄지 */
export type CoachPose = 'finger' | 'nod' | 'thumb';
export type CoachEye = 'open' | 'blink' | 'happy';
/** h = 말풍선 윗변 위로 보이는 높이 */
export interface CoachStand { pose: CoachPose; h: number }

/** 조각마다의 자리. 몸의 위 끝이 머리 꼭대기(흰 테두리까지)다 */
export const COACH_ART = {
  body: { x: 48, y: 11, w: 143, h: 134 },
  hand: { x: 67, y: 41, w: 51, h: 67 },
  eyes: { x: 135, y: 34, w: 24, h: 17 },
} as const;

/** 머리 가운데 */
const HEAD_X = 137;
/** 머리 가운데가 말풍선 오른쪽 끝에서 떨어진 만큼 — 어깨가 말풍선의 둥근 모서리(24)에 걸리지 않는다 */
const FROM_RIGHT = 76;
/** 기울일 때 옆 · 위로 나가는 만큼 */
export const COACH_PAD = 6;

/** 머리와 어깨 — 이보다 더 올라오면 몸에 그려진 엄지 끝이 보인다 */
export const BUST = 84;
/** 엄지 든 손까지 */
export const THUMB = 130;

/** 코치가 설 수 있는가. roof = 위 안전 영역 아래 */
export function coachStand(pose: CoachPose | undefined, put: { top: number; hole: Box | null }, roof: number): CoachStand | null {
  if (!pose || (put.hole && put.hole.y < put.top)) return null;
  const room = put.top - roof;
  if (pose === 'thumb' && room >= THUMB) return { pose, h: THUMB };
  if (room < BUST) return null;
  // 엄지까지는 자리가 없다(작은 폰) — 머리와 어깨만 보이고 꾸벅
  return { pose: pose === 'thumb' ? 'nod' : pose, h: BUST };
}

/** 코치를 담는 칸 — 아래 끝이 말풍선 윗변. 그 밑은 잘려서 말풍선 뒤에서 올라오는 것처럼 보인다 */
export function coachBox(h: number, right: number, bottom: number): Box {
  return { x: right - FROM_RIGHT - (HEAD_X - COACH_ART.body.x) - COACH_PAD, y: bottom - h - COACH_PAD, w: COACH_ART.body.w + COACH_PAD * 2, h: h + COACH_PAD };
}

/** 기우는 축 — 몸 조각의 왼쪽 위 기준. 말풍선 윗변보다 아래(허리쯤)라 어깨까지 같이 기운다 */
export const coachPivot = (h: number): string => `${HEAD_X - COACH_ART.body.x}px ${h + 43}px`;

/** 말풍선이 다 켜진 다음에 올라온다(ms) */
export const COACH_WAIT = 220;
/** 움직임이 다 끝나는 때 — 그 뒤로는 그대로 있는다 */
export const COACH_END = 1100;
const RISE = 330;
/** 올라온 뒤의 한 동작 · 눈을 감는 때 */
const ACT: Record<CoachPose, { d: number; dur: number; blink: number }> = {
  finger: { d: 530, dur: 370, blink: 570 },
  nod: { d: 500, dur: 470, blink: 630 },
  thumb: { d: 670, dur: 400, blink: 700 },
};
const BLINK = 100;
/** 손이 올라오기 전에 내려가 있는 만큼 — 말풍선 윗변 아래에 다 숨는다 */
const HAND_DOWN = 59;

/** t(ms) 때의 모습. vis = 보이는 높이, hand = 손이 내려가 있는 만큼, tilt = 오른쪽으로 기운 각도 */
export function coachAt(pose: CoachPose, h: number, t: number): { vis: number; hand: number; tilt: number; eye: CoachEye } {
  'worklet';
  const a = ACT[pose];
  const act = seg(t, a.d, a.dur);
  const up = easeOutCubic(seg(t, 0, RISE));
  let vis = Math.min(BUST, h) * up;
  if (pose === 'nod') vis -= 6 * Math.sin(Math.PI * act);
  if (pose === 'thumb') vis += (h - BUST) * easeOutCubic(act);
  return {
    vis,
    hand: HAND_DOWN * (1 - easeOutCubic(act)),
    tilt: pose === 'finger' ? 2.2 * easeOutCubic(act) : 0,
    eye: t < a.blink ? 'open' : t < a.blink + BLINK ? 'blink' : 'happy',
  };
}
