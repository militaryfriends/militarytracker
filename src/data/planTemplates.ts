/**
 * 자동 루틴 템플릿 — "헬스장 정석 루틴" (2026-11-01, 대표 피드백 10/31 3절).
 *
 * 원칙
 *  1. 레벨은 종목이 아니라 강도를 바꾼다(세트 · RIR — src/utils/prescription.ts). 종목은 같은 정석 종목.
 *     예외: 입문자는 바벨 대신 머신 · 덤벨로 시작하는 대체 종목(slot.beginner).
 *  2. 헬스장은 장비가 다 있다고 본다 — 바벨 · 머신 · 케이블 먼저. 맨몸 변형(아처 · 플라이오 · 스파이더맨 · 힌두 푸시업)은 홈트 · 라이브러리에만.
 *  3. 순서: 고중량 복합 → 각도 변화 → 머신 → 고립 → 마무리.
 *  4. 위험 종목(길로틴 프레스 · 비하인드넥 프레스)은 자동 배정하지 않는다(DANGER).
 *  5. 허리 부하 종목(LUMBAR)은 같은 날 1개만, 데드리프트 · 랙풀은 주 1회만.
 *  6. '자동 재구성'은 슬롯 안에서만 바꾼다(opts 의 다른 종목). 순서 · 슬롯 수는 그대로.
 *  7. 영상이 있는 종목을 먼저(같은 슬롯에 영상 있는 대체가 있으면 그걸).
 * 슬롯의 opts 첫 번째가 기본값이다.
 */
import type { Place } from './exercises';

export interface Slot {
  /** 이 자리에 올 수 있는 종목(앞이 기본) */
  opts: string[];
  /** 입문자 대체(바벨 → 머신 · 덤벨). 없으면 opts */
  beginner?: string[];
  /** 6번째 선택 슬롯(카프 · 복근) — 하루 종목 수가 5 를 넘을 때만 */
  optional?: boolean;
  /** 쉬운 대체(12/23) — 푸시업이 아직 어려운 입문자(planner.easyOf)에게 먼저 권하는 종목. 없으면 beginner · opts */
  easy?: string[];
}

export interface DayTemplate {
  id: string;
  name: string;
  focus: string;
  slots: Slot[];
}

/** 자동 배정하지 않는 종목 — 라이브러리 · 자세 가이드에는 남긴다 */
export const DANGER = new Set(['guillotine', 'behindneckpress']);
/** 허리 부하 종목 — 같은 날 1개만 */
export const LUMBAR = new Set(['deadlift', 'rackpull', 'pendlay', 'bbrow', 'goodmorning', 'smithrow', 'sumodeadlift', 'trapbardeadlift']);
/** 주 1회만 */
export const WEEKLY_ONCE = new Set(['deadlift', 'rackpull', 'sumodeadlift', 'trapbardeadlift']);

const S = (opts: string[], beginner?: string[], optional?: boolean, easy?: string[]): Slot => ({ opts, beginner, optional, easy });

// ─── 헬스장 — 부위 데이 ───────────────────────────────────────────────────
// 가슴 순서는 대표가 정한 것: 벤치 → 인클라인 → 프레스 머신 → 플라이 → 딥스
const G_CHEST: DayTemplate = {
  id: 'chest', name: '가슴', focus: '벤치 · 인클라인 · 플라이',
  slots: [
    S(['bench', 'smithbench'], ['dbbench', 'smithbench']),
    S(['inclinebench', 'incdbpress'], ['incdbpress']),
    S(['chestpressmc']),
    S(['pecdeck', 'crossover', 'lowcablefly']),
    S(['dipschest', 'declinebench'], ['dbfly', 'crossover']),
    S(['calfraise', 'cablecrunch', 'legraise'], undefined, true),
  ],
};
const G_BACK: DayTemplate = {
  id: 'back', name: '등', focus: '로우 · 랫풀다운 · 케이블',
  slots: [
    S(['bbrow', 'tbarrow'], ['chestsupportedrow', 'tbarrow']),
    S(['latpull', 'pullup', 'widelatpull'], ['latpull', 'closelatpull']),
    S(['cablerow', 'chestsupportedrow']),
    S(['onearmdbrow', 'dbrow']),
    S(['straightarmpull', 'cablepullover']),
    S(['cablecrunch', 'hanginglegraise', 'plank'], ['plank', 'crunch'], true),
  ],
};
const G_LEGS: DayTemplate = {
  id: 'legs', name: '하체', focus: '스쿼트 · 레그프레스 · 힌지',
  slots: [
    S(['backsquat', 'hacksquat', 'smithsquat'], ['goblet', 'smithsquat']),
    S(['legpress', 'hacksquat']),
    S(['rdlleg', 'hipthrust']),
    S(['legext']),
    S(['legcurl', 'lyinglegcurl', 'seatedlegcurl']),
    S(['calfraise', 'seatedcalf'], undefined, true),
  ],
};
const G_SHOULDERS: DayTemplate = {
  id: 'shoulders', name: '어깨', focus: '프레스 · 측면 · 후면',
  slots: [
    S(['dbshoulderpress', 'ohp', 'smithshoulderpress'], ['smithshoulderpress', 'dbshoulderpress']),
    S(['latraise', 'onearmlatraise']),
    S(['cablelatraise', 'leaninglatraise'], ['cablelatraise']),
    S(['reardeltfly', 'cablereardelt', 'bentoverraise']),
    S(['facepullsh', 'facepull']),
    S(['shrug', 'bbshrug'], undefined, true),
  ],
};
const G_ARMS: DayTemplate = {
  id: 'arms', name: '팔', focus: '이두 · 삼두',
  slots: [
    S(['bbcurl', 'dbcurl']),
    S(['closegripbench', 'skullcrusher'], ['pushdown', 'ropepushdown']),
    S(['hammercurl', 'incdbcurl', 'cablehammer'], ['hammercurl', 'cablecurl']),
    S(['pushdown', 'ropepushdown']),
    S(['ohext', 'ohropeext']),
    S(['cablecrunch', 'legraise'], undefined, true),
  ],
};

// ─── 헬스장 — 분할 데이 ───────────────────────────────────────────────────
const G_PUSH = (v: 'A' | 'B'): DayTemplate => ({
  id: v === 'A' ? 'push' : 'pushB', name: v === 'A' ? '푸시데이' : '푸시 B', focus: '가슴 · 어깨 · 삼두',
  slots: v === 'A'
    ? [S(['bench', 'smithbench'], ['dbbench', 'chestpressmc']), S(['incdbpress', 'inclinebench']), S(['dbshoulderpress', 'ohp', 'smithshoulderpress'], ['smithshoulderpress', 'dbshoulderpress']),
      S(['latraise', 'cablelatraise']), S(['pushdown', 'ropepushdown']), S(['ohext', 'ohropeext'], undefined, true)]
    : [S(['inclinebench', 'incdbpress'], ['incdbpress']), S(['chestpressmc', 'dbbench']), S(['ohp', 'smithshoulderpress', 'dbshoulderpress'], ['smithshoulderpress']),
      S(['cablelatraise', 'latraise']), S(['skullcrusher', 'ohropeext'], ['ropepushdown']), S(['pecdeck', 'crossover'], undefined, true)],
});
const G_PULL = (v: 'A' | 'B'): DayTemplate => ({
  id: v === 'A' ? 'pull' : 'pullB', name: v === 'A' ? '풀데이' : '풀 B', focus: '등 · 이두',
  slots: v === 'A'
    ? [S(['latpull', 'pullup'], ['latpull', 'closelatpull']), S(['bbrow', 'tbarrow'], ['chestsupportedrow']), S(['cablerow', 'chestsupportedrow']),
      S(['facepull', 'reversefly']), S(['bbcurl', 'dbcurl']), S(['hammercurl', 'cablehammer'], undefined, true)]
    : [S(['deadlift', 'rdl'], ['rdl']), S(['pullup', 'latpull'], ['latpull', 'closelatpull']), S(['onearmdbrow', 'cablerow']),
      S(['straightarmpull', 'cablepullover']), S(['incdbcurl', 'cablecurl'], ['cablecurl']), S(['facepull', 'reversefly'], undefined, true)],
});
const G_LEGDAY = (v: 'A' | 'B'): DayTemplate => ({
  // 레그데이 A 에는 코어 종목이 없다 — 이름표만 '하체 · 코어' 였다(12/2 검수 9)
  id: v === 'A' ? 'legs' : 'legsB', name: v === 'A' ? '레그데이' : '레그 B', focus: v === 'A' ? '하체' : '하체 · 코어',
  slots: v === 'A'
    ? [S(['backsquat', 'hacksquat'], ['goblet', 'smithsquat']), S(['rdlleg', 'hipthrust']), S(['legpress', 'hacksquat']),
      S(['legcurl', 'seatedlegcurl']), S(['legext']), S(['calfraise', 'seatedcalf'], undefined, true)]
    : [S(['hacksquat', 'frontsquat', 'smithsquat'], ['legpress', 'smithsquat']), S(['hipthrust', 'glutebridge']), S(['bulgarian', 'walkinglunge'], ['lunge']),
      S(['lyinglegcurl', 'legcurl']), S(['cablecrunch', 'hanginglegraise'], ['plank']), S(['seatedcalf', 'calfraise'], undefined, true)],
});
const G_UPPER = (v: 'A' | 'B'): DayTemplate => ({
  id: v === 'A' ? 'upper' : 'upperB', name: v === 'A' ? '상체' : '상체 B', focus: '가슴 · 등 · 어깨 · 팔',
  slots: v === 'A'
    // 하루 5종목이면 6번째가 빠진다 — 상체 A 는 삼두, 상체 B 는 이두를 5번째에 둬서 한 주에 팔 둘 다 들어가게
    ? [S(['bench', 'smithbench'], ['dbbench', 'chestpressmc']), S(['bbrow', 'tbarrow'], ['chestsupportedrow']), S(['dbshoulderpress', 'ohp', 'smithshoulderpress'], ['smithshoulderpress']),
      S(['latpull', 'pullup'], ['latpull']), S(['pushdown', 'ropepushdown']), S(['bbcurl', 'dbcurl'])]
    : [S(['incdbpress', 'inclinebench']), S(['cablerow', 'chestsupportedrow']), S(['latraise', 'cablelatraise']),
      S(['pullup', 'latpull'], ['latpull', 'closelatpull']), S(['hammercurl', 'incdbcurl']), S(['ohext', 'ohropeext'])],
});
const G_LOWER = (v: 'A' | 'B'): DayTemplate => ({
  id: v === 'A' ? 'lower' : 'lowerB', name: v === 'A' ? '하체' : '하체 B', focus: '하체 · 코어',
  slots: v === 'A'
    ? [S(['backsquat', 'hacksquat'], ['goblet', 'smithsquat']), S(['rdlleg', 'hipthrust']), S(['legext']), S(['legcurl', 'seatedlegcurl']), S(['plank', 'cablecrunch']), S(['calfraise', 'seatedcalf'], undefined, true)]
    : [S(['legpress', 'hacksquat']), S(['hipthrust', 'glutebridge']), S(['bulgarian', 'reverselunge'], ['lunge']), S(['lyinglegcurl', 'legcurl']), S(['hanginglegraise', 'cablecrunch'], ['legraise']), S(['seatedcalf', 'calfraise'], undefined, true)],
});

// ─── 홈트 — 맨몸 · 덤벨 · 밴드 ─────────────────────────────────────────────
/** 푸시업 칸의 쉬운 대체 — 무릎 푸시업 → 인클라인 푸시업(의자 · 벤치에 손) */
const EASY_PUSH = ['kneepushup', 'inclinepushup'];
const H_PUSH: DayTemplate = {
  id: 'homePush', name: '홈 푸시', focus: '가슴 · 어깨 · 삼두',
  slots: [S(['pushup', 'dbbench', 'floorpress'], undefined, false, EASY_PUSH), S(['incdbpress', 'declinepushup'], ['incdbpress', 'inclinepushup']), S(['dbshoulderpress', 'pikepushupsh'], ['dbshoulderpress']),
    S(['latraise', 'bandedlatraise']), S(['benchdip', 'ohext'], ['ohext', 'kickback']), S(['diamondpushup', 'kickback'], ['kickback'], true)],
};
const H_PULL: DayTemplate = {
  id: 'homePull', name: '홈 풀', focus: '등 · 이두',
  slots: [S(['invertedrow', 'chinup'], ['invertedrow', 'dbrow']), S(['onearmdbrow', 'dbrow']), S(['bandedpulldown', 'reversefly']),
    S(['facepull', 'reversefly']), S(['dbcurl', 'hammercurl']), S(['hammercurl', 'concentrationcurl'], undefined, true)],
};
const H_LEGS: DayTemplate = {
  id: 'homeLegs', name: '홈 레그', focus: '하체 · 코어',
  // '하체 · 코어' 인데 코어가 6번째(빠질 수 있는 칸)라 5종목 날엔 코어가 없었다 — 코어를 앞으로, 종아리를 빠질 수 있는 칸으로(12/2 검수 9)
  slots: [S(['dbsquat', 'goblet', 'bwsquat'], ['bwsquat', 'goblet']), S(['bulgarian', 'reverselunge'], ['lunge', 'reverselunge']), S(['rdl', 'sldl'], ['glutebridge']),
    S(['glutebridge', 'hipthrust']), S(['plank', 'deadbug']), S(['calfraise'], undefined, true)],
};
/** 주 4일 홈의 두 번째 하체 날 — 홈 하체와 거의 같았다(12/2 검수 9). 한 다리 · 뒤쪽 위주로 */
const H_LEGS_B: DayTemplate = {
  id: 'homeLegsB', name: '홈 하체 B', focus: '하체 · 코어',
  slots: [S(['bulgarian', 'stepup'], ['reverselunge', 'stepup']), S(['sldl', 'rdl'], ['glutebridge']), S(['stepup', 'lunge'], ['lunge']),
    S(['hipthrust', 'glutebridge']), S(['deadbug', 'plank']), S(['calfraise'], undefined, true)],
};
const H_UPPER: DayTemplate = {
  id: 'homeUpper', name: '홈 상체', focus: '가슴 · 등 · 어깨',
  slots: [S(['pushup', 'dbbench'], undefined, false, EASY_PUSH), S(['invertedrow', 'onearmdbrow'], ['onearmdbrow']), S(['dbshoulderpress']), S(['bandedpulldown', 'dbrow']), S(['dbcurl', 'hammercurl']), S(['ohext', 'benchdip'], ['ohext'], true)],
};
/**
 * 주 4일 홈의 두 번째 상체 날(2027-01-01 대표 "네") — 전에는 이 자리가 홈 푸시라 한 주에 당기는 날이 하나도 없었다(밀기 17세트 · 당기기 6세트).
 * 헬스장 상체 B 와 같은 짜임: 인클라인 → 로우 → 레터럴 → 당기기 하나 더 → 삼두. 이두는 상체 A 에 있다
 */
const H_UPPER_B: DayTemplate = {
  id: 'homeUpperB', name: '홈 상체 B', focus: '가슴 · 등 · 어깨 · 팔',
  slots: [S(['incdbpress', 'declinepushup'], ['incdbpress', 'inclinepushup'], false, ['inclinepushup', 'kneepushup']), S(['onearmdbrow', 'chinup', 'invertedrow'], ['onearmdbrow', 'invertedrow']), S(['latraise', 'bandedlatraise']),
    S(['bandedpulldown', 'dbrow', 'reversefly']), S(['ohext', 'benchdip'], ['ohext', 'kickback']), S(['hammercurl', 'concentrationcurl'], undefined, true)],
};
const H_LOWER: DayTemplate = {
  id: 'homeLower', name: '홈 하체', focus: '하체 · 코어',
  slots: [S(['goblet', 'dbsquat'], ['bwsquat']), S(['rdl', 'sldl'], ['glutebridge']), S(['reverselunge', 'stepup']), S(['glutebridge', 'hipthrust']), S(['plank', 'deadbug']), S(['calfraise'], undefined, true)],
};

// ─── 주 1일 · 주 7일(12/23) ───────────────────────────────────────────────
/** 주 1일 — 하루에 큰 부위를 한 번씩 */
const G_FULL: DayTemplate = {
  id: 'full', name: '전신', focus: '하체 · 가슴 · 등 · 어깨',
  slots: [S(['backsquat', 'legpress', 'hacksquat'], ['legpress', 'goblet']), S(['bench', 'chestpressmc'], ['chestpressmc', 'dbbench']), S(['latpull', 'cablerow'], ['latpull']),
    S(['dbshoulderpress', 'smithshoulderpress'], ['smithshoulderpress', 'dbshoulderpress']), S(['rdlleg', 'legcurl'], ['legcurl']), S(['plank', 'cablecrunch'], undefined, true)],
};
const H_FULL: DayTemplate = {
  id: 'homeFull', name: '홈 전신', focus: '하체 · 가슴 · 등 · 어깨',
  slots: [S(['goblet', 'dbsquat', 'bwsquat'], ['bwsquat', 'goblet']), S(['pushup', 'dbbench'], undefined, false, EASY_PUSH), S(['onearmdbrow', 'invertedrow', 'bandedpulldown']),
    S(['dbshoulderpress', 'pikepushupsh']), S(['glutebridge', 'rdl']), S(['plank', 'deadbug'], undefined, true)],
};
/** 주 7일의 일곱째 날 — 큰 근육은 쉬고 코어 · 작은 부위만 가볍게 */
const G_CORE: DayTemplate = {
  id: 'core', name: '코어 · 보강', focus: '복근 · 어깨 후면 · 종아리',
  slots: [S(['cablecrunch', 'crunch']), S(['hanginglegraise', 'legraise'], ['legraise']), S(['plank', 'sideplank']), S(['facepull', 'reversefly']), S(['calfraise', 'seatedcalf']), S(['latraise', 'cablelatraise'], undefined, true)],
};
const H_CORE: DayTemplate = {
  id: 'homeCore', name: '홈 코어 · 보강', focus: '복근 · 엉덩이 · 종아리',
  slots: [S(['plank']), S(['legraise', 'crunch']), S(['deadbug', 'bicyclecrunch']), S(['sideplank', 'mountainclimber']), S(['glutebridge']), S(['calfraise'], undefined, true)],
};

/**
 * 주 N일 × 장소 × 레벨 → 데이 템플릿.
 * canPull: 집에서 당기는 종목을 할 기구(덤벨 · 밴드 · 턱걸이바)가 있나. 없으면 주 4일의 셋째 날을 홈 푸시로 둔다 —
 * 상체 B 로 두면 로우 칸이 다 비어 상체 A 와 똑같은 날이 되고 가슴만 줄어든다(2027-01-01). 회원 정보로 고를 때는 planner.splitFor
 */
export function splitTemplates(place: Place, days: number, level: 1 | 2 | 3, canPull = true): DayTemplate[] {
  const d = Math.min(7, Math.max(1, Math.round(days)));
  if (place === 'home') {
    if (d === 1) return [H_FULL];
    if (d === 7) return [H_PUSH, H_PULL, H_LEGS, H_PUSH, H_PULL, H_LEGS, H_CORE];
    if (d === 2) return [H_UPPER, H_LOWER];
    if (d === 3) return [H_PUSH, H_PULL, H_LEGS];
    if (d === 4) return [H_UPPER, H_LOWER, canPull ? H_UPPER_B : H_PUSH, H_LEGS_B];
    if (d === 5) return [H_PUSH, H_PULL, H_LEGS, H_UPPER, H_LOWER];
    return [H_PUSH, H_PULL, H_LEGS, H_PUSH, H_PULL, H_LEGS];
  }
  // 입문도 같은 분할 · 같은 정석 종목 — 바벨 슬롯만 머신 · 덤벨 대체(slot.beginner), 세트 · 여유 횟수로 강도를 낮춘다(10/31 3절 원칙 1)
  if (d === 1) return [G_FULL];
  if (d === 7) return [G_PUSH('A'), G_PULL('A'), G_LEGDAY('A'), G_PUSH('B'), G_PULL('B'), G_LEGDAY('B'), G_CORE];
  if (d === 2) return [G_UPPER('A'), G_LOWER('A')];
  if (d === 3) return [G_PUSH('A'), G_PULL('A'), G_LEGDAY('A')];
  if (d === 4) return [G_UPPER('A'), G_LOWER('A'), G_UPPER('B'), G_LOWER('B')];
  if (d === 5) return [G_CHEST, G_BACK, G_LEGS, G_SHOULDERS, G_ARMS];
  return [G_PUSH('A'), G_PULL('A'), G_LEGDAY('A'), G_PUSH('B'), G_PULL('B'), G_LEGDAY('B')];
}

/** 분할 이름(설명용) */
export function splitLabel(place: Place, days: number, level: 1 | 2 | 3): string {
  const d = Math.min(7, Math.max(1, Math.round(days)));
  if (d === 1) return place === 'home' ? '홈 전신' : '전신';
  if (d === 7) return place === 'home' ? '홈 푸시 · 풀 · 레그 × 2 + 코어' : '푸시 · 풀 · 레그 × 2 + 코어';
  // 5일 = 푸시 · 풀 · 레그 + 상체 · 하체, 6일 = × 2 — 예전엔 셋 다 '홈 푸시 · 풀 · 레그'로 나왔다(12/24 표기 점검)
  if (place === 'home') return d === 2 ? '홈 상하체 2분할' : d === 4 ? '홈 상하체 2분할 × 2' : d === 5 ? '홈 푸시 · 풀 · 레그 + 상하체' : d === 6 ? '홈 푸시 · 풀 · 레그 × 2' : '홈 푸시 · 풀 · 레그';
  return d === 2 ? '상하체 2분할' : d === 3 ? '푸시 · 풀 · 레그' : d === 4 ? '상하체 2분할 × 2' : d === 5 ? '부위별 5분할' : '푸시 · 풀 · 레그 × 2';
}

/** 자동 루틴 템플릿 어딘가의 슬롯 후보인 종목 전체(장소별) — 가진 기구로 슬롯이 비면 이 안에서만 대체한다 */
const SLOT_IDS = new Map<Place, Set<string>>();
export function allSlotIds(place: Place): Set<string> {
  let set = SLOT_IDS.get(place);
  if (!set) {
    set = new Set<string>();
    for (const d of [1, 2, 3, 4, 5, 6, 7]) for (const lv of [1, 2, 3] as const)
      for (const t of splitTemplates(place, d, lv)) for (const sl of t.slots) for (const id of [...sl.opts, ...(sl.beginner ?? []), ...(sl.easy ?? [])]) set.add(id);
    SLOT_IDS.set(place, set);
  }
  return set;
}
