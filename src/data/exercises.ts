/**
 * 운동 종목 DB — 영상이 있는 181종(EX) + 영상이 아직 없는 18종(STILLS) · 151종(MORE, 맨 아래) (2026-12-23 무릎 푸시업 추가 · 백익스텐션은 기구(로만체어)가 필요해 헬스장만 · 2026-12-03 숄더프레스 머신은 영상이 없어 뺌 · 기본 종목 난이도 3→2: 바벨로우 · 풀업 · 바벨 스쿼트 · 데드리프트 · 가슴 딥스)
 * 가슴 30 · 등 30 · 하체 30 · 어깨 30 · 이두 15 · 삼두 15 · 복근 30
 *
 * 필드
 *  id   : 미디어 파일명과 1:1로 매칭되는 키 (assets/exercise/{id}.mp4 / .png)
 *  n    : 한글 종목명
 *  part : 대분류 부위(전완 · 전신은 MORE 에만 — 자동 루틴과 주간 균형은 예전 7부위로 본다)
 *  g    : 세부 타겟
 *  eq   : 필요 장비 (bw 맨몸 / bb 바벨 / db 덤벨 / mc 머신 / cb 케이블 / sm 스미스 / band 밴드 / plate 원판 / kb 케틀벨 / etc 전용 도구)
 *  pl   : 수행 가능 장소
 *  s    : 권장 세트
 *  r    : 권장 반복
 *  rest : 권장 세트간 휴식(초)
 *  lv   : 난이도 1 입문 / 2 중급 / 3 상급
 *  ppl  : 푸시·풀·레그·코어·전신 분류 (루틴 자동 구성에 사용)
 */

export type Part = 'chest' | 'back' | 'legs' | 'shoulders' | 'biceps' | 'triceps' | 'abs' | 'forearms' | 'full' | 'warm';
export type Equip = 'bw' | 'bb' | 'db' | 'mc' | 'cb' | 'sm' | 'band' | 'plate' | 'kb' | 'etc';
export type Place = 'gym' | 'home';
export type PPL = 'push' | 'pull' | 'legs' | 'core' | 'full';

export interface Exercise {
  id: string;
  n: string;
  part: Part;
  g: string;
  eq: Equip[];
  pl: Place[];
  s: number;
  r: string;
  rest: number;
  lv: 1 | 2 | 3;
  ppl: PPL;
}

export const PART_LABEL: Record<Part, string> = {
  chest: '가슴',
  back: '등',
  legs: '하체',
  shoulders: '어깨',
  biceps: '이두',
  triceps: '삼두',
  abs: '복근',
  forearms: '전완',
  full: '전신',
  warm: '몸풀기',
};

/** 균형을 보는 일곱 부위 — 주간 막대 · '가장 적은 부위' · 자동 루틴. 전완 · 전신은 안 했다고 모자란 것이 아니라 넣지 않는다 */
export const PART_ORDER: Part[] = ['chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'abs'];
/** 사람이 고르는 부위 — 종목 목록 · 종목 바꾸기 · 개인 기록의 칩 */
export const PART_ALL: Part[] = [...PART_ORDER, 'forearms', 'full', 'warm'];
/**
 * 칩으로 늘어놓을 부위 — 몸풀기(2027-01-01 대표 "따로 묶어")는 보여 줄 종목이 하나라도 있을 때만.
 * 몸풀기는 제 칸에만 있다: 자동 루틴 · 주간 균형 · 오늘 운동 조절에는 섞이지 않는다
 */
export const partChips = (list: readonly Exercise[]): Part[] => PART_ALL.filter((p) => p !== 'warm' || list.some((e) => e.part === 'warm'));

export const EQUIP_LABEL: Record<Equip, string> = {
  bw: '맨몸',
  bb: '바벨',
  db: '덤벨',
  mc: '머신',
  cb: '케이블',
  sm: '스미스',
  band: '밴드',
  plate: '원판',
  kb: '케틀벨',
  etc: '전용 도구',
};

export const LEVEL_LABEL: Record<1 | 2 | 3, string> = { 1: '입문', 2: '중급', 3: '상급' };

export const PPL_LABEL: Record<PPL, string> = { push: '푸시', pull: '풀', legs: '레그', core: '코어', full: '전신' };

export const EX: Exercise[] = [
  // ─── 가슴 (30) ────────────────────────────────────────────────────────────
  { id: 'pushup',          n: '푸시업',                part: 'chest', g: '가슴 중부', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  // 2026-12-23 무릎 푸시업 — 푸시업이 아직 어려운 입문자용(홈트 입문 루틴의 첫 칸). 영상은 아직 없어 푸시업 영상을 같이 쓴다(src/data/media MEDIA_ALIAS)
  { id: 'kneepushup',      n: '무릎 푸시업',            part: 'chest', g: '가슴 중부', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '8-15',  rest: 60, lv: 1, ppl: 'push' },
  { id: 'widepushup',      n: '와이드 푸시업',          part: 'chest', g: '가슴 외측', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'diamondpushup',   n: '다이아몬드 푸시업',      part: 'chest', g: '가슴 내측', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'declinepushup',   n: '디클라인 푸시업',        part: 'chest', g: '가슴 상부', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'inclinepushup',   n: '인클라인 푸시업',        part: 'chest', g: '가슴 하부', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'push' },
  { id: 'bench',           n: '벤치프레스',            part: 'chest', g: '가슴 중부', eq: ['bb'],        pl: ['gym'],         s: 4, r: '6-10',  rest: 120, lv: 2, ppl: 'push' },
  { id: 'inclinebench',    n: '인클라인 벤치프레스',    part: 'chest', g: '가슴 상부', eq: ['bb'],        pl: ['gym'],         s: 4, r: '8-10',  rest: 120, lv: 2, ppl: 'push' },
  { id: 'declinebench',    n: '디클라인 벤치프레스',    part: 'chest', g: '가슴 하부', eq: ['bb'],        pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 2, ppl: 'push' },
  { id: 'dbbench',         n: '덤벨 벤치프레스',        part: 'chest', g: '가슴 중부', eq: ['db'],        pl: ['gym', 'home'], s: 4, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'incdbpress',      n: '인클라인 덤벨 프레스',   part: 'chest', g: '가슴 상부', eq: ['db'],        pl: ['gym', 'home'], s: 4, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'decdbpress',      n: '디클라인 덤벨 프레스',   part: 'chest', g: '가슴 하부', eq: ['db'],        pl: ['gym'],         s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'push' },
  { id: 'dbfly',           n: '덤벨 플라이',            part: 'chest', g: '가슴 외측', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'incdbfly',        n: '인클라인 덤벨 플라이',   part: 'chest', g: '가슴 상부', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'crossover',       n: '케이블 크로스오버',      part: 'chest', g: '가슴 내측', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'lowcablefly',     n: '로우 케이블 플라이',     part: 'chest', g: '가슴 상부', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'highcablefly',    n: '하이 케이블 플라이',     part: 'chest', g: '가슴 하부', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'pecdeck',         n: '펙덱 플라이',            part: 'chest', g: '가슴 내측', eq: ['mc'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'chestpressmc',    n: '체스트프레스 머신',      part: 'chest', g: '가슴 중부', eq: ['mc'],        pl: ['gym'],         s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'push' },
  { id: 'dipschest',       n: '딥스 (가슴)',            part: 'chest', g: '가슴 하부', eq: ['bw'],        pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 2, ppl: 'push' },
  { id: 'smithbench',      n: '스미스머신 벤치프레스',  part: 'chest', g: '가슴 중부', eq: ['sm'],        pl: ['gym'],         s: 4, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'svend',           n: '스벤드 프레스',          part: 'chest', g: '가슴 내측', eq: ['plate'],        pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'push' },
  { id: 'floorpress',      n: '플로어 프레스',          part: 'chest', g: '가슴 중부', eq: ['bb', 'db'],  pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 90, lv: 2, ppl: 'push' },
  { id: 'pikepushup',      n: '파이크 푸시업',          part: 'chest', g: '가슴 상부', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'archerpushup',    n: '아처 푸시업',            part: 'chest', g: '가슴 외측', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '6-10',  rest: 75, lv: 3, ppl: 'push' },
  { id: 'plyopushup',      n: '플라이오 푸시업',        part: 'chest', g: '가슴 파워', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '6-10',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'spiderpushup',    n: '스파이더맨 푸시업',      part: 'chest', g: '가슴·코어', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-14', rest: 60, lv: 2, ppl: 'push' },
  { id: 'hindupushup',     n: '힌두 푸시업',            part: 'chest', g: '가슴·어깨', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 60, lv: 2, ppl: 'push' },
  { id: 'revbench',        n: '리버스그립 벤치프레스',  part: 'chest', g: '가슴 상부', eq: ['bb'],        pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'squeezepress',    n: '스퀴즈 프레스',          part: 'chest', g: '가슴 내측', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'guillotine',      n: '길로틴 프레스',          part: 'chest', g: '가슴 상부', eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 3, ppl: 'push' },

  // ─── 등 (30) ──────────────────────────────────────────────────────────────
  { id: 'pullup',            n: '풀업',                  part: 'back', g: '광배',      eq: ['bw'],        pl: ['gym', 'home'], s: 4, r: '5-10',  rest: 120, lv: 2, ppl: 'pull' },
  { id: 'chinup',            n: '친업',                  part: 'back', g: '광배·이두', eq: ['bw'],        pl: ['gym', 'home'], s: 4, r: '6-10',  rest: 120, lv: 2, ppl: 'pull' },
  { id: 'latpull',           n: '랫풀다운',              part: 'back', g: '광배',      eq: ['cb', 'mc'],  pl: ['gym'],         s: 4, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'widelatpull',       n: '와이드그립 랫풀다운',   part: 'back', g: '광배 상부', eq: ['cb', 'mc'],  pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'closelatpull',      n: '클로즈그립 랫풀다운',   part: 'back', g: '광배 하부', eq: ['cb', 'mc'],  pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'revlatpull',        n: '리버스그립 랫풀다운',   part: 'back', g: '광배·이두', eq: ['cb', 'mc'],  pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'deadlift',          n: '데드리프트',            part: 'back', g: '후면사슬',  eq: ['bb'],        pl: ['gym'],         s: 4, r: '3-6',   rest: 180, lv: 2, ppl: 'pull' },
  { id: 'rdl',               n: '루마니안 데드리프트',   part: 'back', g: '후면사슬',  eq: ['bb', 'db'],  pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 120, lv: 2, ppl: 'pull' },
  { id: 'bbrow',             n: '바벨로우',              part: 'back', g: '등 두께',   eq: ['bb'],        pl: ['gym'],         s: 4, r: '8-10',  rest: 120, lv: 2, ppl: 'pull' },
  { id: 'pendlay',           n: '펜들레이로우',          part: 'back', g: '등 두께',   eq: ['bb'],        pl: ['gym'],         s: 4, r: '5-8',   rest: 120, lv: 3, ppl: 'pull' },
  { id: 'dbrow',             n: '덤벨로우',              part: 'back', g: '등 두께',   eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'onearmdbrow',       n: '원암 덤벨로우',         part: 'back', g: '광배',      eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'cablerow',          n: '시티드 케이블로우',     part: 'back', g: '등 중부',   eq: ['cb'],        pl: ['gym'],         s: 4, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'tbarrow',           n: 'T바로우',               part: 'back', g: '등 두께',   eq: ['bb', 'mc'],  pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 2, ppl: 'pull' },
  { id: 'chestsupportedrow', n: '체스트서포티드 로우',   part: 'back', g: '등 중부',   eq: ['db', 'mc'],  pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'invertedrow',       n: '인버티드 로우',         part: 'back', g: '등 중부',   eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'facepull',          n: '페이스풀',              part: 'back', g: '후면삼각·승모', eq: ['cb', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'straightarmpull',   n: '스트레이트암 풀다운',   part: 'back', g: '광배',      eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'cablepullover',     n: '케이블 풀오버',         part: 'back', g: '광배',      eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'backext',           n: '백익스텐션',            part: 'back', g: '척추기립근', eq: ['bw', 'mc'],  pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'shrug',             n: '슈러그',                part: 'back', g: '승모근',    eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bbshrug',           n: '바벨 슈러그',           part: 'back', g: '승모근',    eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'negativepullup',    n: '네거티브 풀업',         part: 'back', g: '광배',      eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '5-8',   rest: 90, lv: 2, ppl: 'pull' },
  { id: 'landminerow',       n: '랜드마인 로우',         part: 'back', g: '등 두께',   eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 2, ppl: 'pull' },
  { id: 'seatedshrug',       n: '시티드 슈러그',         part: 'back', g: '승모근',    eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'reversefly',        n: '리버스 플라이',         part: 'back', g: '후면삼각',  eq: ['db', 'mc'],  pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedpulldown',    n: '밴디드 풀다운',         part: 'back', g: '광배',      eq: ['band'],      pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'rackpull',          n: '랙풀',                  part: 'back', g: '등 두께',   eq: ['bb'],        pl: ['gym'],         s: 3, r: '5-8',   rest: 150, lv: 3, ppl: 'pull' },
  { id: 'goodmorning',       n: '굿모닝',                part: 'back', g: '척추기립근', eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 90, lv: 3, ppl: 'pull' },

  // ─── 하체 (30) ────────────────────────────────────────────────────────────
  { id: 'bwsquat',       n: '맨몸 스쿼트',              part: 'legs', g: '대퇴사두',  eq: ['bw'],       pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'backsquat',     n: '바벨 스쿼트',              part: 'legs', g: '대퇴사두',  eq: ['bb'],       pl: ['gym'],         s: 4, r: '6-10',  rest: 150, lv: 2, ppl: 'legs' },
  { id: 'frontsquat',    n: '프론트 스쿼트',            part: 'legs', g: '대퇴사두',  eq: ['bb'],       pl: ['gym'],         s: 3, r: '6-10',  rest: 150, lv: 3, ppl: 'legs' },
  { id: 'sumosquat',     n: '스모 스쿼트',              part: 'legs', g: '내전근·둔근', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bulgarian',     n: '불가리안 스플릿 스쿼트',   part: 'legs', g: '대퇴사두·둔근', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 90, lv: 2, ppl: 'legs' },
  { id: 'dbsquat',       n: '덤벨 스쿼트',              part: 'legs', g: '대퇴사두',  eq: ['db'],       pl: ['gym', 'home'], s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'legpress',      n: '레그프레스',               part: 'legs', g: '대퇴사두',  eq: ['mc'],       pl: ['gym'],         s: 4, r: '10-12', rest: 120, lv: 1, ppl: 'legs' },
  { id: 'legext',        n: '레그익스텐션',             part: 'legs', g: '대퇴사두',  eq: ['mc'],       pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'legcurl',       n: '레그컬',                   part: 'legs', g: '햄스트링',  eq: ['mc'],       pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'lyinglegcurl',  n: '라잉 레그컬',              part: 'legs', g: '햄스트링',  eq: ['mc'],       pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'seatedlegcurl', n: '시티드 레그컬',            part: 'legs', g: '햄스트링',  eq: ['mc'],       pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'rdlleg',        n: '루마니안 데드리프트 (하체)', part: 'legs', g: '햄스트링·둔근', eq: ['bb', 'db'], pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 120, lv: 2, ppl: 'legs' },
  { id: 'lunge',         n: '런지',                     part: 'legs', g: '대퇴사두·둔근', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'walkinglunge',  n: '워킹런지',                 part: 'legs', g: '대퇴사두·둔근', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '12-16', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'reverselunge',  n: '리버스런지',               part: 'legs', g: '둔근',      eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'sidelunge',     n: '사이드런지',               part: 'legs', g: '내전근',    eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'hipadduction',  n: '힙 어덕션 머신',           part: 'legs', g: '내전근',    eq: ['mc'],       pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'stepup',        n: '스텝업',                   part: 'legs', g: '둔근',      eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'hipthrust',     n: '힙쓰러스트',               part: 'legs', g: '둔근',      eq: ['bb', 'db'], pl: ['gym', 'home'], s: 4, r: '10-12', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'glutebridge',   n: '글루트 브릿지',            part: 'legs', g: '둔근',      eq: ['bw', 'bb'],       pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'calfraise',     n: '카프레이즈',               part: 'legs', g: '종아리',    eq: ['bw', 'db'], pl: ['gym', 'home'], s: 4, r: '15-20', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'seatedcalf',    n: '시티드 카프레이즈',        part: 'legs', g: '종아리',    eq: ['mc'],       pl: ['gym'],         s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'hacksquat',     n: '핵스쿼트',                 part: 'legs', g: '대퇴사두',  eq: ['mc'],       pl: ['gym'],         s: 3, r: '10-12', rest: 120, lv: 2, ppl: 'legs' },
  { id: 'smithsquat',    n: '스미스머신 스쿼트',        part: 'legs', g: '대퇴사두',  eq: ['sm'],       pl: ['gym'],         s: 4, r: '10-12', rest: 120, lv: 1, ppl: 'legs' },
  { id: 'sldl',          n: '싱글레그 데드리프트',      part: 'legs', g: '햄스트링·밸런스', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 75, lv: 2, ppl: 'legs' },
  { id: 'glutekickback', n: '글루트 킥백',              part: 'legs', g: '둔근',      eq: ['cb', 'band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'hipabduction',  n: '힙 어브덕션',              part: 'legs', g: '중둔근',    eq: ['mc', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'jumpsquat',     n: '점프스쿼트',               part: 'legs', g: '하체 파워',  eq: ['bw'],       pl: ['gym', 'home'], s: 3, r: '10-15', rest: 75, lv: 2, ppl: 'legs' },
  { id: 'wallsit',       n: '월싯',                     part: 'legs', g: '대퇴사두',  eq: ['bw'],       pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'boxsquat',      n: '박스스쿼트',               part: 'legs', g: '둔근·대퇴사두', eq: ['bb', 'bw'], pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 120, lv: 2, ppl: 'legs' },
  { id: 'goblet',        n: '고블릿 스쿼트',            part: 'legs', g: '대퇴사두',  eq: ['db'],       pl: ['gym', 'home'], s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'legs' },

  // ─── 어깨 (30) ────────────────────────────────────────────────────────────
  { id: 'ohp',                n: '오버헤드 프레스',        part: 'shoulders', g: '전면삼각', eq: ['bb'],         pl: ['gym'],         s: 4, r: '6-10',  rest: 120, lv: 2, ppl: 'push' },
  { id: 'dbshoulderpress',    n: '덤벨 숄더프레스',        part: 'shoulders', g: '전면·측면', eq: ['db'],        pl: ['gym', 'home'], s: 4, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'seateddbpress',      n: '시티드 덤벨프레스',      part: 'shoulders', g: '전면·측면', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'arnold',             n: '아놀드 프레스',          part: 'shoulders', g: '삼각근 전체', eq: ['db'],      pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'push' },
  { id: 'militarypress',      n: '밀리터리 프레스',        part: 'shoulders', g: '전면삼각', eq: ['bb'],         pl: ['gym'],         s: 4, r: '5-8',   rest: 150, lv: 3, ppl: 'push' },
  { id: 'pushpress',          n: '푸시프레스',             part: 'shoulders', g: '삼각근 파워', eq: ['bb'],      pl: ['gym'],         s: 3, r: '3-6',   rest: 150, lv: 3, ppl: 'push' },
  { id: 'latraise',           n: '사이드 레터럴레이즈',    part: 'shoulders', g: '측면삼각', eq: ['db'],         pl: ['gym', 'home'], s: 4, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'frontraise',         n: '프론트레이즈',           part: 'shoulders', g: '전면삼각', eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'bentoverraise',      n: '벤트오버 레터럴레이즈',  part: 'shoulders', g: '후면삼각', eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'cablelatraise',      n: '케이블 사이드레터럴',    part: 'shoulders', g: '측면삼각', eq: ['cb'],         pl: ['gym'],         s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'reardeltfly',        n: '리어델트 플라이',        part: 'shoulders', g: '후면삼각', eq: ['mc', 'db'],   pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'cablereardelt',      n: '케이블 리어델트 플라이', part: 'shoulders', g: '후면삼각', eq: ['cb'],         pl: ['gym'],         s: 3, r: '12-15', rest: 75, lv: 2, ppl: 'push' },
  { id: 'uprow',              n: '업라이트로우',           part: 'shoulders', g: '측면삼각·승모', eq: ['bb', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'facepullsh',         n: '페이스풀 (어깨)',        part: 'shoulders', g: '후면삼각', eq: ['cb', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'push' },
  { id: 'smithshoulderpress', n: '스미스머신 숄더프레스',  part: 'shoulders', g: '전면삼각', eq: ['sm'],         pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'landminepress',      n: '랜드마인 프레스',        part: 'shoulders', g: '전면삼각', eq: ['bb'],         pl: ['gym'],         s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'push' },
  { id: 'platefrontraise',    n: '플레이트 프론트레이즈',  part: 'shoulders', g: '전면삼각', eq: ['plate'],         pl: ['gym'],         s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'sixwayraise',        n: '6웨이 레이즈',           part: 'shoulders', g: '삼각근 전체', eq: ['db'],      pl: ['gym', 'home'], s: 3, r: '8-10',  rest: 60, lv: 2, ppl: 'push' },
  { id: 'cubanrotation',      n: '쿠반 로테이션',          part: 'shoulders', g: '회전근개', eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 2, ppl: 'push' },
  { id: 'onearmlatraise',     n: '원암 레터럴레이즈',      part: 'shoulders', g: '측면삼각', eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'leaninglatraise',    n: '리닝 레터럴레이즈',      part: 'shoulders', g: '측면삼각', eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 2, ppl: 'push' },
  { id: 'zpress',             n: 'Z프레스',                part: 'shoulders', g: '전면삼각·코어', eq: ['bb', 'db'], pl: ['gym', 'home'], s: 3, r: '8-10',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'bradford',           n: '브래드포드 프레스',      part: 'shoulders', g: '삼각근 전체', eq: ['bb'],      pl: ['gym'],         s: 3, r: '10-12', rest: 75, lv: 3, ppl: 'push' },
  { id: 'handstandhold',      n: '핸드스탠드 홀드',        part: 'shoulders', g: '삼각근 안정화', eq: ['bw'],    pl: ['gym', 'home'], s: 3, r: '20-45초', rest: 90, lv: 3, ppl: 'push' },
  { id: 'pikepushupsh',       n: '파이크 푸시업 (어깨)',   part: 'shoulders', g: '전면삼각', eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'bandedlatraise',     n: '밴디드 레터럴레이즈',    part: 'shoulders', g: '측면삼각', eq: ['band'],       pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'push' },
  { id: 'inclinereardelt',    n: '인클라인 리어델트 레이즈', part: 'shoulders', g: '후면삼각', eq: ['db'],       pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 2, ppl: 'push' },
  { id: 'cablefrontraise',    n: '케이블 프론트레이즈',    part: 'shoulders', g: '전면삼각', eq: ['cb'],         pl: ['gym'],         s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'behindneckpress',    n: '비하인드넥 프레스',      part: 'shoulders', g: '측면삼각', eq: ['bb'],         pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'scaption',           n: '스캡션 레이즈',          part: 'shoulders', g: '전면·측면', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },

  // ─── 이두 (15) ────────────────────────────────────────────────────────────
  { id: 'bbcurl',            n: '바벨컬',            part: 'biceps', g: '이두 전체', eq: ['bb'],        pl: ['gym'],         s: 3, r: '8-12',  rest: 75, lv: 1, ppl: 'pull' },
  { id: 'dbcurl',            n: '덤벨컬',            part: 'biceps', g: '이두 전체', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'hammercurl',        n: '해머컬',            part: 'biceps', g: '상완근',    eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'preachercurl',      n: '프리처컬',          part: 'biceps', g: '이두 단두',  eq: ['bb'],  pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'dbpreachercurl',    n: '덤벨 프리처컬',     part: 'biceps', g: '이두 단두',  eq: ['db'],        pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'concentrationcurl', n: '컨센트레이션컬',    part: 'biceps', g: '이두 피크',  eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'cablecurl',         n: '케이블컬',          part: 'biceps', g: '이두 전체', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'incdbcurl',         n: '인클라인 덤벨컬',   part: 'biceps', g: '이두 장두',  eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'spidercurl',        n: '스파이더컬',        part: 'biceps', g: '이두 단두',  eq: ['db', 'bb'],  pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'cablehammer',       n: '케이블 해머컬',     part: 'biceps', g: '상완근',    eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'reversecurl',       n: '리버스컬',          part: 'biceps', g: '전완',      eq: ['bb', 'db'],  pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'onearmcablecurl',   n: '원암 케이블컬',     part: 'biceps', g: '이두 피크',  eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'pull' },

  // ─── 삼두 (15) ────────────────────────────────────────────────────────────
  { id: 'pushdown',          n: '케이블 푸시다운',            part: 'triceps', g: '삼두 외측', eq: ['cb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'push' },
  { id: 'ropepushdown',      n: '로프 푸시다운',              part: 'triceps', g: '삼두 외측', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'ohext',             n: '오버헤드 트라이셉스 익스텐션', part: 'triceps', g: '삼두 장두', eq: ['db'],      pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'push' },
  { id: 'lyingext',          n: '라잉 트라이셉스 익스텐션',   part: 'triceps', g: '삼두 장두', eq: ['bb', 'db'],  pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'dipstri',           n: '딥스 (삼두)',                part: 'triceps', g: '삼두 전체', eq: ['bw'],        pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'closegripbench',    n: '클로즈그립 벤치프레스',      part: 'triceps', g: '삼두 내측', eq: ['bb'],        pl: ['gym'],         s: 3, r: '8-10',  rest: 90, lv: 2, ppl: 'push' },
  { id: 'kickback',          n: '트라이셉스 킥백',            part: 'triceps', g: '삼두 외측', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'benchdip',          n: '벤치딥스',                   part: 'triceps', g: '삼두 전체', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'skullcrusher',      n: '스컬크러셔',                 part: 'triceps', g: '삼두 장두', eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'push' },
  { id: 'revpushdown',       n: '리버스그립 푸시다운',        part: 'triceps', g: '삼두 내측', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'diamondpushuptri',  n: '다이아몬드 푸시업 (삼두)',   part: 'triceps', g: '삼두 전체', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'ohropeext',         n: '오버헤드 로프 익스텐션',     part: 'triceps', g: '삼두 장두', eq: ['cb'],        pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'onearmohext',       n: '원암 오버헤드 익스텐션',     part: 'triceps', g: '삼두 장두', eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '12-15', rest: 75, lv: 1, ppl: 'push' },

  // ─── 복근 (30) ────────────────────────────────────────────────────────────
  { id: 'crunch',           n: '크런치',            part: 'abs', g: '상복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'core' },
  { id: 'revcrunch',        n: '리버스크런치',      part: 'abs', g: '하복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'bicyclecrunch',    n: '바이시클크런치',    part: 'abs', g: '복사근',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'core' },
  { id: 'plank',            n: '플랭크',            part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 60, lv: 1, ppl: 'core' },
  { id: 'sideplank',        n: '사이드플랭크',      part: 'abs', g: '복사근',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '30-45초', rest: 60, lv: 1, ppl: 'core' },
  { id: 'legraise',         n: '레그레이즈',        part: 'abs', g: '하복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'hanginglegraise',  n: '행잉 레그레이즈',   part: 'abs', g: '하복부',     eq: ['bw'],         pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 3, ppl: 'core' },
  { id: 'russiantwist',     n: '러시안트위스트',    part: 'abs', g: '복사근',     eq: ['bw', 'db', 'plate'],   pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'core' },
  { id: 'mountainclimber',  n: '마운틴클라이머',    part: 'abs', g: '코어·유산소', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '30-40', rest: 60, lv: 1, ppl: 'core' },
  { id: 'deadbug',          n: '데드버그',          part: 'abs', g: '코어 안정화', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '12-16', rest: 60, lv: 1, ppl: 'core' },
  { id: 'hollowhold',       n: '할로우홀드',        part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 2, ppl: 'core' },
  { id: 'vup',              n: '브이업',            part: 'abs', g: '복직근',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'core' },
  { id: 'cablecrunch',      n: '케이블 크런치',     part: 'abs', g: '상복부',     eq: ['cb'],         pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'abwheel',          n: '앱휠 롤아웃',       part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 75, lv: 3, ppl: 'core' },
  { id: 'seatedknee',       n: '시티드 니턱',       part: 'abs', g: '하복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'core' },
  { id: 'dbsidebend',       n: '덤벨 사이드 벤드',  part: 'abs', g: '복사근',     eq: ['db'],         pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'heeltouch',        n: '힐터치',            part: 'abs', g: '복사근',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'core' },
  { id: 'flutterkick',      n: '플러터킥',          part: 'abs', g: '하복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'core' },
  { id: 'pallofpress',      n: '팔로프 프레스',     part: 'abs', g: '안티로테이션', eq: ['cb', 'band'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'core' },
  { id: 'cablewoodchop',    n: '케이블 우드찹',     part: 'abs', g: '복사근',     eq: ['cb'],         pl: ['gym'],         s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'core' },
  // ─── 2026-11-28 Twice 새 클립으로 자리를 만든 종목(맨 뒤에 붙여 부위별 번호를 밀지 않는다) ───
  { id: 'assistedpullup',    n: '어시스티드 풀업',       part: 'back', g: '광배',      eq: ['mc', 'band'], pl: ['gym', 'home'], s: 3, r: '8-12',  rest: 90, lv: 1, ppl: 'pull' },
  { id: 'ezcurl', n: 'EZ바 컬', part: 'biceps', g: '이두 전체', eq: ['bb'], pl: ['gym'], s: 3, r: '8-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'machinepreacher', n: '머신 프리처컬', part: 'biceps', g: '이두 단두', eq: ['mc'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'onearmpushdown', n: '원암 케이블 푸시다운', part: 'triceps', g: '삼두 외측', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'push' },
  { id: 'dipmachine', n: '시티드 딥 머신', part: 'triceps', g: '삼두 전체', eq: ['mc'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'push' },
  { id: 'cablekickback', n: '케이블 킥백', part: 'triceps', g: '삼두 외측', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'abcrunchmc', n: '앱크런치 머신', part: 'abs', g: '상복부', eq: ['mc'], pl: ['gym'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'declinesitup', n: '디클라인 싯업', part: 'abs', g: '상복부', eq: ['bw'], pl: ['gym'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'hangingkneeraise', n: '행잉 니레이즈', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'captainschair', n: '캡틴스 체어 니레이즈', part: 'abs', g: '하복부', eq: ['mc'], pl: ['gym'], s: 3, r: '10-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'onearmlatpull', n: '원암 랫풀다운', part: 'back', g: '광배', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'seatedrowmc', n: '시티드 로우 머신', part: 'back', g: '등 중부', eq: ['mc'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'highrowmc', n: '하이 로우 머신', part: 'back', g: '광배·등 상부', eq: ['mc'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'inclinechestpressmc', n: '인클라인 체스트프레스 머신', part: 'chest', g: '가슴 상부', eq: ['mc'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'push' },
  { id: 'seatedhipabd', n: '시티드 힙 어브덕션 머신', part: 'legs', g: '중둔근', eq: ['mc'], pl: ['gym'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
];

// ─── 조회 헬퍼 ──────────────────────────────────────────────────────────────
/**
 * 영상이 아직 없는 종목(2026-11-13 · 12-03 · 12-09 에 목록에서 뺐던 18개).
 * 2026-12-26 대표 "라이브러리에는 모든 운동종목이 있으면 좋으니까 … 사진으로라도 준비해놓고 영상이 준비중입니다 띄우자":
 * 같은 날 저녁 "영상은 없더라도 구현은 다 해놓아야지" 로 아래 MORE 와 함께 늘 보인다(mediaAlias.ts pickList):
 * 사진(poster)이 버킷에 있으면 사진과 "영상 준비 중입니다", 없으면 글로 안내한다. 목록에서는 영상 있는 종목 뒤.
 * 자동 루틴 · 오늘 운동 조절 · 코치는 EX 와, 여기서 영상이 올라온 것(아래 autoEx)에서 고른다. 영상이 생겨도 줄을 옮길 필요가 없다.
 * 다이아몬드 푸시업(삼두)은 가슴 다이아몬드 푸시업 영상을 같이 쓴다.
 */
export const STILLS: Exercise[] = [
  { id: 'woodchop',         n: '우드찹',            part: 'abs', g: '복사근',     eq: ['db', 'band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'shoulderpressmc', n: '숄더프레스 머신',        part: 'shoulders', g: '전면삼각', eq: ['mc'],         pl: ['gym'],         s: 3, r: '8-12',  rest: 90, lv: 1, ppl: 'push' },
  { id: 'curl21s',           n: '21s 컬',            part: 'biceps', g: '이두 전체', eq: ['bb'],        pl: ['gym'],         s: 3, r: '21',    rest: 75, lv: 2, ppl: 'pull' },
  { id: 'dragcurl',          n: '드래그컬',          part: 'biceps', g: '이두 장두',  eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'zottman',           n: '조트만컬',          part: 'biceps', g: '이두·전완',  eq: ['db'],        pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'widecurl',          n: '와이드그립컬',      part: 'biceps', g: '이두 단두',  eq: ['bb'],        pl: ['gym'],         s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'jmpress',           n: 'JM프레스',                   part: 'triceps', g: '삼두 장두', eq: ['bb'],        pl: ['gym'],         s: 3, r: '8-10',  rest: 90, lv: 3, ppl: 'push' },
  { id: 'bandedpushdown',    n: '밴디드 푸시다운',            part: 'triceps', g: '삼두 외측', eq: ['band'],      pl: ['gym', 'home'], s: 3, r: '15-20', rest: 75, lv: 1, ppl: 'push' },
  { id: 'toetouch',         n: '토터치',            part: 'abs', g: '상복부',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'core' },
  { id: 'plankjack',        n: '플랭크잭',          part: 'abs', g: '코어·유산소', eq: ['bw'],        pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 2, ppl: 'core' },
  { id: 'scorpion',         n: '스콜피온',          part: 'abs', g: '복사근·가동성', eq: ['bw'],      pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'core' },
  { id: 'dragonflag',       n: '드래곤플래그',      part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '5-8',   rest: 90, lv: 3, ppl: 'core' },
  { id: 'lsit',             n: 'L싯',               part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '15-30초', rest: 75, lv: 3, ppl: 'core' },
  { id: 'windshieldwiper',  n: '윈드쉴드와이퍼',    part: 'abs', g: '복사근',     eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 3, ppl: 'core' },
  { id: 'copenhagen',       n: '코펜하겐 플랭크',   part: 'abs', g: '내전근·복사근', eq: ['bw'],      pl: ['gym', 'home'], s: 3, r: '20-30초', rest: 60, lv: 3, ppl: 'core' },
  { id: 'hollowrock',       n: '할로우락',          part: 'abs', g: '코어 전체',  eq: ['bw'],         pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 2, ppl: 'core' },
  { id: 'bandedcrunch',     n: '밴디드 크런치',     part: 'abs', g: '상복부',     eq: ['band'],       pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'core' },
  { id: 'hangingwiper',     n: '행잉 윈드쉴드와이퍼', part: 'abs', g: '복사근',   eq: ['bw'],         pl: ['gym'],         s: 3, r: '8-10',  rest: 75, lv: 3, ppl: 'core' },
];

/**
 * 영상이 아직 없는 종목 151개 — 110개(2026-12-26 대표 "영상은 없더라도 구현은 다 해놓아야지") + 도구 · 자세 변형 41개(12-30, 맨 끝 묶음).
 * 헬스장에서 흔히 하는데 앱에 이름조차 없던 것들 — 공개 종목 목록 셋(이름 1,355개)과 맞대 보고 골랐다. 손잡이 · 도구만 다른 것은 별명(exerciseAlias.ts)으로 찾아지게 했고, 그중 흔한 41개는 12-30 에 제 종목으로 옮겼다.
 * 검색 · 종목 바꾸기 · 내 루틴 · 기록은 다른 종목과 똑같이 되고, 영상이 나올 자리에는 "영상 준비 중입니다"와 글 안내가 나온다. 다른 종목의 사진을 대신 보여 주지 않는다.
 * 앱이 스스로 고르는 자리는 STILLS 와 같이 영상이 올라온 것만 본다(autoEx).
 */
export const MORE: Exercise[] = [
  // ─── 가슴 (8) ───
  { id: 'dbpullover', n: '덤벨 풀오버', part: 'chest', g: '가슴·광배', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'push' },
  { id: 'smithinclinebench', n: '스미스머신 인클라인 벤치프레스', part: 'chest', g: '가슴 상부', eq: ['sm'], pl: ['gym'], s: 4, r: '8-12', rest: 90, lv: 1, ppl: 'push' },
  { id: 'declinechestpressmc', n: '디클라인 체스트프레스 머신', part: 'chest', g: '가슴 하부', eq: ['mc'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'push' },
  { id: 'cablechestpress', n: '케이블 체스트프레스', part: 'chest', g: '가슴 중부', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'push' },
  { id: 'inclinecablefly', n: '인클라인 케이블 플라이', part: 'chest', g: '가슴 상부', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'onearmpushup', n: '원암 푸시업', part: 'chest', g: '가슴·코어', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 90, lv: 3, ppl: 'push' },
  { id: 'assisteddip', n: '어시스티드 딥스', part: 'chest', g: '가슴·삼두', eq: ['mc', 'band'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'push' },
  { id: 'bandedchestpress', n: '밴디드 체스트프레스', part: 'chest', g: '가슴 중부', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'push' },
  // ─── 등 (13) ───
  { id: 'meadowsrow', n: '메도우 로우', part: 'back', g: '광배', eq: ['bb'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 2, ppl: 'pull' },
  { id: 'smithrow', n: '스미스머신 로우', part: 'back', g: '광배·등 상부', eq: ['sm'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'onearmcablerow', n: '원암 케이블로우', part: 'back', g: '광배', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'lowrowmc', n: '로우 로우 머신', part: 'back', g: '광배 하부', eq: ['mc'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'pullovermc', n: '풀오버 머신', part: 'back', g: '광배', eq: ['mc'], pl: ['gym'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'scappullup', n: '스캐풀라 풀업', part: 'back', g: '광배·승모 하부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'muscleup', n: '머슬업', part: 'back', g: '광배·가슴', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '3-6', rest: 150, lv: 3, ppl: 'pull' },
  { id: 'superman', n: '슈퍼맨', part: 'back', g: '척추기립근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'backextmc', n: '백익스텐션 머신', part: 'back', g: '척추기립근', eq: ['mc'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedrow', n: '밴디드 로우', part: 'back', g: '광배', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'renegaderow', n: '레니게이드 로우', part: 'back', g: '광배·코어', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '12-16', rest: 75, lv: 2, ppl: 'pull' },
  { id: 'neckcurl', n: '넥 컬', part: 'back', g: '목 앞쪽', eq: ['bw', 'plate'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'neckext', n: '넥 익스텐션', part: 'back', g: '목 뒤쪽', eq: ['bw', 'plate'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 2, ppl: 'pull' },
  // ─── 하체 (35) ───
  { id: 'sumodeadlift', n: '스모 데드리프트', part: 'legs', g: '둔근·내전근', eq: ['bb'], pl: ['gym'], s: 4, r: '5-8', rest: 150, lv: 2, ppl: 'legs' },
  { id: 'trapbardeadlift', n: '트랩바 데드리프트', part: 'legs', g: '둔근·대퇴사두', eq: ['bb'], pl: ['gym'], s: 4, r: '6-10', rest: 150, lv: 2, ppl: 'legs' },
  { id: 'stiffdeadlift', n: '스티프레그 데드리프트', part: 'legs', g: '햄스트링', eq: ['bb', 'db'], pl: ['gym', 'home'], s: 3, r: '8-10', rest: 120, lv: 2, ppl: 'legs' },
  { id: 'dbdeadlift', n: '덤벨 데드리프트', part: 'legs', g: '둔근·햄스트링', eq: ['db', 'kb'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'smithrdl', n: '스미스머신 루마니안 데드리프트', part: 'legs', g: '햄스트링·둔근', eq: ['sm'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'vsquat', n: '브이스쿼트 머신', part: 'legs', g: '대퇴사두·둔근', eq: ['mc'], pl: ['gym'], s: 4, r: '8-12', rest: 120, lv: 1, ppl: 'legs' },
  { id: 'pendulumsquat', n: '펜듈럼 스쿼트', part: 'legs', g: '대퇴사두', eq: ['mc'], pl: ['gym'], s: 3, r: '8-12', rest: 120, lv: 2, ppl: 'legs' },
  { id: 'beltsquat', n: '벨트 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['mc'], pl: ['gym'], s: 3, r: '10-15', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'hipthrustmc', n: '힙쓰러스트 머신', part: 'legs', g: '둔근', eq: ['mc'], pl: ['gym'], s: 4, r: '8-12', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'smithhipthrust', n: '스미스머신 힙쓰러스트', part: 'legs', g: '둔근', eq: ['sm'], pl: ['gym'], s: 4, r: '8-12', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'nordiccurl', n: '노르딕 햄스트링 컬', part: 'legs', g: '햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '3-6', rest: 120, lv: 3, ppl: 'legs' },
  { id: 'ghr', n: '글루트 햄 레이즈', part: 'legs', g: '햄스트링·둔근', eq: ['bw'], pl: ['gym'], s: 3, r: '6-10', rest: 120, lv: 3, ppl: 'legs' },
  { id: 'slidinglegcurl', n: '슬라이딩 레그컬', part: 'legs', g: '햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 75, lv: 2, ppl: 'legs' },
  { id: 'sissysquat', n: '시시 스쿼트', part: 'legs', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 90, lv: 3, ppl: 'legs' },
  { id: 'pistolsquat', n: '피스톨 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 90, lv: 3, ppl: 'legs' },
  { id: 'zerchersquat', n: '저처 스쿼트', part: 'legs', g: '대퇴사두·코어', eq: ['bb'], pl: ['gym'], s: 3, r: '6-10', rest: 150, lv: 3, ppl: 'legs' },
  { id: 'overheadsquat', n: '오버헤드 스쿼트', part: 'legs', g: '하체·어깨 안정화', eq: ['bb'], pl: ['gym'], s: 3, r: '5-8', rest: 120, lv: 3, ppl: 'legs' },
  { id: 'splitsquat', n: '스플릿 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['bw', 'db', 'bb'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'smithsplitsquat', n: '스미스머신 스플릿 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['sm'], pl: ['gym'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'legs' },
  { id: 'curtsylunge', n: '커트시 런지', part: 'legs', g: '둔근·중둔근', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'cossacksquat', n: '코사크 스쿼트', part: 'legs', g: '내전근·둔근', eq: ['bw', 'db', 'kb'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 2, ppl: 'legs' },
  { id: 'pullthrough', n: '케이블 풀스루', part: 'legs', g: '둔근·햄스트링', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'glutekickbackmc', n: '글루트 킥백 머신', part: 'legs', g: '둔근', eq: ['mc'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'donkeykick', n: '덩키킥', part: 'legs', g: '둔근', eq: ['bw', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'firehydrant', n: '파이어 하이드런트', part: 'legs', g: '중둔근', eq: ['bw', 'band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'sidelegraise', n: '사이드 레그레이즈', part: 'legs', g: '중둔근', eq: ['bw', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'clamshell', n: '클램쉘', part: 'legs', g: '중둔근', eq: ['bw', 'band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'bandwalk', n: '밴드 사이드워크', part: 'legs', g: '중둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'singlelegbridge', n: '싱글레그 글루트 브릿지', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'calfraisemc', n: '스탠딩 카프레이즈 머신', part: 'legs', g: '종아리', eq: ['mc', 'sm'], pl: ['gym'], s: 4, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'legpresscalf', n: '레그프레스 카프레이즈', part: 'legs', g: '종아리', eq: ['mc'], pl: ['gym'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'tibialisraise', n: '티비알리스 레이즈', part: 'legs', g: '정강이 앞', eq: ['bw', 'band'], pl: ['gym', 'home'], s: 3, r: '15-25', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'boxjump', n: '박스 점프', part: 'legs', g: '하체 파워', eq: ['bw'], pl: ['gym'], s: 3, r: '5-8', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'jumplunge', n: '점프 런지', part: 'legs', g: '하체 파워', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-16', rest: 75, lv: 2, ppl: 'legs' },
  { id: 'reversehyper', n: '리버스 하이퍼익스텐션', part: 'legs', g: '둔근·척추기립근', eq: ['mc', 'bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'legs' },
  // ─── 어깨 (8) ───
  { id: 'reversepecdeck', n: '리버스 펙덱', part: 'shoulders', g: '후면삼각', eq: ['mc'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'latraisemc', n: '사이드 레터럴 머신', part: 'shoulders', g: '측면삼각', eq: ['mc'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'yraise', n: 'Y레이즈', part: 'shoulders', g: '승모 하부·후면삼각', eq: ['db', 'bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandpullapart', n: '밴드 풀어파트', part: 'shoulders', g: '후면삼각·승모', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'externalrotation', n: '익스터널 로테이션', part: 'shoulders', g: '회전근개', eq: ['cb', 'band', 'db'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'internalrotation', n: '인터널 로테이션', part: 'shoulders', g: '회전근개', eq: ['cb', 'band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'push' },
  { id: 'handstandpushup', n: '핸드스탠드 푸시업', part: 'shoulders', g: '삼각근 전체·삼두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '3-8', rest: 120, lv: 3, ppl: 'push' },
  { id: 'bandedshoulderpress', n: '밴디드 숄더프레스', part: 'shoulders', g: '전면·측면', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'push' },
  // ─── 이두 (3) ───
  { id: 'bayesiancurl', n: '베이지안 케이블컬', part: 'biceps', g: '이두 장두', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'highcablecurl', n: '하이 케이블컬', part: 'biceps', g: '이두 피크', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedcurl', n: '밴디드 컬', part: 'biceps', g: '이두 전체', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'pull' },
  // ─── 삼두 (3) ───
  { id: 'tatepress', n: '테이트 프레스', part: 'triceps', g: '삼두 내측', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'triextmc', n: '트라이셉스 익스텐션 머신', part: 'triceps', g: '삼두 전체', eq: ['mc'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'crossbodycableext', n: '크로스바디 케이블 익스텐션', part: 'triceps', g: '삼두 전체', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  // ─── 복근 (11) ───
  { id: 'situp', n: '싯업', part: 'abs', g: '복직근', eq: ['bw', 'plate'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'core' },
  { id: 'toestobar', n: '토즈투바', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-12', rest: 90, lv: 3, ppl: 'core' },
  { id: 'birddog', n: '버드독', part: 'abs', g: '코어 안정화', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-16', rest: 45, lv: 1, ppl: 'core' },
  { id: 'rotarytorsomc', n: '로터리 토르소 머신', part: 'abs', g: '복사근', eq: ['mc'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'core' },
  { id: 'reverseplank', n: '리버스 플랭크', part: 'abs', g: '코어·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 1, ppl: 'core' },
  { id: 'plankupdown', n: '플랭크 업다운', part: 'abs', g: '코어·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'core' },
  { id: 'plankshouldertap', n: '플랭크 숄더탭', part: 'abs', g: '코어 안정화', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 60, lv: 2, ppl: 'core' },
  { id: 'sidecrunch', n: '사이드 크런치', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 1, ppl: 'core' },
  { id: 'stomachvacuum', n: '스토막 배큠', part: 'abs', g: '복횡근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-20초', rest: 45, lv: 1, ppl: 'core' },
  { id: 'landminetwist', n: '랜드마인 트위스트', part: 'abs', g: '복사근', eq: ['bb'], pl: ['gym'], s: 3, r: '10-16', rest: 75, lv: 2, ppl: 'core' },
  { id: 'suitcasecarry', n: '수트케이스 캐리', part: 'abs', g: '복사근·전완', eq: ['db', 'kb'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 1, ppl: 'core' },
  // ─── 전완 (7) ───
  { id: 'wristcurl', n: '리스트컬', part: 'forearms', g: '전완 안쪽', eq: ['db', 'bb', 'cb'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'revwristcurl', n: '리버스 리스트컬', part: 'forearms', g: '전완 바깥쪽', eq: ['db', 'bb', 'cb'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'wristroller', n: '리스트 롤러', part: 'forearms', g: '전완 전체', eq: ['etc'], pl: ['gym', 'home'], s: 3, r: '2-4', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'handgripper', n: '악력기', part: 'forearms', g: '악력', eq: ['etc'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'farmerwalk', n: '파머스 워크', part: 'forearms', g: '악력·전신', eq: ['db', 'kb'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'deadhang', n: '데드행', part: 'forearms', g: '악력·광배', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-60초', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'platepinch', n: '플레이트 핀치', part: 'forearms', g: '악력', eq: ['plate'], pl: ['gym', 'home'], s: 3, r: '15-30초', rest: 60, lv: 1, ppl: 'pull' },
  // ─── 전신 (22) ───
  { id: 'kbswing', n: '케틀벨 스윙', part: 'full', g: '둔근·햄스트링', eq: ['kb', 'db'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 75, lv: 2, ppl: 'full' },
  { id: 'kbclean', n: '케틀벨 클린', part: 'full', g: '파워', eq: ['kb', 'db'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 75, lv: 2, ppl: 'full' },
  { id: 'powerclean', n: '파워클린', part: 'full', g: '파워', eq: ['bb'], pl: ['gym'], s: 4, r: '3-5', rest: 150, lv: 3, ppl: 'full' },
  { id: 'cleanjerk', n: '클린 앤 저크', part: 'full', g: '파워', eq: ['bb'], pl: ['gym'], s: 4, r: '1-3', rest: 180, lv: 3, ppl: 'full' },
  { id: 'snatch', n: '스내치', part: 'full', g: '파워', eq: ['bb'], pl: ['gym'], s: 4, r: '1-3', rest: 180, lv: 3, ppl: 'full' },
  { id: 'cleanpress', n: '클린 앤 프레스', part: 'full', g: '둔근·어깨', eq: ['bb', 'db', 'kb'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 120, lv: 3, ppl: 'full' },
  { id: 'highpull', n: '하이풀', part: 'full', g: '파워', eq: ['bb', 'kb'], pl: ['gym'], s: 3, r: '5-8', rest: 120, lv: 2, ppl: 'full' },
  { id: 'thruster', n: '쓰러스터', part: 'full', g: '하체·어깨', eq: ['bb', 'db', 'kb'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 120, lv: 2, ppl: 'full' },
  { id: 'burpee', n: '버피', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-15', rest: 60, lv: 2, ppl: 'full' },
  { id: 'turkishgetup', n: '터키시 겟업', part: 'full', g: '코어·어깨', eq: ['kb', 'db'], pl: ['gym', 'home'], s: 3, r: '1-3', rest: 90, lv: 3, ppl: 'full' },
  { id: 'wallball', n: '월볼', part: 'full', g: '하체·어깨', eq: ['etc'], pl: ['gym'], s: 3, r: '12-20', rest: 75, lv: 2, ppl: 'full' },
  { id: 'ballslam', n: '볼 슬램', part: 'full', g: '광배·코어', eq: ['etc'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'full' },
  { id: 'battlerope', n: '배틀로프', part: 'full', g: '어깨·유산소', eq: ['etc'], pl: ['gym'], s: 3, r: '20-30초', rest: 60, lv: 1, ppl: 'full' },
  { id: 'sledpush', n: '슬레드 푸시', part: 'full', g: '하체·유산소', eq: ['etc'], pl: ['gym'], s: 3, r: '15-30초', rest: 90, lv: 2, ppl: 'full' },
  { id: 'sledpull', n: '슬레드 풀', part: 'full', g: '등·하체', eq: ['etc'], pl: ['gym'], s: 3, r: '15-30초', rest: 90, lv: 2, ppl: 'full' },
  { id: 'bearcrawl', n: '베어 크롤', part: 'full', g: '코어·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 1, ppl: 'full' },
  { id: 'jumpingjack', n: '점핑잭', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'dbsnatch', n: '덤벨 스내치', part: 'full', g: '파워', eq: ['db', 'kb'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 90, lv: 2, ppl: 'full' },
  { id: 'inchworm', n: '인치웜', part: 'full', g: '코어·햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 45, lv: 1, ppl: 'full' },
  { id: 'highknees', n: '하이니', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'jumprope', n: '줄넘기', part: 'full', g: '유산소·종아리', eq: ['bw', 'etc'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'skaterjump', n: '스케이터 점프', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 2, ppl: 'full' },
  // ─── 도구 · 자세 변형 41개(12/30) — 전에는 별명으로만 찾아지던 것도 제 종목으로 ───
  { id: 'pinpress', n: '핀 프레스', part: 'chest', g: '가슴·삼두', eq: ['bb'], pl: ['gym'], s: 4, r: '3-6', rest: 150, lv: 2, ppl: 'push' },
  { id: 'ringdips', n: '링 딥스', part: 'chest', g: '가슴·삼두', eq: ['etc'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 120, lv: 3, ppl: 'push' },
  { id: 'weighteddip', n: '중량 딥스', part: 'chest', g: '가슴 하부', eq: ['plate', 'db'], pl: ['gym'], s: 4, r: '5-8', rest: 150, lv: 3, ppl: 'push' },
  { id: 'weightedpullup', n: '중량 풀업', part: 'back', g: '광배', eq: ['plate', 'db'], pl: ['gym', 'home'], s: 4, r: '4-8', rest: 150, lv: 3, ppl: 'pull' },
  { id: 'cableshrug', n: '케이블 슈러그', part: 'back', g: '승모근', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'dbrdl', n: '덤벨 루마니안 데드리프트', part: 'back', g: '후면사슬', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'ropestraightarm', n: '로프 암풀다운', part: 'back', g: '광배', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'cablerdl', n: '케이블 루마니안 데드리프트', part: 'back', g: '후면사슬', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'pull' },
  { id: 'weightedchinup', n: '중량 친업', part: 'back', g: '광배·이두', eq: ['plate', 'db'], pl: ['gym', 'home'], s: 4, r: '4-8', rest: 150, lv: 3, ppl: 'pull' },
  { id: 'gymballsquat', n: '짐볼 월스쿼트', part: 'legs', g: '대퇴사두', eq: ['etc'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'overheadlunge', n: '오버헤드 런지', part: 'legs', g: '하체·어깨 안정화', eq: ['bb', 'db', 'plate'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 90, lv: 3, ppl: 'legs' },
  { id: 'barbellstepup', n: '바벨 스텝업', part: 'legs', g: '둔근·대퇴사두', eq: ['bb'], pl: ['gym'], s: 3, r: '8-10', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'monsterwalk', n: '몬스터 워크', part: 'legs', g: '중둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'singlelegcalf', n: '싱글레그 카프레이즈', part: 'legs', g: '종아리', eq: ['bw', 'db'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'smithcalf', n: '스미스머신 카프레이즈', part: 'legs', g: '종아리', eq: ['sm'], pl: ['gym'], s: 4, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'dblunge', n: '덤벨 런지', part: 'legs', g: '대퇴사두·둔근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'dbreverselunge', n: '덤벨 리버스런지', part: 'legs', g: '둔근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'barbellreverselunge', n: '바벨 리버스런지', part: 'legs', g: '둔근·대퇴사두', eq: ['bb'], pl: ['gym'], s: 3, r: '8-10', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'dbbulgarian', n: '덤벨 불가리안 스플릿 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 90, lv: 2, ppl: 'legs' },
  { id: 'dbstepup', n: '덤벨 스텝업', part: 'legs', g: '둔근·대퇴사두', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 75, lv: 1, ppl: 'legs' },
  { id: 'dbcalfraise', n: '덤벨 카프레이즈', part: 'legs', g: '종아리', eq: ['db'], pl: ['gym', 'home'], s: 4, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandkickback', n: '밴드 글루트 킥백', part: 'legs', g: '둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'onearmdbpress', n: '원암 덤벨 숄더프레스', part: 'shoulders', g: '전면·측면', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 75, lv: 1, ppl: 'push' },
  { id: 'cableshoulderpress', n: '케이블 숄더프레스', part: 'shoulders', g: '전면·측면', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 75, lv: 1, ppl: 'push' },
  { id: 'cableyraise', n: '케이블 Y레이즈', part: 'shoulders', g: '측면삼각·승모', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'cableuprightrow', n: '케이블 업라이트로우', part: 'shoulders', g: '측면삼각·승모', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'dbuprightrow', n: '덤벨 업라이트로우', part: 'shoulders', g: '측면삼각·승모', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'seatedlatraise', n: '시티드 사이드 레터럴레이즈', part: 'shoulders', g: '측면삼각', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'bandfacepull', n: '밴드 페이스풀', part: 'shoulders', g: '후면삼각·승모', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'ezuprow', n: 'EZ바 업라이트로우', part: 'shoulders', g: '측면삼각·승모', eq: ['bb'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'behindbackcablelat', n: '비하인드백 케이블 레터럴레이즈', part: 'shoulders', g: '측면삼각', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'smithuprow', n: '스미스머신 업라이트로우', part: 'shoulders', g: '측면삼각·승모', eq: ['sm'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'inclinehammer', n: '인클라인 해머컬', part: 'biceps', g: '상완근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'pull' },
  { id: 'seateddbcurl', n: '시티드 덤벨컬', part: 'biceps', g: '이두 전체', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'cablereversecurl', n: '케이블 리버스컬', part: 'biceps', g: '전완', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'ezcablecurl', n: 'EZ바 케이블컬', part: 'biceps', g: '이두 전체', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'vbarpushdown', n: '브이바 푸시다운', part: 'triceps', g: '삼두 외측', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'ezpushdown', n: 'EZ바 푸시다운', part: 'triceps', g: '삼두 외측', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'push' },
  { id: 'weightedplank', n: '중량 플랭크', part: 'abs', g: '코어 전체', eq: ['plate'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 2, ppl: 'core' },
  { id: 'bandpallof', n: '밴드 팔로프 프레스', part: 'abs', g: '안티로테이션', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 45, lv: 1, ppl: 'core' },
  { id: 'kbsnatch', n: '케틀벨 스내치', part: 'full', g: '파워', eq: ['kb'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 90, lv: 3, ppl: 'full' },

  // ── 홈트 · 몸풀기 171개 (2027-01-01 대표: "비주류 운동이더라도 모든 운동들이 에셋에 있어야해") ──
  { id: 'bandedsquat', n: '밴드 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedrdl', n: '밴드 루마니안 데드리프트', part: 'legs', g: '햄스트링·둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedglutebridge', n: '밴드 글루트 브릿지', part: 'legs', g: '둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedsplitsquat', n: '밴드 스플릿 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedoverheadext', n: '밴드 오버헤드 익스텐션', part: 'triceps', g: '삼두 장두', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'bandedbentoverrow', n: '밴드 벤트오버 로우', part: 'back', g: '등 두께', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedreversefly', n: '밴드 리버스 플라이', part: 'shoulders', g: '후면삼각', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedpushup', n: '밴드 푸시업', part: 'chest', g: '가슴·삼두', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '8-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'bandedfly', n: '밴드 체스트 플라이', part: 'chest', g: '가슴 외측', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'plankhipdip', n: '플랭크 힙딥', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 45, lv: 1, ppl: 'core' },
  { id: 'sideplankhipdip', n: '사이드 플랭크 힙딥', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'bearplank', n: '베어 플랭크', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'core' },
  { id: 'standingkneetoelbow', n: '스탠딩 니 투 엘보', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 45, lv: 1, ppl: 'core' },
  { id: 'wallpushup', n: '벽 푸시업', part: 'chest', g: '가슴·삼두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'glutebridgemarch', n: '글루트 브릿지 마치', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'proneswimmer', n: '스위머', part: 'back', g: '둔근·척추기립근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'pronelatpulldown', n: '엎드려 랫풀다운', part: 'back', g: '광배·승모 하부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'buttkick', n: '버트킥', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'wallangel', n: '월 엔젤', part: 'shoulders', g: '후면삼각·승모', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'wallsitcalfraise', n: '월싯 카프레이즈', part: 'legs', g: '종아리·대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'wallbridge', n: '벽 힙브릿지', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'squatpulse', n: '스쿼트 펄스', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-25', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'squatcalfraise', n: '스쿼트 카프레이즈', part: 'legs', g: '대퇴사두·종아리', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'squatkneeraise', n: '스쿼트 니업', part: 'legs', g: '대퇴사두·코어', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'lungekneeup', n: '런지 니업', part: 'legs', g: '둔근·대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'standingsidecrunch', n: '스탠딩 사이드 크런치', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'stepjack', n: '스텝잭', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'fastfeet', n: '패스트 피트', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-30초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'shadowboxing', n: '섀도 복싱', part: 'full', g: '어깨·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'toetap', n: '데드버그 발끝 탭', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-20', rest: 45, lv: 1, ppl: 'core' },
  { id: 'singlelegstretch', n: '싱글 레그 스트레치', part: 'abs', g: '복직근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 45, lv: 1, ppl: 'core' },
  { id: 'doublecrunch', n: '더블 크런치', part: 'abs', g: '복직근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'crosscrunch', n: '크로스 크런치', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 1, ppl: 'core' },
  { id: 'frogpump', n: '프로그 펌프', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'kneeplank', n: '무릎 플랭크', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'core' },
  { id: 'plankleglift', n: '플랭크 레그 리프트', part: 'abs', g: '코어·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 2, ppl: 'core' },
  { id: 'spiderplank', n: '스파이더 플랭크', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 2, ppl: 'core' },
  { id: 'planktopike', n: '플랭크 투 파이크', part: 'abs', g: '코어·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'bearshouldertap', n: '베어 숄더탭', part: 'abs', g: '코어 안정화', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 2, ppl: 'core' },
  { id: 'scapularpushup', n: '견갑 푸시업', part: 'chest', g: '앞톱니근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'traise', n: '엎드려 T레이즈', part: 'shoulders', g: '후면삼각·승모', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'wraise', n: '엎드려 W레이즈', part: 'shoulders', g: '승모 하부·후면삼각', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'pull' },
  { id: 'pronelegraise', n: '엎드려 다리 들기', part: 'legs', g: '둔근·햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'sideplankleglift', n: '사이드 플랭크 다리 들기', part: 'abs', g: '복사근·중둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 45, lv: 2, ppl: 'core' },
  { id: 'innerthighraise', n: '이너싸이 레그레이즈', part: 'legs', g: '내전근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 45, lv: 1, ppl: 'legs' },
  { id: 'sittostand', n: '의자 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'chairlegext', n: '의자 레그 익스텐션', part: 'legs', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'towelrow', n: '수건 로우', part: 'back', g: '등 중부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'squatthrust', n: '슬로 버피', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 45, lv: 1, ppl: 'full' },
  { id: 'staggeredpushup', n: '스태거드 푸시업', part: 'chest', g: '가슴 중부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'tpushup', n: 'T 푸시업', part: 'chest', g: '가슴·코어', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'pseudoplanche', n: '슈도 플란체 푸시업', part: 'chest', g: '가슴·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 90, lv: 3, ppl: 'push' },
  { id: 'typewriterpushup', n: '타이프라이터 푸시업', part: 'chest', g: '가슴 외측', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 90, lv: 3, ppl: 'push' },
  { id: 'kneediamondpushup', n: '무릎 다이아몬드 푸시업', part: 'triceps', g: '삼두 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'bodysaw', n: '바디쏘', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'wallwalk', n: '월 워크', part: 'shoulders', g: '전면삼각·코어', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '3-5', rest: 90, lv: 3, ppl: 'push' },
  { id: 'doorrow', n: '문틀 로우', part: 'back', g: '등 중부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'floordip', n: '바닥 딥스', part: 'triceps', g: '삼두 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'push' },
  { id: 'towelcurl', n: '수건 컬', part: 'biceps', g: '이두 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'squathold', n: '스쿼트 홀드', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'sumosquatpulse', n: '스모 스쿼트 펄스', part: 'legs', g: '내전근·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'narrowsquat', n: '내로우 스쿼트', part: 'legs', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'hindusquat', n: '힌두 스쿼트', part: 'legs', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'squatjack', n: '스쿼트 잭', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30초', rest: 45, lv: 2, ppl: 'legs' },
  { id: 'squatsidekick', n: '스쿼트 사이드킥', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'duckwalk', n: '오리걸음', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30초', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'shrimpsquat', n: '슈림프 스쿼트', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 60, lv: 3, ppl: 'legs' },
  { id: 'lungepulse', n: '런지 펄스', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'lungetwist', n: '런지 트위스트', part: 'legs', g: '대퇴사두·코어', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'lateralstepup', n: '사이드 스텝업', part: 'legs', g: '대퇴사두·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bridgeabduction', n: '브릿지 벌리기', part: 'legs', g: '둔근·중둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'singleleghipthrust', n: '싱글레그 힙쓰러스트', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'froglift', n: '엎드려 개구리 들기', part: 'legs', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'seatedheelraise', n: '앉아서 뒤꿈치 들기', part: 'legs', g: '종아리', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'sidelyingcircle', n: '옆으로 누워 다리 돌리기', part: 'legs', g: '중둔근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'boathold', n: '보트 자세 버티기', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 2, ppl: 'core' },
  { id: 'crabtoetouch', n: '크랩 토터치', part: 'abs', g: '코어·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 2, ppl: 'core' },
  { id: 'sideplankrotation', n: '사이드 플랭크 로테이션', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 45, lv: 2, ppl: 'core' },
  { id: 'starplank', n: '스타 플랭크', part: 'abs', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-20초', rest: 45, lv: 3, ppl: 'core' },
  { id: 'butterflysitup', n: '버터플라이 싯업', part: 'abs', g: '복직근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 45, lv: 1, ppl: 'core' },
  { id: 'longarmcrunch', n: '롱암 크런치', part: 'abs', g: '상복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 45, lv: 1, ppl: 'core' },
  { id: 'singlelegraise', n: '한 다리 레그레이즈', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-20', rest: 45, lv: 1, ppl: 'core' },
  { id: 'legraisehiplift', n: '레그레이즈 힙리프트', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'legcircle', n: '레그 서클', part: 'abs', g: '하복부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 45, lv: 2, ppl: 'core' },
  { id: 'hundred', n: '헌드레드', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 2, ppl: 'core' },
  { id: 'rollup', n: '롤업', part: 'abs', g: '복직근', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 45, lv: 2, ppl: 'core' },
  { id: 'teaser', n: '티저', part: 'abs', g: '코어 전체', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 45, lv: 3, ppl: 'core' },
  { id: 'crossclimber', n: '크로스바디 마운틴클라이머', part: 'abs', g: '코어·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30', rest: 45, lv: 1, ppl: 'core' },
  { id: 'plankoutstep', n: '플랭크 발 옆 찍기', part: 'abs', g: '코어 안정화', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '16-24', rest: 45, lv: 1, ppl: 'core' },
  { id: 'joginplace', n: '제자리 뛰기', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'crossjack', n: '크로스 잭', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-45초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'sealjack', n: '실 잭', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-45초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'starjump', n: '스타 점프', part: 'legs', g: '하체 파워', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'tuckjump', n: '턱 점프', part: 'legs', g: '하체 파워', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'lateralhop', n: '좌우 점프', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30초', rest: 45, lv: 2, ppl: 'full' },
  { id: 'sideshuffle', n: '사이드 셔플', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'frontkick', n: '앞차기', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'kneestrike', n: '니 스트라이크', part: 'full', g: '코어·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-30초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'squatpunch', n: '스쿼트 펀치', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'sprawl', n: '스프롤', part: 'full', g: '유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '8-15', rest: 45, lv: 2, ppl: 'full' },
  { id: 'plankjumpin', n: '플랭크 점프인', part: 'full', g: '코어·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'full' },
  { id: 'crabwalk', n: '크랩 워크', part: 'full', g: '코어·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '20-40초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'stairclimb', n: '계단 오르기', part: 'full', g: '하체·유산소', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '30-60초', rest: 45, lv: 1, ppl: 'full' },
  { id: 'broadjump', n: '멀리뛰기', part: 'legs', g: '하체 파워', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '5-8', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'dbfrontsquat', n: '덤벨 프론트 스쿼트', part: 'legs', g: '대퇴사두', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'dbgoodmorning', n: '덤벨 굿모닝', part: 'legs', g: '햄스트링·둔근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'dblegcurl', n: '덤벨 레그컬', part: 'legs', g: '햄스트링', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'legs' },
  { id: 'crossbodyhammer', n: '크로스바디 해머컬', part: 'biceps', g: '상완근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-12', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'dbhalo', n: '덤벨 헤일로', part: 'shoulders', g: '삼각근 안정화', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '8-12', rest: 60, lv: 2, ppl: 'push' },
  { id: 'dbwindmill', n: '덤벨 윈드밀', part: 'abs', g: '복사근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '6-10', rest: 45, lv: 2, ppl: 'core' },
  { id: 'dbsitup', n: '덤벨 싯업', part: 'abs', g: '복직근', eq: ['db'], pl: ['gym', 'home'], s: 3, r: '10-15', rest: 45, lv: 2, ppl: 'core' },
  { id: 'backpacksquat', n: '배낭 스쿼트', part: 'legs', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'backpackrow', n: '배낭 로우', part: 'back', g: '등 중부', eq: ['bw'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedgoodmorning', n: '밴드 굿모닝', part: 'legs', g: '햄스트링·둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedlegcurl', n: '밴드 레그컬', part: 'legs', g: '햄스트링', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedlegext', n: '밴드 레그 익스텐션', part: 'legs', g: '대퇴사두', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedhipthrust', n: '밴드 힙쓰러스트', part: 'legs', g: '둔근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedcalfraise', n: '밴드 카프레이즈', part: 'legs', g: '종아리', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-25', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedfrontraise', n: '밴드 프론트레이즈', part: 'shoulders', g: '전면삼각', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'bandeduprow', n: '밴드 업라이트로우', part: 'shoulders', g: '측면삼각·승모', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedshrug', n: '밴드 슈러그', part: 'back', g: '승모근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedhammercurl', n: '밴드 해머컬', part: 'biceps', g: '상완근', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedstraightarm', n: '밴드 암풀다운', part: 'back', g: '광배', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'pull' },
  { id: 'bandedpullthrough', n: '밴드 풀스루', part: 'legs', g: '둔근·햄스트링', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'legs' },
  { id: 'bandedinclinepress', n: '밴드 인클라인 프레스', part: 'chest', g: '가슴 상부', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'bandedthruster', n: '밴드 쓰러스터', part: 'full', g: '하체·어깨', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'full' },
  { id: 'bandedtrikickback', n: '밴드 트라이셉스 킥백', part: 'triceps', g: '삼두 외측', eq: ['band'], pl: ['gym', 'home'], s: 3, r: '15-20', rest: 60, lv: 1, ppl: 'push' },
  { id: 'cheststretch', n: '가슴 늘리기', part: 'warm', g: '가슴', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'tricepsstretch', n: '삼두 늘리기', part: 'warm', g: '삼두', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'crossbodystretch', n: '어깨 당겨 늘리기', part: 'warm', g: '어깨', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'wriststretch', n: '손목 늘리기', part: 'warm', g: '손목', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'wristcircle', n: '손목 돌리기', part: 'warm', g: '손목', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'shoulderroll', n: '어깨 으쓱 돌리기', part: 'warm', g: '승모·어깨', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'sidebendstretch', n: '서서 옆구리 늘리기', part: 'warm', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'latstretch', n: '등 옆 늘리기', part: 'warm', g: '광배', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'butterflystretch', n: '나비 자세', part: 'warm', g: '내전근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'forwardfold', n: '앉아서 앞으로 숙이기', part: 'warm', g: '햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'figurefour', n: '누워 4자 늘리기', part: 'warm', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'hip9090', n: '90/90 힙 돌리기', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'frogstretch', n: '개구리 자세', part: 'warm', g: '내전근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'deepsquatstretch', n: '깊게 앉아 버티기', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'legswing', n: '다리 앞뒤 흔들기', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'legswingside', n: '다리 옆 흔들기', part: 'warm', g: '내전근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'anklecircle', n: '발목 돌리기', part: 'warm', g: '발목', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'kneecircle', n: '무릎 돌리기', part: 'warm', g: '무릎', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'puppypose', n: '강아지 자세', part: 'warm', g: '어깨', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'foamback', n: '폼롤러 등 풀기', part: 'warm', g: '등 위쪽', eq: ['etc'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'foamquad', n: '폼롤러 허벅지 앞 풀기', part: 'warm', g: '대퇴사두', eq: ['etc'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'foamcalf', n: '폼롤러 종아리 풀기', part: 'warm', g: '종아리', eq: ['etc'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'foamglute', n: '폼롤러 엉덩이 풀기', part: 'warm', g: '둔근', eq: ['etc'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'foamside', n: '폼롤러 허벅지 옆 풀기', part: 'warm', g: '허벅지 옆', eq: ['etc'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'catcow', n: '캣카우', part: 'warm', g: '등', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'childspose', n: '아기 자세', part: 'warm', g: '등', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'cobrastretch', n: '코브라 스트레칭', part: 'warm', g: '복근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '15-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'downwarddog', n: '다운독', part: 'warm', g: '햄스트링·종아리', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'threadneedle', n: '실 꿰기', part: 'warm', g: '등 위쪽', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'pigeonpose', n: '비둘기 자세', part: 'warm', g: '둔근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-40초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'worldsgreatest', n: '월드 그레이티스트 스트레칭', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'pelvictilt', n: '골반 기울이기', part: 'warm', g: '복근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '30-45초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'kneestochest', n: '두 무릎 당기기', part: 'warm', g: '허리·둔근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'supinetwist', n: '누워 허리 비틀기', part: 'warm', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'openbook', n: '오픈북', part: 'warm', g: '가슴', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'armcircle', n: '팔 돌리기', part: 'warm', g: '어깨', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'neckstretch', n: '목 옆 늘리기', part: 'warm', g: '목 옆', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '15-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'torsotwist', n: '몸통 돌리기', part: 'warm', g: '복사근', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'marchinplace', n: '제자리 걷기', part: 'warm', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '30-60초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'hipcircle', n: '골반 돌리기', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'hamstringstretch', n: '허벅지 뒤 늘리기', part: 'warm', g: '햄스트링', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'quadstretch', n: '허벅지 앞 늘리기', part: 'warm', g: '대퇴사두', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'calfstretch', n: '종아리 늘리기', part: 'warm', g: '종아리', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  { id: 'hipflexorstretch', n: '골반 앞 늘리기', part: 'warm', g: '고관절', eq: ['bw'], pl: ['gym', 'home'], s: 2, r: '20-30초', rest: 30, lv: 1, ppl: 'full' },
  // 그립만 다른 랫풀다운 · 시티드로우(2027-01-01 대표 "그립별로 다 달라")
  { id: 'neutrallatpull', n: '뉴트럴그립 랫풀다운', part: 'back', g: '광배', eq: ['cb', 'mc'], pl: ['gym'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'vbarlatpull', n: 'V바 랫풀다운', part: 'back', g: '광배 하부', eq: ['cb', 'mc'], pl: ['gym'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'widecablerow', n: '와이드그립 시티드로우', part: 'back', g: '등 상부·후면삼각', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'revcablerow', n: '언더그립 시티드로우', part: 'back', g: '광배 하부·이두', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  { id: 'neutralcablerow', n: '뉴트럴그립 시티드로우', part: 'back', g: '등 중부·광배', eq: ['cb'], pl: ['gym'], s: 3, r: '10-12', rest: 90, lv: 1, ppl: 'pull' },
  // 삼두 그립(1/2 대표 "삼두도 그립 다양하고 알지?")
  { id: 'onearmrevpushdown', n: '원암 리버스그립 푸시다운', part: 'triceps', g: '삼두 내측', eq: ['cb'], pl: ['gym'], s: 3, r: '12-15', rest: 60, lv: 2, ppl: 'push' },
  { id: 'ohbarext', n: '오버헤드 케이블 바 익스텐션', part: 'triceps', g: '삼두 장두', eq: ['cb'], pl: ['gym'], s: 3, r: '10-15', rest: 60, lv: 2, ppl: 'push' },
];

/** 앱이 아는 종목 전부 — 사람이 찾고 넣고 기록하는 자리는 이것을 본다 */
export const ALL_EX: readonly Exercise[] = [...EX, ...STILLS, ...MORE];

let auto: { list: readonly Exercise[]; ids: ReadonlySet<string> } = { list: EX, ids: new Set(EX.map((e) => e.id)) };
/**
 * 앱이 스스로 고르는 종목(자동 루틴 · AI 루틴 · 오늘 운동 조절 · 루틴 점검) — EX 와, STILLS · MORE 가운데 영상이 올라온 것.
 * 2027-01-01 대표 "영상 올라가는 것들은 자동으로 이제 ai가 추천해줄 수 있게끔" : 버킷 목록을 받을 때마다 mediaStore 가 알려 준다.
 */
export const autoEx = (): readonly Exercise[] => auto.list;
export const isAuto = (id: string): boolean => auto.ids.has(id);
export function setAutoVideos(hasVideo: (id: string) => boolean): void {
  const list = [...EX, ...[...STILLS, ...MORE].filter((e) => e.part !== 'warm' && hasVideo(e.id))];
  auto = { list, ids: new Set(list.map((e) => e.id)) };
}

/** 한 번에 한쪽만 하는 종목 — 횟수 옆에 '한쪽씩'을 적는다(횟수는 한쪽 기준). 런지처럼 두 다리를 번갈아 하는 것은 넣지 않는다 */
const ONE_SIDE: ReadonlySet<string> = new Set((
  'onearmdbrow onearmlatpull onearmlatraise leaninglatraise onearmcablecurl concentrationcurl onearmpushdown onearmrevpushdown onearmohext ' +
  'bulgarian sldl glutekickback hipabduction sideplank copenhagen dbsidebend cablewoodchop woodchop pallofpress ' +
  // MORE
  'onearmpushup meadowsrow onearmcablerow pistolsquat splitsquat smithsplitsquat glutekickbackmc donkeykick firehydrant sidelegraise clamshell singlelegbridge ' +
  'externalrotation internalrotation bayesiancurl crossbodycableext rotarytorsomc sidecrunch suitcasecarry handgripper platepinch kbclean turkishgetup dbsnatch ' +
  // MORE 12/30
  'barbellstepup singlelegcalf dbbulgarian dbstepup bandkickback onearmdbpress behindbackcablelat bandpallof kbsnatch ' +
  // 홈트 2027-01-01
  'bandedsplitsquat sideplankhipdip standingsidecrunch crosscrunch sideplankleglift innerthighraise staggeredpushup shrimpsquat lungepulse lateralstepup singleleghipthrust sidelyingcircle sideplankrotation starplank kneestrike dbwindmill bandedlegext cheststretch tricepsstretch crossbodystretch wriststretch sidebendstretch latstretch figurefour legswing legswingside anklecircle foamquad foamcalf foamglute foamside threadneedle pigeonpose supinetwist openbook neckstretch hamstringstretch quadstretch calfstretch hipflexorstretch'
).split(' '));
export const isOneSide = (id: string): boolean => ONE_SIDE.has(id);

/** 무게를 적을 일이 없는 종목 — 맨몸뿐이거나, 도구는 있어도 무게가 없는 것(줄넘기 · 배틀로프) */
const NO_LOAD: ReadonlySet<string> = new Set(['jumprope', 'battlerope', 'foamback', 'foamquad', 'foamcalf', 'foamglute', 'foamside']);
export const isNoLoad = (e: Exercise): boolean => NO_LOAD.has(e.id) || (e.eq.length === 1 && e.eq[0] === 'bw');
/** 무게는 안 적지만 맨몸은 아닌 종목(줄넘기 · 배틀로프) */
export const usesGear = (id: string): boolean => NO_LOAD.has(id);

const EX_MAP: Map<string, Exercise> = new Map(ALL_EX.map((e) => [e.id, e]));

/** 영상이 없는 종목도 찾는다 — 운동에 넣은 종목이 다음에 열 때 사라지지 않게 */
export const exById = (id: string): Exercise | undefined => EX_MAP.get(id);
/** 운동 기록 표시용 — 예전 기록에 남은 이름. 지금은 exById 와 같다 */
export const exForLog = exById;

export const exByIds = (ids: string[]): Exercise[] =>
  ids.map((id) => EX_MAP.get(id)).filter((e): e is Exercise => !!e);

export const exByPart = (part: Part): Exercise[] => EX.filter((e) => e.part === part);

/** 그 부위에 드는가 — 전완은 전완을 같이 쓰는 종목(리버스컬 · 조트만컬 · 수트케이스 캐리)도 보여 준다 */
export const inPart = (e: Exercise, part: Part): boolean => e.part === part || (part === 'forearms' && e.g.includes('전완')); // i18n-skip

/** 그 부위의 종목만 — 제 부위가 먼저, 같이 쓰는 종목은 뒤(전완을 눌렀는데 리스트컬보다 수트케이스 캐리가 먼저 나오지 않게) */
export const ofPart = (list: readonly Exercise[], part: Part): Exercise[] =>
  [...list.filter((e) => e.part === part), ...list.filter((e) => e.part !== part && inPart(e, part))];

/** 장소·난이도 조건으로 필터 — list 를 안 주면 영상이 있는 종목(autoEx)에서만 */
export function exFilter(opts: { place?: Place; maxLevel?: 1 | 2 | 3; part?: Part; ppl?: PPL }, list: readonly Exercise[] = autoEx()): Exercise[] {
  return list.filter((e) => {
    if (opts.place && !e.pl.includes(opts.place)) return false;
    if (opts.maxLevel && e.lv > opts.maxLevel) return false;
    if (opts.part && !inPart(e, opts.part)) return false;
    if (opts.ppl && e.ppl !== opts.ppl) return false;
    return true;
  });
}

