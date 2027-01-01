/**
 * 유산소 레시피 (2026-12-05 대표: "천계 · 인클라인 인터벌을 체중 감량 루틴으로, 감량 목표면 추천").
 * 수치는 우리 릴스 '천국의 계단 vs 인클라인'(사실 검수 stair/qa/FACT_REPORT_v1.md) · '러닝 vs 줄넘기'(rope/최종_v2/검수_v1.md)에서 그대로 가져왔다.
 *  · 인클라인 경사 12 · 시속 4.8 · 30분 = Wong 등 2025(IJES 18(6)) 레시피, ACSM 보행식으로 80kg 약 345kcal(계산값)
 *  · 천국의 계단 속도 6 · 30분 = Compendium 2024 02065(9.3 MET), 80kg 약 390kcal(계산값)
 *  · 속도 6 은 기구마다 분당 계단 수가 다르다(Matrix 약 48 · StairMaster 약 60) → 화면에 같이 쓴다
 * 칼로리는 하루 목표 · 예상 몸 계산(엔진)에 넣지 않는다 — 기구 표시가 부풀려져 있고 사람마다 오차가 커서, 참고 범위로만 보인다.
 */

export type CardioMachine = 'incline' | 'stair' | 'treadmill' | 'walk' | 'bike';

export interface CardioStep {
  /** 분 */
  min: number;
  /** 기구에 넣을 값 — "경사 12 · 시속 4.8" */
  set: string;
  /** 짧은 이름 — "빠르게" · "회복" */
  label?: string;
}

export interface CardioRoutine {
  id: string;
  name: string;
  machine: CardioMachine;
  /** 한 줄 설명 — 효과 약속 대신 무엇을 하는지 */
  desc: string;
  steps: CardioStep[];
  /** 80kg · 이 루틴 한 번 기준 계산값(kcal) — 참고 표시용 */
  kcal80: number;
  /** 계산 근거 한 줄 */
  basis: string;
  /** 무릎 부담을 낮춘 판 */
  easy?: boolean;
  /** 아픈 곳(무릎 · 발목 · 고관절 · 허리)을 골라 둔 동안에도 고를 수 있는 것 — 뛰거나 오르지 않는다(1/1) */
  low?: boolean;
  /** 기구 메모 */
  note?: string;
}

export const MACHINE_LABEL: Record<CardioMachine, string> = {
  incline: '러닝머신 경사 걷기',
  stair: '천국의 계단',
  treadmill: '러닝머신',
  walk: '평지 걷기',
  bike: '실내 자전거',
};

export const CARDIO_ROUTINES: CardioRoutine[] = [
  {
    id: 'cardio_incline30',
    name: '인클라인 걷기 30분',
    machine: 'incline',
    desc: '경사를 올리고 걷는다. 뛰지 않아도 숨이 차고, 착지 충격이 작다.',
    steps: [{ min: 30, set: '경사 12 · 시속 4.8' }],
    kcal80: 345,
    basis: 'ACSM 보행식 · 80kg · 30분 계산값',
    note: '손잡이를 잡으면 덜 쓰이니 팔은 자연스럽게 흔들기',
  },
  {
    id: 'cardio_incline_easy',
    name: '인클라인 걷기 · 무릎 편하게',
    machine: 'incline',
    desc: '처음이거나 무릎이 불편한 날. 경사를 절반으로 낮춘다.',
    steps: [{ min: 30, set: '경사 6 · 시속 4.8' }],
    kcal80: 240,
    basis: 'ACSM 보행식 · 80kg · 30분 계산값',
    easy: true,
    low: true,
  },
  // 경사가 안 되는 기구만 있을 때(1/1 회원 의견: "런닝머신 인클라인 설정 불가능하여 다른 유산소로 대체하기를 원합니다")
  //  · 평지 시속 6 = ACSM 보행식 0.1 × 100m/분 + 3.5 = 13.5ml/kg/분 → 80kg 30분 162
  //  · 실내 자전거 60와트 = Compendium 2024 01216(5.0 MET) → 80kg 30분 210
  {
    id: 'cardio_walk30',
    name: '평지 빠르게 걷기 30분',
    machine: 'walk',
    desc: '경사 없이 빠르게 걷는다. 러닝머신에서도, 밖에서도 할 수 있다.',
    steps: [{ min: 30, set: '경사 0 · 시속 6' }],
    kcal80: 160,
    basis: 'ACSM 보행식 · 80kg · 30분 계산값',
    low: true,
    note: '시속 6이 빠르면 5.5로. 밖에서는 말은 할 수 있지만 노래는 힘든 빠르기로',
  },
  {
    id: 'cardio_bike30',
    name: '실내 자전거 30분',
    machine: 'bike',
    desc: '앉아서 페달을 돌린다. 발이 땅을 치지 않아 무릎에 오는 충격이 작다.',
    steps: [{ min: 30, set: '60와트 안팎' }],
    kcal80: 210,
    basis: 'Compendium 5.0 MET · 80kg · 30분 계산값',
    low: true,
    note: '와트가 안 보이는 기구면, 말은 할 수 있지만 노래는 힘든 단계로',
  },
  {
    id: 'cardio_stair30',
    name: '천국의 계단 30분',
    machine: 'stair',
    desc: '같은 속도로 계단을 오른다. 엉덩이 · 허벅지가 많이 쓰인다.',
    steps: [{ min: 30, set: '속도 6' }],
    kcal80: 390,
    basis: 'Compendium 9.3 MET · 80kg · 30분 계산값',
    note: '속도 6 ≈ 분당 약 50~60계단(기구마다 다름). 손잡이는 균형만 잡기',
  },
  {
    id: 'cardio_stair_interval',
    name: '천국의 계단 인터벌',
    machine: 'stair',
    desc: '10분 오르고 5분 숨 고르기를 두 번. 30분을 끊어서 버틴다.',
    steps: [
      { min: 10, set: '속도 6', label: '오르기' },
      { min: 5, set: '속도 4', label: '숨 고르기' },
      { min: 10, set: '속도 6', label: '오르기' },
      { min: 5, set: '속도 4', label: '숨 고르기' },
    ],
    kcal80: 340,
    basis: 'Compendium 9.3 MET(오르기) + 숨 고르기는 속도 비례 추정 · 80kg 계산값',
    note: '속도 6 ≈ 분당 약 50~60계단(기구마다 다름)',
  },
  // 러닝머신 인터벌 — 릴스 '러닝 vs 줄넘기'(rope/최종_v2, 검수표 "5·8·11·8·5, 5·5·10·5·5분, 쉬운 옵션 9") 그대로.
  // 칼로리: ACSM 보행식(시속 5) + 달리기식(시속 8 · 11) × 80kg = 47.3 + 120.7 + 160.7 ≈ 330
  {
    id: 'cardio_treadmill_interval',
    name: '러닝머신 인터벌 30분',
    machine: 'treadmill',
    desc: '걷기로 데우고, 가운데 10분만 빠르게 뛴다. 다시 걸으며 내려온다.',
    steps: [
      { min: 5, set: '시속 5', label: '걷기' },
      { min: 5, set: '시속 8', label: '가볍게 뛰기' },
      { min: 10, set: '시속 11', label: '빠르게 뛰기' },
      { min: 5, set: '시속 8', label: '가볍게 뛰기' },
      { min: 5, set: '시속 5', label: '걷기' },
    ],
    kcal80: 330,
    basis: 'ACSM 보행 · 달리기식 · 80kg · 30분 계산값',
    note: '시속 11이 힘들면 가운데 10분을 시속 9로',
  },
  {
    id: 'cardio_treadmill_easy',
    name: '러닝머신 인터벌 · 쉬운 판',
    machine: 'treadmill',
    desc: '가운데 10분을 시속 9로 낮춘 판. 뛰는 게 아직 버거울 때.',
    steps: [
      { min: 5, set: '시속 5', label: '걷기' },
      { min: 5, set: '시속 8', label: '가볍게 뛰기' },
      { min: 10, set: '시속 9', label: '뛰기' },
      { min: 5, set: '시속 8', label: '가볍게 뛰기' },
      { min: 5, set: '시속 5', label: '걷기' },
    ],
    kcal80: 300,
    basis: 'ACSM 보행 · 달리기식 · 80kg · 30분 계산값',
    easy: true,
  },
];

const BY_ID = new Map(CARDIO_ROUTINES.map((c) => [c.id, c]));
export const cardioById = (id: string): CardioRoutine | undefined => BY_ID.get(id);
export const isCardioId = (id: string) => id.startsWith('cardio_');
export const cardioMinutes = (c: CardioRoutine) => c.steps.reduce((a, s) => a + s.min, 0);

/** 내 체중으로 다시 잰 참고 칼로리 범위(±15%) — 80kg 기준값에 비례 */
export function cardioKcalRange(c: CardioRoutine, weightKg?: number | null): [number, number] {
  const base = c.kcal80 * ((weightKg && weightKg > 30 ? weightKg : 80) / 80);
  const r10 = (v: number) => Math.round(v / 10) * 10;
  return [r10(base * 0.85), r10(base * 1.15)];
}

/** 운동 기록에서 유산소를 구분하는 dayIdx(사용자 루틴 -1 과 구분) */
export const CARDIO_DAY_IDX = -2;
