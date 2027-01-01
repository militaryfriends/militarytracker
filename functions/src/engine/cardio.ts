// 자동 복사본 — 직접 고치지 말 것. 원본: src/data/cardio.ts. 고친 뒤 npm run engine:sync
/**
 * 유산소 레시피 (2026-12-05 대표: "천계 · 인클라인 인터벌을 체중 감량 루틴으로, 감량 목표면 추천").
 * 수치는 우리 릴스 '천국의 계단 vs 인클라인'(사실 검수 stair/qa/FACT_REPORT_v1.md) · '러닝 vs 줄넘기'(rope/최종_v2/검수_v1.md)에서 그대로 가져왔다.
 *  · 인클라인 경사 12 · 시속 4.8 · 30분 = Wong 등 2025(IJES 18(6)) 레시피, ACSM 보행식으로 80kg 약 345kcal(계산값)
 *  · 천국의 계단 속도 6 · 30분 = Compendium 2024 02065(9.3 MET), 80kg 약 390kcal(계산값)
 *  · 속도 6 은 기구마다 분당 계단 수가 다르다(Matrix 약 48 · StairMaster 약 60) → 화면에 같이 쓴다
 * 칼로리는 하루 목표 · 예상 몸 계산(엔진)에 넣지 않는다 — 기구 표시가 부풀려져 있고 사람마다 오차가 커서, 참고 범위로만 보인다.
 */

export type CardioMachine = 'incline' | 'stair' | 'treadmill' | 'walk' | 'bike';

/** 기구에 넣는 값(2027-01-01 대표: "러닝머신 경사 · 속도, 천국의 계단 속도 다 입력할 수 있게") — 기구에 있는 것만 채운다 */
export interface CardioVals {
  /** 분 */
  min: number;
  /** 경사(%) */
  inc?: number;
  /** 시속(km) */
  kmh?: number;
  /** 천국의 계단 속도(기구에 적힌 숫자) */
  lv?: number;
  /** 자전거 와트 */
  watt?: number;
}
export type CardioField = Exclude<keyof CardioVals, 'min'>;

/** 유산소 한 번에 한 것(2027-01-01). 실제로 한 시간은 기록의 durationSec */
export interface CardioDone {
  steps: CardioVals[];
  /** 1 가벼웠어요 · 2 적당했어요 · 3 힘들었어요 */
  hard?: 1 | 2 | 3;
}

export interface CardioStep extends CardioVals {
  /** 기구에 넣을 값을 글로 — "경사 12 · 시속 4.8" (setText) */
  set: string;
  /** 짧은 이름 — "빠르게" · "회복" */
  label?: string;
}

/** 기구마다 바꿀 수 있는 값 — 앞의 것이 세기를 올릴 때 먼저 오르는 값 */
export const FIELDS: Record<CardioMachine, readonly CardioField[]> = {
  incline: ['inc', 'kmh'],
  walk: ['kmh'],
  treadmill: ['inc', 'kmh'],
  stair: ['lv'],
  bike: ['watt'],
};
export const FIELD: Record<CardioField | 'min', { label: string; unit: string; min: number; max: number; step: number }> = {
  min: { label: '시간', unit: '분', min: 1, max: 180, step: 1 },
  inc: { label: '경사', unit: '%', min: 0, max: 40, step: 1 },
  kmh: { label: '속도', unit: 'km/h', min: 1, max: 25, step: 0.5 },
  lv: { label: '속도', unit: '단계', min: 1, max: 25, step: 1 },
  watt: { label: '세기', unit: 'W', min: 10, max: 500, step: 5 },
};
/** 범위 안으로 · 소수 한 자리(분은 정수) */
export function clampVal(k: CardioField | 'min', v: number): number {
  const f = FIELD[k];
  const n = Math.min(f.max, Math.max(f.min, Number.isFinite(v) ? v : f.min));
  return k === 'min' ? Math.round(n) : Math.round(n * 10) / 10;
}
/** "경사 12 · 시속 4.8" · "속도 6" · "60와트" — 뛰는 러닝머신은 경사가 0 이면 속도만 */
export function setText(machine: CardioMachine, v: Omit<CardioVals, 'min'>): string {
  if (machine === 'stair') return `속도 ${v.lv ?? 6}`; // i18n-skip — src/i18n/patterns.ts
  if (machine === 'bike') return `${v.watt ?? 60}와트`; // i18n-skip — src/i18n/patterns.ts
  return [machine === 'treadmill' && !v.inc ? '' : `경사 ${v.inc ?? 0}`, `시속 ${v.kmh ?? 5}`].filter(Boolean).join(' · '); // i18n-skip — src/i18n/patterns.ts
}
export const withText = (machine: CardioMachine, list: (CardioVals & { label?: string })[]): CardioStep[] =>
  list.map((v) => ({ ...v, set: setText(machine, v) }));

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
    steps: withText('incline', [{ min: 30, inc: 12, kmh: 4.8 }]),
    kcal80: 345,
    basis: 'ACSM 보행식 · 80kg · 30분 계산값',
    note: '손잡이를 잡으면 덜 쓰이니 팔은 자연스럽게 흔들기',
  },
  {
    id: 'cardio_incline_easy',
    name: '인클라인 걷기 · 무릎 편하게',
    machine: 'incline',
    desc: '처음이거나 무릎이 불편한 날. 경사를 절반으로 낮춘다.',
    steps: withText('incline', [{ min: 30, inc: 6, kmh: 4.8 }]),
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
    steps: withText('walk', [{ min: 30, inc: 0, kmh: 6 }]),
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
    steps: withText('bike', [{ min: 30, watt: 60 }]),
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
    steps: withText('stair', [{ min: 30, lv: 6 }]),
    kcal80: 390,
    basis: 'Compendium 9.3 MET · 80kg · 30분 계산값',
    note: '속도 6 ≈ 분당 약 50~60계단(기구마다 다름). 손잡이는 균형만 잡기',
  },
  {
    id: 'cardio_stair_interval',
    name: '천국의 계단 인터벌',
    machine: 'stair',
    desc: '10분 오르고 5분 숨 고르기를 두 번. 30분을 끊어서 버틴다.',
    steps: withText('stair', [
      { min: 10, lv: 6, label: '오르기' },
      { min: 5, lv: 4, label: '숨 고르기' },
      { min: 10, lv: 6, label: '오르기' },
      { min: 5, lv: 4, label: '숨 고르기' },
    ]),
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
    steps: withText('treadmill', [
      { min: 5, inc: 0, kmh: 5, label: '걷기' },
      { min: 5, inc: 0, kmh: 8, label: '가볍게 뛰기' },
      { min: 10, inc: 0, kmh: 11, label: '빠르게 뛰기' },
      { min: 5, inc: 0, kmh: 8, label: '가볍게 뛰기' },
      { min: 5, inc: 0, kmh: 5, label: '걷기' },
    ]),
    kcal80: 330,
    basis: 'ACSM 보행 · 달리기식 · 80kg · 30분 계산값',
    note: '시속 11이 힘들면 가운데 10분을 시속 9로',
  },
  {
    id: 'cardio_treadmill_easy',
    name: '러닝머신 인터벌 · 쉬운 판',
    machine: 'treadmill',
    desc: '가운데 10분을 시속 9로 낮춘 판. 뛰는 게 아직 버거울 때.',
    steps: withText('treadmill', [
      { min: 5, inc: 0, kmh: 5, label: '걷기' },
      { min: 5, inc: 0, kmh: 8, label: '가볍게 뛰기' },
      { min: 10, inc: 0, kmh: 9, label: '뛰기' },
      { min: 5, inc: 0, kmh: 8, label: '가볍게 뛰기' },
      { min: 5, inc: 0, kmh: 5, label: '걷기' },
    ]),
    kcal80: 300,
    basis: 'ACSM 보행 · 달리기식 · 80kg · 30분 계산값',
    easy: true,
  },
  // 값을 직접 정하는 러닝머신(2027-01-01) : ACSM 보행식 0.1 × 100 + 1.8 × 100 × 0.01 + 3.5 = 15.3 → 80kg 30분 184
  {
    id: 'cardio_treadmill_free',
    name: '러닝머신 · 내 속도로',
    machine: 'treadmill',
    desc: '경사와 속도를 직접 정해서 걷거나 뛴다.',
    steps: withText('treadmill', [{ min: 30, inc: 1, kmh: 6 }]),
    kcal80: 180,
    basis: 'ACSM 보행 · 달리기식 · 80kg · 30분 계산값',
  },
];

const BY_ID = new Map(CARDIO_ROUTINES.map((c) => [c.id, c]));
export const cardioById = (id: string): CardioRoutine | undefined => BY_ID.get(id);
export const isCardioId = (id: string) => id.startsWith('cardio_');
export const cardioMinutes = (c: Pick<CardioRoutine, 'steps'>) => c.steps.reduce((a, s) => a + s.min, 0);

/** 분당 산소 섭취(ml/kg) — 걷기 · 달리기는 ACSM 식(시속 6 까지 걷기 · 8 부터 달리기, 그 사이는 이어 붙임), 계단은 속도에 비례, 자전거는 ACSM 식(80kg) */
function vo2(machine: CardioMachine, v: CardioVals): number {
  if (machine === 'stair') return (9.3 * 3.5 * (v.lv ?? 6)) / 6;
  if (machine === 'bike') return (10.8 * (v.watt ?? 60)) / 80 + 7;
  const g = (v.inc ?? 0) / 100;
  const walk = (k: number) => { const m = (k * 1000) / 60; return 0.1 * m + 1.8 * m * g + 3.5; };
  const run = (k: number) => { const m = (k * 1000) / 60; return 0.2 * m + 0.9 * m * g + 3.5; };
  const k = v.kmh ?? 5;
  if (k <= 6) return walk(k);
  if (k >= 8) return run(k);
  return walk(6) + ((run(8) - walk(6)) * (k - 6)) / 2;
}
/** 세기 × 시간 — 두 번을 견줄 때 · 칼로리 비율에 */
export const effort = (machine: CardioMachine, list: readonly CardioVals[]): number => list.reduce((a, v) => a + vo2(machine, v) * v.min, 0);

/** 내 체중 · 내가 넣은 값으로 다시 잰 참고 칼로리 범위(±15%) — 원래 구간의 80kg 기준값에서 세기와 시간만큼 늘리고 줄인다 */
export function cardioKcalRange(c: CardioRoutine, weightKg?: number | null, list: readonly CardioVals[] = c.steps): [number, number] {
  const base = c.kcal80 * (effort(c.machine, list) / effort(c.machine, c.steps)) * ((weightKg && weightKg > 30 ? weightKg : 80) / 80);
  const r10 = (v: number) => Math.round(v / 10) * 10;
  return [r10(base * 0.85), r10(base * 1.15)];
}
/** 걷거나 뛴 거리(km, 소수 한 자리) — 계단 · 자전거는 없다 */
export const cardioKm = (machine: CardioMachine, list: readonly CardioVals[]): number | null =>
  (machine === 'stair' || machine === 'bike' ? null : Math.round(list.reduce((a, v) => a + ((v.kmh ?? 0) * v.min) / 60, 0) * 10) / 10);

/** 시간을 바꾸면 이름의 '30분'이 틀린 말이 된다 — 그때는 이름에서 뺀다 */
export const cardioName = (c: CardioRoutine, list: readonly CardioVals[] = c.steps): string =>
  (cardioMinutes({ steps: list as CardioStep[] }) === cardioMinutes(c) ? c.name : cardioTitle(c));
/** 목록 · 오늘 탭의 이름 — 시간은 옆에 값으로 적으니 뺀다 */
export const cardioTitle = (c: CardioRoutine): string => c.name.replace(/ 30분$/, '');
/** "경사 12 · 시속 4.8" 한 가지면 그대로, 구간이 여럿이면 "속도 6 ↔ 속도 4". say = 번역 */
export const cardioSets = (list: readonly CardioStep[], say: (ko: string) => string = (x) => x): string =>
  [...new Set(list.map((x) => say(x.set)))].join(' ↔ ');

/** 운동 기록에서 유산소를 구분하는 dayIdx(사용자 루틴 -1 과 구분) */
export const CARDIO_DAY_IDX = -2;
