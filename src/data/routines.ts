/**
 * 루틴 프리셋
 * 탐색 흐름:  루틴 목록 → 루틴(푸시풀레그) → 데이(푸시데이) → 운동 종목
 *
 * 두 종류(2026-11-28 대표 결정)
 *  · 분할 루틴(kind 없음): 일주일을 짜 준다 → '내 플랜으로 바꾸기' = 플랜 전체 교체. 둘러보기 맨 위.
 *  · 부위 집중 루틴(kind 'focus'): 운동하는 날 끝에 얹는 2~5동작 → '○○데이에 붙이기' 또는 '지금 한 번만 하기'. 플랜은 그대로.
 *    주제는 목적별 루틴 계정(fitonomy.coach 등)에서 많이 찾는 것들을 골라 우리 종목으로 다시 짰다 — 문구 · 구성은 우리 것,
 *    효과를 약속하는 말 대신 어디에 관여하는지만 쓴다.
 */
import { Exercise, exByIds, Place } from './exercises';
import { t } from '../i18n';

export interface RoutineDay {
  id: string;
  name: string;
  focus: string;
  desc: string;
  exIds: string[];
}

export interface Routine {
  id: string;
  name: string;
  short: string;
  subtitle: string;
  desc: string;
  daysPerWeek: number;
  level: 1 | 2 | 3;
  place: Place[];
  tags: string[];
  days: RoutineDay[];
  /** 없으면 분할 루틴 */
  kind?: 'focus';
  /** 부위 집중 루틴 묶음(둘러보기 소제목) */
  group?: FocusGroup;
  /** 붙이기 좋은 요일의 부위 낱말(utils/planAddons suggestDay) */
  attach?: string[];
  /** 따로 하루를 잡는 편 — '지금 한 번만 하기'를 기본 버튼으로 */
  nowFirst?: boolean;
  /** 이름에 시간을 건 루틴 — 시작할 때 이 시간(분) 안에 들어오게 휴식부터 맞춘다(utils/todayFit.ts). '짧게 20분'이 실제로는 25분이었다(12/25) */
  minutes?: number;
}

export type FocusGroup = '등' | '가슴' | '어깨' | '팔' | '하체' | '코어' | '홈트' | '몸풀기' | '상황별';
export const FOCUS_GROUPS: readonly FocusGroup[] = ['등', '가슴', '어깨', '팔', '하체', '코어', '홈트', '몸풀기', '상황별'];
/** 집에서 하는 사람에게는 홈트 · 몸풀기 묶음이 먼저(2027-01-01 대표 "홈트하시는 분들을 우리가 과소 평가했어") */
export const groupsFor = (place?: Place): readonly FocusGroup[] =>
  place === 'home' ? ['홈트', '몸풀기', ...FOCUS_GROUPS.filter((g) => g !== '홈트' && g !== '몸풀기')] : FOCUS_GROUPS;

export const ROUTINES: Routine[] = [
  {
    id: 'ppl',
    name: '푸시 풀 레그',
    short: 'PPL',
    subtitle: '주 3일 · 미는 동작 / 당기는 동작 / 하체',
    desc: '미는 동작 · 당기는 동작 · 하체로 나눈 3분할. 주 3일이면 한 부위를 주 1회 운동합니다.',
    daysPerWeek: 3,
    // 바벨 스쿼트·바벨로우·풀업이 들어가는 구성이라 입문(1)이 아니라 중급으로 표기한다.
    // 입문자는 recommendRoutine 이 fullbody 로 보낸다.
    level: 2,
    place: ['gym'],
    tags: ['3분할', '헬스장', '밸런스'],
    days: [
      {
        id: 'push',
        name: '푸시데이',
        focus: '가슴 · 어깨 · 삼두',
        desc: '몸에서 바깥으로 미는 동작. 큰 근육(가슴)부터 작은 근육(삼두) 순서로 배치합니다.',
        exIds: ['bench', 'incdbpress', 'dbshoulderpress', 'latraise', 'pushdown', 'ohext'],
      },
      {
        id: 'pull',
        name: '풀데이',
        focus: '등 · 이두',
        desc: '몸쪽으로 당기는 동작. 수직 당기기와 수평 당기기를 함께 넣어 광배와 등 두께를 같이 키웁니다.',
        exIds: ['pullup', 'bbrow', 'cablerow', 'facepull', 'bbcurl', 'hammercurl'],
      },
      {
        id: 'legs',
        name: '레그데이',
        focus: '하체 · 코어',
        desc: '스쿼트 계열 + 힌지 계열을 한 번씩. 마지막에 종아리와 코어로 마무리합니다.',
        exIds: ['backsquat', 'rdlleg', 'legpress', 'legcurl', 'calfraise', 'plank'],
      },
    ],
  },
  {
    id: 'ppl6',
    name: '푸시 풀 레그 6일',
    short: 'PPL×2',
    subtitle: '주 6일 · 더블 PPL',
    desc: 'PPL을 주 2회전 돌리는 고빈도 루틴. A/B 세션의 종목을 다르게 구성해 중복 피로를 줄였습니다.',
    daysPerWeek: 6,
    level: 3,
    place: ['gym'],
    tags: ['6분할', '고빈도', '상급'],
    days: [
      { id: 'pushA', name: '푸시 A', focus: '가슴 중심', desc: '수평 프레스 위주의 푸시 세션.', exIds: ['bench', 'incdbpress', 'dbshoulderpress', 'latraise', 'ropepushdown'] },
      { id: 'pullA', name: '풀 A', focus: '등 두께 중심', desc: '데드리프트로 후면사슬을 열고 수평 당기기를 더합니다.', exIds: ['deadlift', 'pullup', 'cablerow', 'facepull', 'bbcurl'] },
      { id: 'legA', name: '레그 A', focus: '대퇴사두 중심', desc: '스쿼트 계열로 앞벅지에 집중합니다.', exIds: ['backsquat', 'legpress', 'legcurl', 'calfraise', 'hanginglegraise'] },
      { id: 'pushB', name: '푸시 B', focus: '어깨 중심', desc: '인클라인과 측면삼각에 볼륨을 더한 세션.', exIds: ['inclinebench', 'dbbench', 'arnold', 'cablelatraise', 'skullcrusher'] },
      { id: 'pullB', name: '풀 B', focus: '광배 중심', desc: '수직 당기기와 단일 팔 동작으로 좌우 불균형을 잡습니다.', exIds: ['latpull', 'bbrow', 'onearmdbrow', 'reversefly', 'incdbcurl'] },
      { id: 'legB', name: '레그 B', focus: '둔근 · 햄스트링', desc: '힌지와 런지 계열로 후면과 단일 다리를 공략합니다.', exIds: ['frontsquat', 'rdlleg', 'bulgarian', 'seatedcalf', 'cablecrunch'] },
    ],
  },
  {
    id: 'upperlower',
    name: '상하체 2분할',
    short: 'U/L',
    subtitle: '주 4일 · 상체 / 하체',
    desc: '주 4일로 각 부위를 주 2회씩. 중급자에게 무난한 구성입니다.',
    daysPerWeek: 4,
    level: 2,
    place: ['gym'],
    tags: ['2분할', '주4일', '효율'],
    days: [
      { id: 'upperA', name: '상체 A', focus: '가슴 · 등 · 어깨', desc: '수평 프레스와 수평 로우를 짝지어 배치합니다.', exIds: ['bench', 'bbrow', 'dbshoulderpress', 'latpull', 'bbcurl', 'pushdown'] },
      { id: 'lowerA', name: '하체 A', focus: '대퇴사두 중심', desc: '스쿼트를 메인으로 두고 보조 종목을 더합니다.', exIds: ['backsquat', 'rdlleg', 'legext', 'legcurl', 'calfraise'] },
      { id: 'upperB', name: '상체 B', focus: '인클라인 · 수직 당기기', desc: 'A와 각도를 바꿔 같은 부위를 다른 결로 자극합니다.', exIds: ['inclinebench', 'cablerow', 'latraise', 'pullup', 'hammercurl', 'ohext'] },
      { id: 'lowerB', name: '하체 B', focus: '둔근 · 햄스트링', desc: '힙 힌지와 단일 다리 위주로 구성합니다.', exIds: ['legpress', 'hipthrust', 'bulgarian', 'seatedcalf', 'hanginglegraise'] },
    ],
  },
  {
    id: 'ul2',
    name: '상하체 2일',
    short: '2일',
    subtitle: '주 2일 · 상체 / 하체',
    desc: '바쁜 주에 맞춘 최소 루틴. 상체 하루 · 하체 하루로 큰 근육을 모두 한 번씩 자극합니다.',
    daysPerWeek: 2,
    level: 1,
    place: ['gym'],
    tags: ['2분할', '주2일', '바쁜 주'],
    days: [
      { id: 'upper2', name: '상체', focus: '가슴 · 등 · 어깨 · 팔', desc: '미는 동작과 당기는 동작을 짝지어 배치합니다.', exIds: ['bench', 'latpull', 'dbshoulderpress', 'cablerow', 'bbcurl', 'pushdown'] },
      { id: 'lower2', name: '하체', focus: '하체 · 코어', desc: '스쿼트와 힌지를 하나씩, 고립 종목으로 마무리합니다.', exIds: ['backsquat', 'rdlleg', 'legpress', 'legcurl', 'calfraise'] },
    ],
  },
  {
    id: 'bro5',
    name: '부위별 5분할',
    short: '5분할',
    subtitle: '주 5일 · 가슴 / 등 / 하체 / 어깨 / 팔',
    desc: '하루에 한 부위를 집중적으로 터는 고전 분할. 볼륨은 높지만 부위당 빈도는 낮습니다.',
    daysPerWeek: 5,
    level: 2,
    place: ['gym'],
    tags: ['5분할', '고볼륨', '부위별'],
    days: [
      { id: 'chest', name: '가슴', focus: '벤치 · 인클라인 · 플라이', desc: '고중량 프레스 → 각도 변화 → 머신 → 플라이 → 딥스 순서로 가슴 전 영역을 덮습니다.', exIds: ['bench', 'inclinebench', 'chestpressmc', 'pecdeck', 'dipschest'] },
      { id: 'back', name: '등', focus: '로우 · 랫풀다운 · 케이블', desc: '바벨로우로 두께를 먼저 잡고 수직 · 수평 당기기를 더합니다.', exIds: ['bbrow', 'latpull', 'cablerow', 'onearmdbrow', 'straightarmpull'] },
      { id: 'legs', name: '하체', focus: '스쿼트 · 레그프레스 · 힌지', desc: '스쿼트 · 힌지 · 고립을 한 세션에 담습니다.', exIds: ['backsquat', 'legpress', 'rdlleg', 'legext', 'legcurl', 'calfraise'] },
      { id: 'shoulders', name: '어깨', focus: '전·측·후면 삼각', desc: '프레스 1개 + 측면 두 번 + 후면으로 삼각근을 두릅니다.', exIds: ['dbshoulderpress', 'latraise', 'cablelatraise', 'reardeltfly', 'facepullsh'] },
      { id: 'arms', name: '팔', focus: '이두 · 삼두', desc: '이두와 삼두를 번갈아 수행하면 밀도가 올라갑니다.', exIds: ['bbcurl', 'closegripbench', 'hammercurl', 'pushdown', 'ohext'] },
    ],
  },
  {
    id: 'fullbody',
    name: '전신 3일',
    short: '전신',
    subtitle: '주 3일 · 입문자 전신 루틴',
    desc: '한 세션에 전신을 고루 자극합니다. 운동 경력 3개월 미만이라면 여기서 시작하세요.',
    daysPerWeek: 3,
    level: 1,
    place: ['gym'],
    tags: ['입문', '전신', '주3일'],
    days: [
      { id: 'fullA', name: '전신 A', focus: '스쿼트 · 프레스 · 로우', desc: '기본 패턴을 하나씩 익히는 세션.', exIds: ['goblet', 'dbbench', 'onearmdbrow', 'dbshoulderpress', 'plank'] },
      { id: 'fullB', name: '전신 B', focus: '머신 위주', desc: '머신 중심으로 안전하게 무게를 올립니다.', exIds: ['legpress', 'chestpressmc', 'latpull', 'latraise', 'deadbug'] },
      { id: 'fullC', name: '전신 C', focus: '런지 · 케이블', desc: '단일 다리와 케이블로 균형과 가동범위를 채웁니다.', exIds: ['lunge', 'inclinepushup', 'cablerow', 'facepull', 'crunch'] },
    ],
  },
  {
    id: 'home3',
    name: '홈트 3일',
    short: '홈트',
    subtitle: '주 3일 · 맨몸 + 덤벨 + 밴드',
    desc: '집에서 덤벨 한 쌍과 밴드만으로 돌리는 푸시·풀·레그. 장비가 없으면 맨몸 대체 동작을 사용합니다.',
    daysPerWeek: 3,
    level: 1,
    place: ['home'],
    tags: ['홈트', '맨몸', '덤벨'],
    days: [
      { id: 'homePush', name: '홈 푸시', focus: '가슴 · 어깨 · 삼두', desc: '푸시업 변형을 축으로 어깨와 삼두를 더합니다.', exIds: ['pushup', 'incdbpress', 'dbshoulderpress', 'latraise', 'benchdip'] },
      { id: 'homePull', name: '홈 풀', focus: '등 · 이두', desc: '인버티드 로우와 밴드로 당기는 볼륨을 채웁니다.', exIds: ['invertedrow', 'onearmdbrow', 'bandedpulldown', 'facepull', 'dbcurl'] },
      { id: 'homeLegs', name: '홈 레그', focus: '하체 · 코어', desc: '단일 다리 동작으로 맨몸에서도 충분한 강도를 만듭니다.', exIds: ['bwsquat', 'bulgarian', 'glutebridge', 'calfraise', 'plank'] },
    ],
  },
  {
    id: 'homebw3',
    name: '맨몸 홈트 3일',
    short: '맨몸',
    subtitle: '주 3일 · 기구 없이',
    desc: '기구가 하나도 없어도 되는 일주일. 매트, 튼튼한 의자, 흔들리지 않는 책상만 있으면 됩니다.',
    daysPerWeek: 3,
    level: 1,
    place: ['home'],
    tags: ['홈트', '맨몸'],
    days: [
      { id: 'bwUpper', name: '맨몸 상체', focus: '가슴 · 등 · 어깨 · 삼두', desc: '푸시업으로 밀고 책상 아래에서 당깁니다.', exIds: ['pushup', 'invertedrow', 'pikepushupsh', 'benchdip', 'plankshouldertap'] },
      { id: 'bwLower', name: '맨몸 하체', focus: '하체 · 엉덩이', desc: '한 다리씩 쓰는 동작으로 맨몸에서도 강도를 만듭니다.', exIds: ['bwsquat', 'reverselunge', 'glutebridge', 'sidelunge', 'calfraise'] },
      { id: 'bwFull', name: '맨몸 전신', focus: '전신 · 코어', desc: '가볍게 온몸을 쓰고 코어로 마무리합니다.', exIds: ['stepup', 'widepushup', 'invertedrow', 'birddog', 'bicyclecrunch'] },
    ],
  },
  {
    id: 'homeband3',
    name: '밴드 홈트 3일',
    short: '밴드',
    subtitle: '주 3일 · 밴드 하나로',
    desc: '긴 밴드 하나로 밀기 · 당기기 · 하체. 밴드를 걸 튼튼한 자리가 필요합니다.',
    daysPerWeek: 3,
    level: 1,
    place: ['home'],
    tags: ['홈트', '밴드'],
    days: [
      { id: 'bandPush', name: '밴드 밀기', focus: '가슴 · 어깨 · 삼두', desc: '가슴부터 밀고 어깨와 삼두로 이어 갑니다.', exIds: ['bandedchestpress', 'pushup', 'bandedshoulderpress', 'bandedlatraise', 'bandedpushdown'] },
      { id: 'bandPull', name: '밴드 당기기', focus: '등 · 이두', desc: '당길 때 날개뼈부터 모읍니다.', exIds: ['bandedrow', 'bandedpulldown', 'bandfacepull', 'bandedcurl'] },
      { id: 'bandLower', name: '밴드 하체 · 코어', focus: '하체 · 코어', desc: '맨몸 스쿼트로 시작해 밴드로 엉덩이와 코어를 씁니다.', exIds: ['bwsquat', 'hipabduction', 'glutekickback', 'glutebridge', 'bandpallof'] },
    ],
  },
  {
    id: 'split3',
    name: '3분할',
    short: '3분할',
    subtitle: '주 3일 · 가슴·삼두 / 등·이두 / 하체·어깨',
    desc: '같이 쓰이는 근육끼리 묶은 고전 3분할. 미는 날 · 당기는 날 · 하체 날 순서로 돌립니다.',
    daysPerWeek: 3,
    level: 2,
    place: ['gym'],
    tags: ['3분할', '헬스장', '고전'],
    days: [
      { id: 'chesttri', name: '가슴·삼두', focus: '가슴 · 삼두', desc: '가슴 프레스로 시작해 삼두로 마무리합니다.', exIds: ['bench', 'incdbpress', 'crossover', 'ropepushdown', 'ohext'] },
      { id: 'backbi', name: '등·이두', focus: '등 · 이두', desc: '수직 · 수평 당기기 후 이두.', exIds: ['latpull', 'bbrow', 'cablerow', 'bbcurl', 'hammercurl'] },
      { id: 'legsh', name: '하체·어깨', focus: '하체 · 어깨', desc: '하체를 먼저 하고 어깨로 마무리합니다.', exIds: ['backsquat', 'legpress', 'legcurl', 'ohp', 'latraise'] },
    ],
  },
  {
    id: 'split4',
    name: '4분할',
    short: '4분할',
    subtitle: '주 4일 · 가슴 / 등 / 하체 / 어깨·팔',
    desc: '하루 한두 부위에 볼륨을 몰아 주는 4분할. 부위당 주 1회, 회복 시간이 깁니다.',
    daysPerWeek: 4,
    level: 2,
    place: ['gym'],
    tags: ['4분할', '헬스장', '부위별'],
    days: [
      { id: 'chest', name: '가슴', focus: '가슴', desc: '프레스 두 가지와 플라이 · 딥스.', exIds: ['bench', 'incdbpress', 'dbfly', 'dipschest'] },
      { id: 'back', name: '등', focus: '등', desc: '수직 당기기 둘, 수평 당기기 둘.', exIds: ['pullup', 'bbrow', 'latpull', 'cablerow'] },
      { id: 'legs', name: '하체', focus: '하체', desc: '스쿼트 · 힌지 · 런지 · 종아리.', exIds: ['backsquat', 'rdlleg', 'legpress', 'lunge', 'calfraise'] },
      { id: 'armsh', name: '어깨·팔', focus: '어깨 · 이두 · 삼두', desc: '어깨 프레스 · 레이즈 후 이두 · 삼두.', exIds: ['ohp', 'latraise', 'reardeltfly', 'bbcurl', 'ropepushdown'] },
    ],
  },
  {
    id: 'core',
    name: '코어 A · B',
    short: '코어',
    subtitle: '2세션 · 주 2~3회',
    desc: 'A는 위아래 복근, B는 회전 · 버티기. 두 세션을 서로 다른 날에 붙여 번갈아 합니다.',
    daysPerWeek: 2,
    level: 1,
    place: ['gym', 'home'],
    tags: ['코어', '복근', '옆구리'],
    kind: 'focus',
    group: '코어',
    attach: ['코어', '하체'],
    days: [
      { id: 'coreA', name: '코어 A', focus: '상복부 · 하복부', desc: '위아래 복직근을 번갈아 자극합니다.', exIds: ['crunch', 'legraise', 'plank', 'bicyclecrunch', 'deadbug'] },
      { id: 'coreB', name: '코어 B', focus: '복사근 · 안정화', desc: '회전과 버티기 위주의 세션.', exIds: ['sideplank', 'russiantwist', 'hollowhold', 'pallofpress', 'flutterkick'] },
    ],
  },
  {
    id: 'f-lat-width', kind: 'focus', group: '등', attach: ['등'],
    name: '넓은 등 · 광배', short: '광배', subtitle: '4동작 · 주 1~2회',
    desc: '풀업으로 시작해 랫풀다운 · 스트레이트암 풀다운으로. 팔꿈치를 옆구리 쪽으로 끌어내리며 광배 너비에 집중합니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['등', '광배', '너비', '랫풀다운', '풀업', '턱걸이'],
    days: [{ id: 'main', name: '넓은 등 · 광배', focus: '넓은 등 · 광배', desc: '풀업으로 시작해 랫풀다운 · 스트레이트암 풀다운으로. 팔꿈치를 옆구리 쪽으로 끌어내리며 광배 너비에 집중합니다.', exIds: ['pullup', 'widelatpull', 'straightarmpull'] }],
  },
  {
    id: 'f-back-thick', kind: 'focus', group: '등', attach: ['등'],
    name: '등 두께', short: '두께', subtitle: '4동작 · 주 1~2회',
    desc: '몸 쪽으로 당기는 수평 당기기 위주. 허리에 부담이 큰 바벨로우는 하나만 넣고, 나머지는 몸을 받친 로우로 날개뼈를 모읍니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['등', '두께', '로우', '중부'],
    days: [{ id: 'main', name: '등 두께', focus: '등 두께', desc: '몸 쪽으로 당기는 수평 당기기 위주. 허리에 부담이 큰 바벨로우는 하나만 넣고, 나머지는 몸을 받친 로우로 날개뼈를 모읍니다.', exIds: ['bbrow', 'chestsupportedrow', 'cablerow', 'onearmdbrow'] }],
  },
  {
    id: 'f-traps', kind: 'focus', group: '등', attach: ['등'],
    name: '승모 · 윗등', short: '승모', subtitle: '4동작 · 주 1~2회',
    desc: '위 · 가운데 승모를 나눠서. 으쓱하는 동작과 뒤로 당기는 동작을 같이 넣었습니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['등', '승모', '윗등', '슈러그', '목'],
    days: [{ id: 'main', name: '승모 · 윗등', focus: '승모 · 윗등', desc: '위 · 가운데 승모를 나눠서. 으쓱하는 동작과 뒤로 당기는 동작을 같이 넣었습니다.', exIds: ['bbshrug', 'seatedshrug', 'facepull', 'reversefly'] }],
  },
  {
    id: 'f-db-back', kind: 'focus', group: '등', attach: ['등'],
    name: '덤벨로 등', short: '덤벨등', subtitle: '4동작 · 주 1~2회',
    desc: '덤벨 한 쌍으로 광배 · 승모 · 후면 어깨까지. 머신이 없는 날이나 집에서도 됩니다.',
    daysPerWeek: 1, level: 1, place: ['gym', 'home'], tags: ['등', '덤벨', '홈트', '승모'],
    days: [{ id: 'main', name: '덤벨로 등', focus: '덤벨로 등', desc: '덤벨 한 쌍으로 광배 · 승모 · 후면 어깨까지. 머신이 없는 날이나 집에서도 됩니다.', exIds: ['onearmdbrow', 'dbrow', 'shrug', 'reversefly'] }],
  },
  {
    id: 'f-upper-chest', kind: 'focus', group: '가슴', attach: ['가슴'],
    name: '윗가슴', short: '윗가슴', subtitle: '4동작 · 주 1~2회',
    desc: '벤치를 15~30도로 세운 프레스와 아래에서 위로 모으는 플라이. 가슴 위쪽에 집중합니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['가슴', '윗가슴', '인클라인', '쇄골'],
    days: [{ id: 'main', name: '윗가슴', focus: '윗가슴', desc: '벤치를 15~30도로 세운 프레스와 아래에서 위로 모으는 플라이. 가슴 위쪽에 집중합니다.', exIds: ['inclinebench', 'incdbpress', 'lowcablefly', 'incdbfly'] }],
  },
  {
    id: 'f-lower-chest', kind: 'focus', group: '가슴', attach: ['가슴'],
    name: '아랫가슴', short: '아랫가슴', subtitle: '3동작 · 주 1~2회',
    desc: '디클라인 프레스 · 딥스 · 위에서 아래로 모으는 플라이로 가슴 아래쪽에 집중합니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['가슴', '아랫가슴', '디클라인', '딥스'],
    days: [{ id: 'main', name: '아랫가슴', focus: '아랫가슴', desc: '디클라인 프레스 · 딥스 · 위에서 아래로 모으는 플라이로 가슴 아래쪽에 집중합니다.', exIds: ['declinebench', 'dipschest', 'highcablefly'] }],
  },
  {
    id: 'f-chest-full', kind: 'focus', group: '가슴', attach: ['가슴'],
    name: '가슴 전체', short: '가슴', subtitle: '4동작 · 주 1~2회',
    desc: '무겁게 미는 프레스와 깊게 늘리는 플라이. 위 · 가운데를 한 번에 씁니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['가슴', '벤치', '플라이'],
    days: [{ id: 'main', name: '가슴 전체', focus: '가슴 전체', desc: '무겁게 미는 프레스와 깊게 늘리는 플라이. 위 · 가운데를 한 번에 씁니다.', exIds: ['bench', 'incdbpress', 'dbfly', 'crossover'] }],
  },
  {
    id: 'f-3d-shoulder', kind: 'focus', group: '어깨', attach: ['어깨'],
    name: '어깨 전면 · 측면 · 후면', short: '3D', subtitle: '4동작 · 주 1~2회',
    desc: '프레스로 전면, 레이즈로 측면, 플라이로 후면. 세 방향을 한 번에 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['어깨', '3D', '삼각근', '숄더'],
    days: [{ id: 'main', name: '어깨 전면 · 측면 · 후면', focus: '어깨 전면 · 측면 · 후면', desc: '프레스로 전면, 레이즈로 측면, 플라이로 후면. 세 방향을 한 번에 씁니다.', exIds: ['dbshoulderpress', 'latraise', 'reardeltfly', 'frontraise'] }],
  },
  {
    id: 'f-front-delt', kind: 'focus', group: '어깨', attach: ['어깨'],
    name: '전면 어깨', short: '전면', subtitle: '3동작 · 주 1회',
    desc: '프레스로 무겁게 밀고 프론트레이즈로 마무리. 프레스를 자주 하는 날엔 레이즈는 가볍게만.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['어깨', '전면', '프론트', '앞어깨'],
    days: [{ id: 'main', name: '전면 어깨', focus: '전면 어깨', desc: '프레스로 무겁게 밀고 프론트레이즈로 마무리. 프레스를 자주 하는 날엔 레이즈는 가볍게만.', exIds: ['ohp', 'frontraise', 'cablefrontraise'] }],
  },
  {
    id: 'f-side-delt', kind: 'focus', group: '어깨', attach: ['어깨'],
    name: '측면 어깨', short: '측면', subtitle: '3동작 · 주 1~2회',
    desc: '측면 어깨만 세 가지 각도로. 승모가 먼저 올라오지 않게 어깨를 내리고 팔꿈치로 이끕니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['어깨', '측면', '레터럴', '어깨 넓이', '옆어깨'],
    days: [{ id: 'main', name: '측면 어깨', focus: '측면 어깨', desc: '측면 어깨만 세 가지 각도로. 승모가 먼저 올라오지 않게 어깨를 내리고 팔꿈치로 이끕니다.', exIds: ['latraise', 'cablelatraise', 'leaninglatraise'] }],
  },
  {
    id: 'f-rear-delt', kind: 'focus', group: '어깨', attach: ['어깨', '등'],
    name: '후면 어깨', short: '후면', subtitle: '4동작 · 주 1~2회',
    desc: '잘 안 하게 되는 후면 어깨. 가볍게, 끝에서 한 박자 멈추는 플라이 · 페이스풀 위주입니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['어깨', '후면', '리어델트', '자세', '뒤어깨'],
    days: [{ id: 'main', name: '후면 어깨', focus: '후면 어깨', desc: '잘 안 하게 되는 후면 어깨. 가볍게, 끝에서 한 박자 멈추는 플라이 · 페이스풀 위주입니다.', exIds: ['reversefly', 'cablereardelt', 'facepullsh'] }],
  },
  {
    id: 'f-cable-shoulder', kind: 'focus', group: '어깨', attach: ['어깨'],
    name: '케이블로 어깨', short: '케이블', subtitle: '3동작 · 주 1~2회',
    desc: '케이블 하나로 어깨 전면 · 측면 · 후면. 동작 내내 장력이 걸립니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['어깨', '케이블'],
    days: [{ id: 'main', name: '케이블로 어깨', focus: '케이블로 어깨', desc: '케이블 하나로 어깨 전면 · 측면 · 후면. 동작 내내 장력이 걸립니다.', exIds: ['cablefrontraise', 'cablelatraise', 'cablereardelt'] }],
  },
  {
    id: 'f-triceps', kind: 'focus', group: '팔', attach: ['삼두'],
    name: '삼두 세 갈래', short: '삼두', subtitle: '3동작 · 주 1~2회',
    desc: '머리 위로 늘리는 익스텐션(장두) · 로프 푸시다운(외측) · 리버스그립 푸시다운(내측). 세 갈래를 하나씩 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['팔', '삼두', '푸시다운', '익스텐션'],
    days: [{ id: 'main', name: '삼두 세 갈래', focus: '삼두 세 갈래', desc: '머리 위로 늘리는 익스텐션(장두) · 로프 푸시다운(외측) · 리버스그립 푸시다운(내측). 세 갈래를 하나씩 씁니다.', exIds: ['ohropeext', 'ropepushdown', 'revpushdown'] }],
  },
  {
    id: 'f-biceps', kind: 'focus', group: '팔', attach: ['이두'],
    name: '이두 각도별', short: '이두', subtitle: '3동작 · 주 1~2회',
    desc: '팔을 뒤에 두는 컬 · 앞에 고정하는 컬 · 해머 그립. 팔 위치를 바꿔 이두를 여러 각도로 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['팔', '이두', '컬'],
    days: [{ id: 'main', name: '이두 각도별', focus: '이두 각도별', desc: '팔을 뒤에 두는 컬 · 앞에 고정하는 컬 · 해머 그립. 팔 위치를 바꿔 이두를 여러 각도로 씁니다.', exIds: ['incdbcurl', 'preachercurl', 'hammercurl'] }],
  },
  {
    id: 'f-forearm', kind: 'focus', group: '팔', attach: ['이두', '등'],
    name: '전완근', short: '전완', subtitle: '3동작 · 주 1~2회',
    desc: '손등이 위로 오는 리버스컬과 엄지가 위로 오는 해머컬. 전완 바깥쪽과 상완근을 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['팔', '전완', '팔뚝', '손목'],
    days: [{ id: 'main', name: '전완근', focus: '전완근', desc: '손등이 위로 오는 리버스컬과 엄지가 위로 오는 해머컬. 전완 바깥쪽과 상완근을 씁니다.', exIds: ['reversecurl', 'hammercurl'] }],
  },
  {
    id: 'f-arms-all', kind: 'focus', group: '팔', attach: ['이두', '삼두'],
    name: '팔 전체', short: '팔', subtitle: '4동작 · 주 1~2회',
    desc: '이두 둘 · 삼두 둘을 번갈아. 한쪽이 쉬는 동안 반대쪽을 합니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['팔', '이두', '삼두', '팔뚝'],
    days: [{ id: 'main', name: '팔 전체', focus: '팔 전체', desc: '이두 둘 · 삼두 둘을 번갈아. 한쪽이 쉬는 동안 반대쪽을 합니다.', exIds: ['bbcurl', 'closegripbench', 'hammercurl', 'ohext'] }],
  },
  {
    id: 'f-legs-full', kind: 'focus', nowFirst: true, group: '하체', attach: ['하체'],
    name: '하체 전체', short: '하체', subtitle: '5동작 · 주 1~2회',
    desc: '앞벅지 · 뒷벅지 · 엉덩이 · 종아리를 한 번에. 따로 하루를 잡아도 되는 분량입니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['하체', '다리', '허벅지', '스쿼트'],
    days: [{ id: 'main', name: '하체 전체', focus: '하체 전체', desc: '앞벅지 · 뒷벅지 · 엉덩이 · 종아리를 한 번에. 따로 하루를 잡아도 되는 분량입니다.', exIds: ['backsquat', 'rdlleg', 'bulgarian', 'legcurl', 'calfraise'] }],
  },
  {
    id: 'f-glutes', kind: 'focus', group: '하체', attach: ['하체'],
    name: '엉덩이', short: '둔근', subtitle: '4동작 · 주 1~2회',
    desc: '힙쓰러스트로 무겁게, 불가리안 · 킥백 · 어브덕션으로 엉덩이 위 · 옆까지.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['하체', '엉덩이', '둔근', '힙'],
    days: [{ id: 'main', name: '엉덩이', focus: '엉덩이', desc: '힙쓰러스트로 무겁게, 불가리안 · 킥백 · 어브덕션으로 엉덩이 위 · 옆까지.', exIds: ['hipthrust', 'bulgarian', 'glutekickback', 'hipabduction'] }],
  },
  {
    id: 'f-quads', kind: 'focus', group: '하체', attach: ['하체'],
    name: '앞벅지', short: '앞벅지', subtitle: '3동작 · 주 1~2회',
    desc: '무릎이 앞으로 나가는 스쿼트 계열과 레그익스텐션으로 앞벅지에 집중합니다.',
    daysPerWeek: 1, level: 2, place: ['gym'], tags: ['하체', '앞벅지', '대퇴사두'],
    days: [{ id: 'main', name: '앞벅지', focus: '앞벅지', desc: '무릎이 앞으로 나가는 스쿼트 계열과 레그익스텐션으로 앞벅지에 집중합니다.', exIds: ['goblet', 'hacksquat', 'legext'] }],
  },
  {
    id: 'f-calves', kind: 'focus', group: '하체', attach: ['하체'],
    name: '종아리', short: '종아리', subtitle: '2동작 · 주 1~2회',
    desc: '선 자세(비복근)와 앉은 자세(가자미근)를 둘 다. 바닥에서 튕기지 말고 끝까지 늘립니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['하체', '종아리', '카프'],
    days: [{ id: 'main', name: '종아리', focus: '종아리', desc: '선 자세(비복근)와 앉은 자세(가자미근)를 둘 다. 바닥에서 튕기지 말고 끝까지 늘립니다.', exIds: ['calfraise', 'seatedcalf'] }],
  },
  {
    id: 'f-adductor', kind: 'focus', group: '하체', attach: ['하체'],
    name: '안쪽 허벅지 · 고관절', short: '내전근', subtitle: '3동작 · 주 1~2회',
    desc: '옆으로 넓게 서는 동작 두 가지. 안쪽 허벅지(내전근)를 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['하체', '내전근', '안쪽 허벅지', '고관절'],
    days: [{ id: 'main', name: '안쪽 허벅지 · 고관절', focus: '안쪽 허벅지 · 고관절', desc: '옆으로 넓게 서는 동작 두 가지. 안쪽 허벅지(내전근)를 씁니다.', exIds: ['sidelunge', 'sumosquat'] }],
  },
  {
    id: 'f-lower-abs', kind: 'focus', group: '코어', attach: ['코어'],
    name: '아랫배', short: '아랫배', subtitle: '4동작 · 주 1~2회',
    desc: '골반을 말아 올리는 동작 위주. 반동 없이, 허리를 바닥에 붙인 채로 합니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['코어', '아랫배', '하복부', '복근'],
    days: [{ id: 'main', name: '아랫배', focus: '아랫배', desc: '골반을 말아 올리는 동작 위주. 반동 없이, 허리를 바닥에 붙인 채로 합니다.', exIds: ['revcrunch', 'legraise', 'flutterkick', 'deadbug'] }],
  },
  {
    id: 'f-obliques', kind: 'focus', group: '코어', attach: ['코어'],
    name: '옆구리', short: '옆구리', subtitle: '4동작 · 주 1~2회',
    desc: '버티기 · 비틀기 · 대각선으로 당기기. 옆구리(복사근)를 세 방향으로 씁니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['코어', '옆구리', '복사근'],
    days: [{ id: 'main', name: '옆구리', focus: '옆구리', desc: '버티기 · 비틀기 · 대각선으로 당기기. 옆구리(복사근)를 세 방향으로 씁니다.', exIds: ['sideplank', 'russiantwist', 'cablewoodchop', 'bicyclecrunch'] }],
  },
  {
    id: 'f-abs-full', kind: 'focus', group: '코어', attach: ['코어'],
    name: '복근 전체', short: '복근', subtitle: '4동작 · 주 1~2회',
    desc: '윗배 · 아랫배 · 옆구리 · 버티기를 한 번씩. 운동 끝에 붙이기 좋은 분량입니다.',
    daysPerWeek: 1, level: 1, place: ['gym'], tags: ['코어', '복근', '윗배', '아랫배', '옆구리'],
    days: [{ id: 'main', name: '복근 전체', focus: '복근 전체', desc: '윗배 · 아랫배 · 옆구리 · 버티기를 한 번씩. 운동 끝에 붙이기 좋은 분량입니다.', exIds: ['crunch', 'legraise', 'bicyclecrunch', 'plank'] }],
  },
  {
    id: 'f-home-back', kind: 'focus', group: '홈트', attach: ['등'],
    name: '집에서 등', short: '홈등', subtitle: '3동작 · 주 1~2회',
    desc: '책상 · 밴드 · 덤벨로 하는 등 운동. 인버티드 로우는 흔들리지 않는 튼튼한 책상에서만 합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '등', '맨몸', '밴드'],
    days: [{ id: 'main', name: '집에서 등', focus: '집에서 등', desc: '책상 · 밴드 · 덤벨로 하는 등 운동. 인버티드 로우는 흔들리지 않는 튼튼한 책상에서만 합니다.', exIds: ['invertedrow', 'bandedpulldown', 'reversefly'] }],
  },
  {
    id: 'f-home-shoulder', kind: 'focus', group: '홈트', attach: ['어깨'],
    name: '집에서 어깨', short: '홈어깨', subtitle: '3동작 · 주 1~2회',
    desc: '파이크 푸시업으로 시작하고 덤벨로 마무리합니다. 덤벨 한 쌍이 필요합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '어깨', '맨몸', '덤벨'],
    days: [{ id: 'main', name: '집에서 어깨', focus: '집에서 어깨', desc: '파이크 푸시업으로 시작하고 덤벨로 마무리합니다. 덤벨 한 쌍이 필요합니다.', exIds: ['pikepushupsh', 'dbshoulderpress', 'latraise'] }],
  },
  {
    id: 'f-home-tri', kind: 'focus', group: '홈트', attach: ['삼두'],
    name: '집에서 삼두', short: '홈삼두', subtitle: '3동작 · 주 1~2회',
    desc: '의자로 하는 벤치딥스 · 다이아몬드 푸시업 · 덤벨 킥백. 팔꿈치를 뒤로 고정합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '삼두', '맨몸', '의자'],
    days: [{ id: 'main', name: '집에서 삼두', focus: '집에서 삼두', desc: '의자로 하는 벤치딥스 · 다이아몬드 푸시업 · 덤벨 킥백. 팔꿈치를 뒤로 고정합니다.', exIds: ['benchdip', 'diamondpushuptri', 'kickback'] }],
  },
  {
    id: 'f-pushup-steps', kind: 'focus', group: '홈트', attach: ['가슴'],
    name: '푸시업 단계별', short: '푸시업', subtitle: '3동작 · 주 1~2회',
    desc: '쉬운 각도부터 어려운 각도까지 차례로. 몸이 일자로 버티지 못하면 그 단계에서 멈춥니다.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['홈트', '푸시업', '맨몸', '가슴'],
    days: [{ id: 'main', name: '푸시업 단계별', focus: '푸시업 단계별', desc: '쉬운 각도부터 어려운 각도까지 차례로. 몸이 일자로 버티지 못하면 그 단계에서 멈춥니다.', exIds: ['inclinepushup', 'pushup', 'declinepushup'] }],
  },
  {
    id: 'f-chair', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '의자 하나로', short: '의자', subtitle: '4동작 · 주 1~2회',
    desc: '의자 하나로 하체 · 삼두 · 가슴. 흔들리지 않는 의자를 벽에 붙여 씁니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '의자', '맨몸', '전신'],
    days: [{ id: 'main', name: '의자 하나로', focus: '의자 하나로', desc: '의자 하나로 하체 · 삼두 · 가슴. 흔들리지 않는 의자를 벽에 붙여 씁니다.', exIds: ['stepup', 'benchdip', 'inclinepushup', 'bulgarian'] }],
  },
  {
    id: 'f-home-full', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '맨몸 전신', short: '맨몸', subtitle: '5동작 · 주 1~2회',
    desc: '기구 없이 하체 · 가슴 · 엉덩이 · 코어를 한 번씩. 매트 한 장이면 됩니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '맨몸', '전신'],
    days: [{ id: 'main', name: '맨몸 전신', focus: '맨몸 전신', desc: '기구 없이 하체 · 가슴 · 엉덩이 · 코어를 한 번씩. 매트 한 장이면 됩니다.', exIds: ['bwsquat', 'pushup', 'glutebridge', 'mountainclimber', 'plank'] }],
  },
  {
    id: 'f-home-start', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '홈트 처음', short: '처음', subtitle: '4동작 · 주 1~2회',
    desc: '오랜만에 시작하는 날. 쉬운 동작 네 가지로 자세부터 익힙니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '맨몸', '입문', '전신'],
    days: [{ id: 'main', name: '홈트 처음', focus: '홈트 처음', desc: '오랜만에 시작하는 날. 쉬운 동작 네 가지로 자세부터 익힙니다.', exIds: ['bwsquat', 'kneepushup', 'glutebridge', 'deadbug'] }],
  },
  {
    id: 'f-home-db', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '덤벨 한 쌍 전신', short: '덤벨', subtitle: '5동작 · 주 1~2회',
    desc: '덤벨 한 쌍으로 하체 · 가슴 · 등 · 어깨 · 팔을 차례로.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '덤벨', '전신'],
    days: [{ id: 'main', name: '덤벨 한 쌍 전신', focus: '덤벨 한 쌍 전신', desc: '덤벨 한 쌍으로 하체 · 가슴 · 등 · 어깨 · 팔을 차례로.', exIds: ['goblet', 'floorpress', 'dbrow', 'dbshoulderpress', 'dbcurl'] }],
  },
  {
    id: 'f-home-band', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '밴드 상체', short: '밴드', subtitle: '5동작 · 주 1~2회',
    desc: '밴드 하나로 밀고 당기기. 밴드를 걸 튼튼한 자리가 필요합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '밴드', '상체'],
    days: [{ id: 'main', name: '밴드 상체', focus: '밴드 상체', desc: '밴드 하나로 밀고 당기기. 밴드를 걸 튼튼한 자리가 필요합니다.', exIds: ['bandedchestpress', 'bandedrow', 'bandedshoulderpress', 'bandedcurl', 'bandedpushdown'] }],
  },
  {
    id: 'f-home-chest', kind: 'focus', group: '홈트', attach: ['가슴'],
    name: '집에서 가슴', short: '홈가슴', subtitle: '4동작 · 주 1~2회',
    desc: '손 너비와 각도만 바꿔서 가슴을 고루 씁니다. 힘들면 무릎을 대고 이어 갑니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '가슴', '맨몸', '푸시업'],
    days: [{ id: 'main', name: '집에서 가슴', focus: '집에서 가슴', desc: '손 너비와 각도만 바꿔서 가슴을 고루 씁니다. 힘들면 무릎을 대고 이어 갑니다.', exIds: ['pushup', 'widepushup', 'declinepushup', 'kneepushup'] }],
  },
  {
    id: 'f-home-legs', kind: 'focus', group: '홈트', attach: ['하체'],
    name: '집에서 하체', short: '홈하체', subtitle: '4동작 · 주 1~2회',
    desc: '앉기 · 뒤로 런지 · 옆으로 런지 · 까치발. 기구 없이 다리를 골고루.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '하체', '맨몸'],
    days: [{ id: 'main', name: '집에서 하체', focus: '집에서 하체', desc: '앉기 · 뒤로 런지 · 옆으로 런지 · 까치발. 기구 없이 다리를 골고루.', exIds: ['bwsquat', 'reverselunge', 'sidelunge', 'calfraise'] }],
  },
  {
    id: 'f-home-glute', kind: 'focus', group: '홈트', attach: ['하체'],
    name: '집에서 엉덩이', short: '홈엉덩이', subtitle: '4동작 · 주 1~2회',
    desc: '엉덩이를 쓰는 동작만 모았습니다. 마지막에 1초 멈춰 힘을 느낍니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '엉덩이', '맨몸', '하체'],
    days: [{ id: 'main', name: '집에서 엉덩이', focus: '집에서 엉덩이', desc: '엉덩이를 쓰는 동작만 모았습니다. 마지막에 1초 멈춰 힘을 느낍니다.', exIds: ['glutebridge', 'sumosquat', 'bulgarian', 'sldl'] }],
  },
  {
    id: 'f-home-abs', kind: 'focus', group: '홈트', attach: ['코어'],
    name: '집에서 복근', short: '홈복근', subtitle: '5동작 · 주 1~2회',
    desc: '윗배 · 아랫배 · 옆구리 · 버티기. 매트 위에서 이어서 합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '복근', '코어', '맨몸'],
    days: [{ id: 'main', name: '집에서 복근', focus: '집에서 복근', desc: '윗배 · 아랫배 · 옆구리 · 버티기. 매트 위에서 이어서 합니다.', exIds: ['crunch', 'legraise', 'bicyclecrunch', 'sideplank', 'plank'] }],
  },
  {
    id: 'f-home-core', kind: 'focus', group: '홈트', attach: ['코어'],
    name: '허리 편한 코어', short: '편한코어', subtitle: '4동작 · 주 1~2회',
    desc: '허리를 바닥이나 중립에 두고 버티는 코어. 허리를 접는 동작은 넣지 않았습니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '코어', '맨몸'],
    days: [{ id: 'main', name: '허리 편한 코어', focus: '허리 편한 코어', desc: '허리를 바닥이나 중립에 두고 버티는 코어. 허리를 접는 동작은 넣지 않았습니다.', exIds: ['deadbug', 'birddog', 'plankshouldertap', 'sideplank'] }],
  },
  {
    id: 'f-home-arms', kind: 'focus', group: '홈트', attach: ['이두'],
    name: '집에서 팔', short: '홈팔', subtitle: '4동작 · 주 1~2회',
    desc: '덤벨 한 쌍과 의자로 이두와 삼두를 번갈아.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '팔', '이두', '삼두', '덤벨'],
    days: [{ id: 'main', name: '집에서 팔', focus: '집에서 팔', desc: '덤벨 한 쌍과 의자로 이두와 삼두를 번갈아.', exIds: ['dbcurl', 'benchdip', 'hammercurl', 'kickback'] }],
  },
  {
    id: 'f-home-quiet', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '층간소음 없는 전신', short: '조용히', subtitle: '5동작 · 주 1~2회',
    desc: '뛰지 않는 동작만. 늦은 시간에도 할 수 있게 발을 천천히 내려놓습니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '층간소음', '맨몸', '전신'],
    days: [{ id: 'main', name: '층간소음 없는 전신', focus: '층간소음 없는 전신', desc: '뛰지 않는 동작만. 늦은 시간에도 할 수 있게 발을 천천히 내려놓습니다.', exIds: ['bwsquat', 'reverselunge', 'pushup', 'glutebridge', 'plank'] }],
  },
  {
    id: 'f-home-legband', kind: 'focus', group: '홈트', attach: ['하체'],
    name: '밴드 엉덩이', short: '밴드엉덩이', subtitle: '4동작 · 주 1~2회',
    desc: '밴드를 무릎 위에 걸고 엉덩이 옆과 뒤를 씁니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '밴드', '엉덩이', '하체'],
    days: [{ id: 'main', name: '밴드 엉덩이', focus: '밴드 엉덩이', desc: '밴드를 무릎 위에 걸고 엉덩이 옆과 뒤를 씁니다.', exIds: ['bandedglutebridge', 'clamshell', 'bandwalk', 'bandkickback'] }],
  },
  {
    id: 'f-home-wall', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '벽 하나로', short: '벽', subtitle: '4동작 · 주 1~2회',
    desc: '벽만 있으면 됩니다. 미는 힘 · 버티는 힘 · 어깨 움직임을 한 번씩.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '벽', '맨몸', '전신'],
    days: [{ id: 'main', name: '벽 하나로', focus: '벽 하나로', desc: '벽만 있으면 됩니다. 미는 힘 · 버티는 힘 · 어깨 움직임을 한 번씩.', exIds: ['wallpushup', 'wallsit', 'wallangel', 'wallbridge'] }],
  },
  {
    id: 'f-home-cardio', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '집에서 유산소', short: '홈유산소', subtitle: '4동작 · 주 1~2회',
    desc: '뛰고 내려가고 올라오는 네 동작. 숨이 차면 걷는 속도로 낮춥니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '유산소', '맨몸', '전신'],
    days: [{ id: 'main', name: '집에서 유산소', focus: '집에서 유산소', desc: '뛰고 내려가고 올라오는 네 동작. 숨이 차면 걷는 속도로 낮춥니다.', exIds: ['jumpingjack', 'highknees', 'mountainclimber', 'burpee'] }],
  },
  {
    id: 'f-home-quietcardio', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '안 뛰는 유산소', short: '조용유산소', subtitle: '4동작 · 주 1~2회',
    desc: '발을 바닥에서 떼지 않거나 한 발씩만. 아래층이 걱정될 때 합니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '유산소', '층간소음', '맨몸'],
    days: [{ id: 'main', name: '안 뛰는 유산소', focus: '안 뛰는 유산소', desc: '발을 바닥에서 떼지 않거나 한 발씩만. 아래층이 걱정될 때 합니다.', exIds: ['stepjack', 'squatkneeraise', 'kneestrike', 'squatthrust'] }],
  },
  {
    id: 'f-home-matcore', kind: 'focus', group: '홈트', attach: ['코어'],
    name: '매트 코어', short: '매트', subtitle: '4동작 · 주 1~2회',
    desc: '매트에 누워 천천히 말고 펴는 코어. 반동 없이 숨에 맞춥니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '코어', '매트', '맨몸'],
    days: [{ id: 'main', name: '매트 코어', focus: '매트 코어', desc: '매트에 누워 천천히 말고 펴는 코어. 반동 없이 숨에 맞춥니다.', exIds: ['hundred', 'rollup', 'singlelegstretch', 'legcircle'] }],
  },
  {
    id: 'f-home-balance', kind: 'focus', nowFirst: true, group: '홈트', attach: ['전신'],
    name: '수건 · 의자로', short: '수건', subtitle: '4동작 · 주 1~2회',
    desc: '수건과 의자로 당기고 일어서기. 의자는 벽에 붙이고, 수건은 끊어질 곳이 없는지 봅니다.',
    daysPerWeek: 1, level: 1, place: ['home'], tags: ['홈트', '수건', '의자', '맨몸'],
    days: [{ id: 'main', name: '수건 · 의자로', focus: '수건 · 의자로', desc: '수건과 의자로 당기고 일어서기. 의자는 벽에 붙이고, 수건은 끊어질 곳이 없는지 봅니다.', exIds: ['sittostand', 'towelrow', 'chairlegext', 'towelcurl'] }],
  },
  {
    id: 'f-warm-before', kind: 'focus', nowFirst: true, group: '몸풀기', attach: ['전신'],
    name: '운동 전 몸풀기', short: '운동전', subtitle: '5동작 · 주 1~2회',
    desc: '큰 관절을 돌리고 몸을 데웁니다. 땀이 살짝 날 때까지만.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['몸풀기', '운동 전', '홈트'],
    days: [{ id: 'main', name: '운동 전 몸풀기', focus: '운동 전 몸풀기', desc: '큰 관절을 돌리고 몸을 데웁니다. 땀이 살짝 날 때까지만.', exIds: ['marchinplace', 'armcircle', 'hipcircle', 'torsotwist', 'worldsgreatest'] }],
  },
  {
    id: 'f-warm-morning', kind: 'focus', nowFirst: true, group: '몸풀기', attach: ['전신'],
    name: '아침 몸풀기', short: '아침', subtitle: '4동작 · 주 1~2회',
    desc: '자고 일어나 뻣뻣한 등과 다리부터 천천히.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['몸풀기', '아침', '홈트'],
    days: [{ id: 'main', name: '아침 몸풀기', focus: '아침 몸풀기', desc: '자고 일어나 뻣뻣한 등과 다리부터 천천히.', exIds: ['catcow', 'childspose', 'hamstringstretch', 'torsotwist'] }],
  },
  {
    id: 'f-warm-night', kind: 'focus', nowFirst: true, group: '몸풀기', attach: ['전신'],
    name: '자기 전 늘리기', short: '자기전', subtitle: '4동작 · 주 1~2회',
    desc: '누워서 하는 늘리기. 숨을 길게 내쉬며 한 자세씩.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['몸풀기', '자기 전', '홈트'],
    days: [{ id: 'main', name: '자기 전 늘리기', focus: '자기 전 늘리기', desc: '누워서 하는 늘리기. 숨을 길게 내쉬며 한 자세씩.', exIds: ['kneestochest', 'supinetwist', 'pigeonpose', 'childspose'] }],
  },
  {
    id: 'f-warm-legs', kind: 'focus', group: '몸풀기', attach: ['하체'],
    name: '하체 운동 뒤 늘리기', short: '하체뒤', subtitle: '4동작 · 주 1~2회',
    desc: '다리를 많이 쓴 날 마지막에. 아프지 않은 곳까지만 늘립니다.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['몸풀기', '하체', '운동 뒤'],
    days: [{ id: 'main', name: '하체 운동 뒤 늘리기', focus: '하체 운동 뒤 늘리기', desc: '다리를 많이 쓴 날 마지막에. 아프지 않은 곳까지만 늘립니다.', exIds: ['quadstretch', 'hamstringstretch', 'calfstretch', 'hipflexorstretch'] }],
  },
  {
    id: 'f-warm-desk', kind: 'focus', nowFirst: true, group: '몸풀기', attach: ['어깨'],
    name: '오래 앉아 있던 날', short: '앉은날', subtitle: '4동작 · 주 1~2회',
    desc: '굳은 목 · 어깨 · 골반 앞을 차례로 풉니다.',
    daysPerWeek: 1, level: 1, place: ['home', 'gym'], tags: ['몸풀기', '목', '어깨'],
    days: [{ id: 'main', name: '오래 앉아 있던 날', focus: '오래 앉아 있던 날', desc: '굳은 목 · 어깨 · 골반 앞을 차례로 풉니다.', exIds: ['neckstretch', 'wallangel', 'openbook', 'hipflexorstretch'] }],
  },
  {
    id: 'f-short', kind: 'focus', nowFirst: true, group: '상황별', attach: ['전신'],
    name: '짧게 20분', short: '20분', subtitle: '4동작 · 주 1~2회',
    desc: '시간 없는 날 전신 네 동작. 덤벨 한 쌍이 필요합니다. 큰 동작부터, 세트 사이 휴식은 짧게.',
    daysPerWeek: 1, level: 1, place: ['gym', 'home'], tags: ['짧게', '20분', '전신', '바쁜 날'], minutes: 20,
    days: [{ id: 'main', name: '짧게 20분', focus: '짧게 20분', desc: '시간 없는 날 전신 네 동작. 덤벨 한 쌍이 필요합니다. 큰 동작부터, 세트 사이 휴식은 짧게.', exIds: ['goblet', 'pushup', 'dbrow', 'plank'] }],
  },
  {
    id: 'f-balance', kind: 'focus', nowFirst: true, group: '상황별', attach: ['전신'],
    name: '좌우 균형 · 한쪽씩', short: '한쪽씩', subtitle: '4동작 · 주 1~2회',
    desc: '한쪽씩 하는 동작만. 약한 쪽부터 하고, 강한 쪽은 약한 쪽 횟수에 맞춥니다.',
    daysPerWeek: 1, level: 2, place: ['gym', 'home'], tags: ['좌우', '불균형', '한쪽', '균형'],
    days: [{ id: 'main', name: '좌우 균형 · 한쪽씩', focus: '좌우 균형 · 한쪽씩', desc: '한쪽씩 하는 동작만. 약한 쪽부터 하고, 강한 쪽은 약한 쪽 횟수에 맞춥니다.', exIds: ['onearmdbrow', 'bulgarian', 'onearmlatraise', 'sldl'] }],
  },
];

// 부위 집중 루틴: 부제의 동작 수와 난이도는 종목에서 바로 계산한다(손으로 적으면 종목을 바꿀 때 어긋난다 — 11/28 검수)
for (const r of ROUTINES) {
  if (r.kind !== 'focus') continue;
  const ex = r.days.flatMap((d) => exByIds(d.exIds));
  r.level = Math.max(1, ...ex.map((e) => e.lv)) as 1 | 2 | 3;
  if (r.days.length !== 1) continue;
  const { length } = r.days[0].exIds;
  // 읽을 때마다 지금 언어로 — 값으로 넣어 두면 앱을 켤 때의 언어로 굳는다(12/25)
  Object.defineProperty(r, 'subtitle', { get: () => t('{length}동작 · 주 1~2회', { length }), enumerable: true, configurable: true });
}

export const LEVEL_LABEL: Record<1 | 2 | 3, string> = { 1: '입문', 2: '중급', 3: '상급' };

const ROUTINE_MAP = new Map(ROUTINES.map((r) => [r.id, r]));

/** 분할 루틴(플랜 전체) · 부위 집중 루틴(붙이기 · 한 번 하기) */
export const SPLIT_ROUTINES = ROUTINES.filter((r) => r.kind !== 'focus');
export const FOCUS_ROUTINES = ROUTINES.filter((r) => r.kind === 'focus');
export const isFocus = (r: Routine): boolean => r.kind === 'focus';

/**
 * 붙이기 묶음 정보 — rid 는 루틴 id, 세션이 여럿인 루틴(코어 A · B)은 "루틴id/세션id".
 * FocusActions(붙이기)와 carryAddons(재구성 · 분할 교체 때 옮기기)가 같은 값을 쓴다.
 */
export function addonSource(rid: string): { rid: string; name: string; ids: string[]; attach: string[] } | undefined {
  const [rId, dId] = rid.split('/');
  const r = routineById(rId);
  if (!r || r.kind !== 'focus') return undefined;
  const day = dId ? r.days.find((d) => d.id === dId) : r.days[0];
  if (!day) return undefined;
  return { rid, name: (r.days.length > 1 ? day.name : r.name).slice(0, 24), ids: day.exIds, attach: r.attach ?? [] };
}

export const routineById = (id: string): Routine | undefined => ROUTINE_MAP.get(id);

export function routineDay(routineId: string, dayId: string): RoutineDay | undefined {
  return routineById(routineId)?.days.find((d) => d.id === dayId);
}

export function routineExercises(routineId: string, dayId: string): Exercise[] {
  const day = routineDay(routineId, dayId);
  return day ? exByIds(day.exIds) : [];
}

/** 시간을 건 루틴의 종목 그대로면 그 시간(분) — 종목을 더하거나 바꿨으면 지키지 않는다(null) */
export function capMinutesOf(ids: readonly string[]): number | null {
  const key = ids.join(',');
  return ROUTINES.find((r) => r.minutes != null && r.days.some((d) => d.exIds.join(',') === key))?.minutes ?? null;
}

/** 루틴 전체 종목 수 */
export const routineExCount = (r: Routine): number =>
  r.days.reduce((sum, d) => sum + d.exIds.length, 0);

/** 온보딩 응답 기반 추천 루틴 */
export function recommendRoutine(opts: {
  place: Place;
  days: number;
  level: 1 | 2 | 3;
}): Routine {
  const { place, days, level } = opts;
  if (place === 'home') return routineById('home3')!;
  // 입문자는 주 4일 이하까지 풀바디 — 바벨 복합운동 위주 분할은 중급부터
  if (level === 1 && days <= 4) return routineById('fullbody')!;
  if (days <= 2) return routineById('ul2')!;
  if (days >= 6) return routineById('ppl6')!;
  if (days === 5) return routineById('bro5')!;
  if (days === 4) return routineById('upperlower')!;
  return routineById('ppl')!;
}
