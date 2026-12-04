/**
 * 내 몸 맞추기의 체형 축 — 막대 눈금과 이름. 손으로 맞추는 화면(app/project/fit.tsx)과
 * 사진으로 맞추는 화면(app/project/photo-fit.tsx)이 같은 이름을 쓴다.
 * 값은 모프 세기(avatar3d/morph.ts Shape), '보통'이 0. options 는 막대의 눈금(이름 붙은 자리)이고 그 사이 값도 고를 수 있다
 * (12/4 — 칸 몇 개에서 막대로. 범위는 예전 양 끝 칸 그대로라 저장된 값은 그대로 맞는다).
 */
import type { BodyShape } from '../../types';

export type ShapeKey = keyof BodyShape;
export interface ShapeGroup { key: ShapeKey; title: string; hint: string; options: readonly { label: string; v: number }[] }

export const SHAPE_STEP = 0.05;
export const SHAPE_GROUPS: readonly ShapeGroup[] = [
  {
    key: 'belly', title: '배', hint: '옆에서 봤을 때 나온 정도',
    options: [{ label: '납작', v: -0.4 }, { label: '보통', v: 0 }, { label: '살짝', v: 0.35 }, { label: '나옴', v: 0.7 }, { label: '많이', v: 1 }],
  },
  {
    key: 'lower', title: '엉덩이 · 허벅지', hint: '상체에 비해 굵은 정도',
    options: [{ label: '가는 편', v: -0.4 }, { label: '보통', v: 0 }, { label: '굵은 편', v: 0.5 }, { label: '많이', v: 1 }],
  },
  {
    key: 'musBias', title: '근육이 붙은 곳', hint: '',
    options: [{ label: '하체 위주', v: -0.8 }, { label: '고르게', v: 0 }, { label: '상체 위주', v: 0.8 }],
  },
  {
    key: 'shoulder', title: '어깨', hint: '',
    options: [{ label: '좁은 편', v: -0.8 }, { label: '보통', v: 0 }, { label: '넓은 편', v: 0.8 }],
  },
  {
    key: 'pelvis', title: '골반', hint: '',
    options: [{ label: '좁은 편', v: -0.8 }, { label: '보통', v: 0 }, { label: '넓은 편', v: 0.8 }],
  },
];

/** 저장값에 가장 가까운 눈금 */
const nearest = (g: ShapeGroup, v: number) => g.options.reduce((a, b) => (Math.abs(b.v - v) < Math.abs(a.v - v) ? b : a));

/** 지금 값의 이름 — 눈금 위면 그 이름, 사이면 가까운 두 이름 */
export function shapeName(g: ShapeGroup, v: number): string {
  const hit = g.options.find((o) => Math.abs(o.v - v) < SHAPE_STEP / 2);
  if (hit) return hit.label;
  const hi = g.options.findIndex((o) => o.v > v);
  if (hi <= 0) return nearest(g, v).label;
  return `${g.options[hi - 1].label} ~ ${g.options[hi].label}`;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * 저장 모양 — 다섯 축을 전부 적는다(보통 = 0).
 * saveProfile 이 merge 로 쓰기 때문에 축을 빼고 보내면 서버에 옛 값이 남는다 — 되돌릴 때도 0 을 적어 덮는다.
 */
export function fullShape(sh: BodyShape | undefined | null): Required<BodyShape> {
  return {
    belly: round2(sh?.belly ?? 0), lower: round2(sh?.lower ?? 0), musBias: round2(sh?.musBias ?? 0),
    shoulder: round2(sh?.shoulder ?? 0), pelvis: round2(sh?.pelvis ?? 0),
  };
}
