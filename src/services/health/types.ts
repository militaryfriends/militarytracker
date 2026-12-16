/**
 * 건강 앱 연동 — 플랫폼마다 다른 모듈을 같은 모양으로 감싼다.
 *   iOS     Apple 건강(HealthKit)      impl.ios.ts
 *   Android Health Connect            impl.android.ts
 *   웹 · 옛 빌드                         impl.ts (아무것도 안 함)
 * 워치(Apple Watch · 갤럭시 워치 · 가민 · 핏빗 …)는 각자 이 두 곳에 기록을 쌓으므로 이 연동 하나로 함께 읽힌다.
 */

/** ok = 쓸 수 있음 · install = Health Connect 설치 필요 · update = 업데이트 필요 · no = 이 기기에서 못 씀 */
export type HealthAvail = 'ok' | 'install' | 'update' | 'no';

export interface HealthWeight {
  kg: number;
  /** 잰 시각(ISO) */
  at: string;
}

export interface HealthToday {
  steps: number | null;
  /** 활동 칼로리(kcal) — 기초 대사는 뺀 값 */
  activeKcal: number | null;
}

export interface HealthHeart {
  avg: number;
  max: number;
}

/**
 * 온보딩을 미리 채울 값(12/16) — 없으면 null. 키 · 체지방 · 생일 · 성별은 1.1.3 빌드(nativeRev 5)의 권한부터.
 * 안드로이드(Health Connect)는 생일 · 성별이 없다.
 */
export interface HealthProfile {
  weight: { kg: number; at: string } | null;
  heightCm: number | null;
  birthYear: number | null;
  sex: 'male' | 'female' | null;
  /** 체중계 · 인바디 앱이 남긴 체지방률 */
  bodyFat: { pct: number; at: string } | null;
}

/** 최근 생활 — 화면 카드용(저장 · AI 전송 안 함) */
export interface HealthDays {
  /** 걸음이 있는 날의 하루 평균(최근 30일) */
  stepsAvg: number | null;
  /** 걸음이 기록된 날 수 */
  stepDays: number;
  /** 어젯밤 잠(분) — 1.1.3 권한부터 */
  sleepMin: number | null;
}

/** strength = 근력 · walk = 인클라인 걷기 · stair = 천국의 계단 · run = 트레드밀 */
export type WorkoutKind = 'strength' | 'walk' | 'stair' | 'run';

export interface HealthImpl {
  /** apple = Apple 건강 · hc = Health Connect · null = 없음 */
  kind: 'apple' | 'hc' | null;
  available(): Promise<HealthAvail>;
  /** 권한 창을 띄운다. 하나라도 허락받았으면 true (iOS 는 읽기 허락 여부를 알려 주지 않아 창이 끝나면 true) */
  connect(): Promise<boolean>;
  weightsSince(since: Date): Promise<HealthWeight[]>;
  today(): Promise<HealthToday>;
  heartRate(start: Date, end: Date): Promise<HealthHeart | null>;
  profile(): Promise<HealthProfile>;
  days(): Promise<HealthDays>;
  /** 끝낸 운동 한 번을 기록한다 */
  saveWorkout(kind: WorkoutKind, start: Date, end: Date, title: string): Promise<boolean>;
  /** 권한을 바꾸는 곳(iOS 는 건강 앱 안이라 열 수 없어 false) */
  openSettings(): boolean;
}
