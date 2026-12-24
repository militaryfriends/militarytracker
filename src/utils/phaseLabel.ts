/**
 * 진행 그래프 · 코치에 쓰는 단계 이름. 증량 단계는 고른 방식대로 부른다 — 벌크업을 골랐는데 그래프에 '린매스업'이 떴다(12/24 테스터 제보:
 * 단계 종류가 '증량' 하나라 이름이 린매스업으로 박혀 있었다). 방식이 없는 옛 프로젝트의 증량은 린매스업 그대로(그때 엔진의 증량이 그것뿐).
 */
export type PhaseKind = 'cut' | 'gain' | 'keep';

export function phaseLabel(phase: PhaseKind, strategy?: string | null, keepWord = '고정'): string {
  if (phase === 'gain') return strategy === 'bulk' ? '벌크업' : '린매스업';
  return phase === 'cut' ? '감량' : keepWord;
}
