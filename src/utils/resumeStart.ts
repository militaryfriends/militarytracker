/**
 * 준비하다 멈춘 프로젝트(12/30, 10명 시뮬레이션) : 결제 뒤 '프로젝트를 준비하고 있어요'에서 서버가 프로젝트를 만든 다음
 * 루틴 · 식단을 만드는 동안 앱이 꺼지면, 프로젝트는 있는데 온보딩은 안 끝난 상태로 남는다. 순수 규칙(React Native 를 부르지 않는다).
 */
import type { BodyProject } from '../types';

export function unfinishedProject(p: BodyProject | null | undefined, analysisId: string): BodyProject | null {
  return p && p.status === 'active' && p.analysisId === analysisId && !!p.strategy ? p : null;
}
