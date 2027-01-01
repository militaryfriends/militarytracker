/** 끝낸 세트 → 기록의 종목 한 칸. 운동 화면(appStore)과 지난 운동 적기 · 가져오기(utils/importLog.ts)가 같은 셈을 쓴다 */
import { ASSISTED } from './yearScenes';
import type { LoggedExercise, SetDetail } from '../types';
import { bestSet, isTimed } from './stats';

export function loggedEx(id: string, detail: SetDetail[]): LoggedExercise {
  // 버티는 종목(초)은 볼륨이 없다 — kg × 초를 kg × 횟수에 더하면 총 볼륨이 부풀려진다
  const timed = isTimed(id);
  // 어시스티드 풀업 · 딥스의 무게는 기계가 들어 준 무게다 — 볼륨과 새 기록에 넣으면 도움을 많이 받을수록 커진다(12/31)
  const helped = ASSISTED.has(id);
  const best = helped ? undefined : bestSet(detail, timed);
  return {
    id,
    sets: detail.length,
    volume: timed || helped ? 0 : Math.round(detail.reduce((a, d) => a + d.w * d.r, 0)),
    ...(detail.length ? { detail } : {}),
    ...(best ? { best } : {}),
  };
}
