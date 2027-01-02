/**
 * 종목마다 어느 관절에 힘이 실리나 · 어떤 움직임인가 (12/25 대표: "운동을 하러 가서 아픈 부위가 있다거나 … 추천 루틴들이 전부 연동되는지").
 *
 * 쓰는 곳은 둘뿐이다:
 *  · 아픈 곳을 고르면 그 관절에 힘이 많이 실리는 종목을 오늘 운동에서 바꾸거나 뺀다(utils/todayFit.ts)
 *  · 운동 중 종목 교체 목록에서 같은 움직임을 먼저 보여 준다
 *
 * 숫자: 2 = 그 관절로 버티거나 움직이는 종목(아프면 뺀다) · 1 = 조금 쓴다(남기되, 바꿀 종목을 고를 때는 뒤로) · 안 적음 = 거의 안 쓴다.
 * 동작을 보고 정한 우리 규칙이다 — 진단도 처방도 아니다. 헷갈리면 2(빼는 쪽)로 적는다. 코치의 규칙("아픈 부위를 쓰는 종목은 넣지 않는다")과 같은 방향.
 * 앱의 종목은 빠짐없이 여기 있어야 한다(joints.test.ts) — 종목을 더하면 여기도 한 칸.
 *
 * 어깨 · 가슴(12/25 밤 대표: "좁히고 … 어깨부담이 없는 일단 최소한으로 넣고"): 가슴 종목이 전부 어깨 2 라, 어깨를 고르면 가슴 날이 통째로 빠지고
 * 다른 부위로 채워졌다(주 5일 25종목 중 13개). 온보딩에서 고르면 끌 때까지 그렇게 된다. 그래서 가슴에서 어깨에 덜 실리는 것만 1 로 내렸다:
 * 머신 프레스 둘(자리가 받치고 길이 정해져 있다) · 플로어 프레스(팔꿈치가 바닥에서 멈춘다) · 무릎 · 인클라인 푸시업(실리는 무게가 가장 적다).
 * 플라이 · 딥스 · 바벨 · 덤벨 프레스 · 다른 푸시업은 그대로 2. 어깨 종목은 손대지 않았다(어깨 날은 지금처럼 다른 부위로 채운다).
 */
import type { Part } from './exercises';
import { getLang, t } from '../i18n';

export type Joint = 'neck' | 'shoulder' | 'elbow' | 'wrist' | 'back' | 'hip' | 'knee' | 'ankle';

/** 고르는 순서 — 위에서 아래로 */
export const JOINTS: readonly Joint[] = ['neck', 'shoulder', 'elbow', 'wrist', 'back', 'hip', 'knee', 'ankle'];

export const JOINT_LABEL: Record<Joint, string> = {
  neck: '목', shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', back: '허리', hip: '고관절', knee: '무릎', ankle: '발목',
};

/** 화면에 보일 이름(고른 언어로) — '목'은 사전에 요일(목요일)로 이미 있어 열쇠를 따로 둔다 */
export const jointName = (j: Joint): string => (j === 'neck' && getLang() !== 'ko' ? t('목(부위)') : t(JOINT_LABEL[j]));

/** 문장에 끼울 이름들 — '무릎, 손목'(영어는 소문자) */
export const jointWords = (list: readonly Joint[]): string => {
  const words = list.map(jointName).join(', ');
  return getLang() === 'en' ? words.toLowerCase() : words;
};

/** 움직임 묶음 — 같은 묶음이면 기구가 달라도 같은 자리를 대신할 수 있다 */
export type Pattern =
  | 'hpush' | 'ipush' | 'dpush' | 'fly' | 'vpush' | 'lateral' | 'front' | 'rear' | 'shrug'
  | 'vpull' | 'hrow' | 'pullover' | 'hinge' | 'backext'
  | 'squat' | 'lunge' | 'legext' | 'legcurl' | 'bridge' | 'kickback' | 'abduct' | 'adduct' | 'calf'
  | 'curl' | 'triext' | 'tripress'
  | 'absflex' | 'absleg' | 'abshold' | 'absrot'
  // 전완 · 목 · 전신 · 회전근개 · 정강이(12/26, 아직 영상이 없는 종목에만 있다)
  | 'wrist' | 'carry' | 'neck' | 'power' | 'cardio' | 'cuff' | 'shin' | 'stretch';

/** 여러 관절을 함께 쓰는 큰 종목 — 시간이 없는 날 끝까지 남긴다 */
const BIG: ReadonlySet<Pattern> = new Set<Pattern>(['hpush', 'ipush', 'dpush', 'vpush', 'vpull', 'hrow', 'hinge', 'squat', 'lunge', 'bridge', 'power']);

const KEY: Record<string, Joint> = { n: 'neck', s: 'shoulder', e: 'elbow', w: 'wrist', b: 'back', h: 'hip', k: 'knee', a: 'ankle' };

/** [움직임, 관절(글자 + 세기), 종목들] */
const ROWS: readonly [Pattern, string, string][] = [
  // ── 가슴 ──
  ['hpush', 's2 e1 w2 b1', 'pushup widepushup archerpushup plyopushup spiderpushup hindupushup'],
  ['hpush', 's1 e1 w2 b1', 'kneepushup'],
  ['ipush', 's2 e1 w2 b1', 'declinepushup'],
  ['dpush', 's1 e1 w2 b1', 'inclinepushup'],
  ['hpush', 's2 e2 w2 b1', 'diamondpushup'],
  ['hpush', 's2 e1 w2', 'bench smithbench guillotine'],
  ['hpush', 's2 e1 w1', 'dbbench squeezepress svend'],
  ['hpush', 's1 e1 w1', 'floorpress'],
  ['hpush', 's1 e1', 'chestpressmc'],
  ['ipush', 's2 e1 w2', 'inclinebench revbench'],
  ['ipush', 's2 e1 w1', 'incdbpress'],
  ['ipush', 's1 e1', 'inclinechestpressmc'],
  ['dpush', 's2 e1 w2', 'declinebench'],
  ['dpush', 's2 e1 w1', 'decdbpress'],
  ['dpush', 's2 e2 w2', 'dipschest'],
  ['fly', 's2 e1', 'dbfly incdbfly crossover lowcablefly highcablefly pecdeck'],
  // ── 등 ──
  ['vpull', 's2 e2 w1', 'pullup chinup negativepullup assistedpullup revlatpull'],
  ['vpull', 's2 e1', 'latpull widelatpull closelatpull onearmlatpull neutrallatpull vbarlatpull bandedpulldown highrowmc'],
  ['hrow', 's1 e1 w1 b2', 'bbrow pendlay tbarrow landminerow dbrow'],
  ['hrow', 's1 e1 b1', 'onearmdbrow cablerow'],
  ['hrow', 's1 e1', 'chestsupportedrow seatedrowmc'],
  ['hrow', 's1 e1 w1', 'invertedrow'],
  ['pullover', 's2 e1', 'straightarmpull cablepullover'],
  ['hinge', 'b2 h2 k1 w1 s1', 'deadlift rackpull'],
  ['hinge', 'b2 h2 k1', 'rdl rdlleg'],
  ['hinge', 'b2 h2 n1', 'goodmorning'],
  ['hinge', 'b2 h2 k1 a2', 'sldl'],
  ['backext', 'b2 h1', 'backext'],
  ['shrug', 'n2 s1', 'shrug seatedshrug'],
  ['shrug', 'n2 s1 b1', 'bbshrug'],
  ['rear', 's2', 'facepull facepullsh reversefly reardeltfly cablereardelt inclinereardelt cubanrotation'],
  ['rear', 's2 b1', 'bentoverraise'],
  // ── 하체 ──
  ['squat', 'k2 h2 a2', 'bwsquat'],
  ['squat', 'k2 h2 a2 b2 s1 w1', 'backsquat'],
  ['squat', 'k2 h2 a2 b2 s1 w2', 'frontsquat'],
  ['squat', 'k2 h2 a1 b2 s1', 'boxsquat smithsquat'],
  ['squat', 'k2 h2 a2 b1 w1', 'goblet'],
  ['squat', 'k2 h2 a2 b1', 'dbsquat jumpsquat'],
  ['squat', 'k2 h2 a1 b1', 'sumosquat legpress hacksquat'],
  ['squat', 'k2 h1 a1', 'wallsit'],
  ['lunge', 'k2 h2 a2', 'lunge walkinglunge reverselunge sidelunge stepup bulgarian'],
  ['legext', 'k2', 'legext'],
  ['legcurl', 'k2', 'legcurl lyinglegcurl seatedlegcurl'],
  ['bridge', 'h2 k1 b1', 'hipthrust glutebridge'],
  ['kickback', 'h2 b1', 'glutekickback'],
  ['abduct', 'h2', 'hipabduction seatedhipabd'],
  ['adduct', 'h2', 'hipadduction'],
  ['calf', 'a2', 'calfraise'],
  ['calf', 'a2 k1', 'seatedcalf'],
  // ── 어깨 ──
  ['vpush', 's2 e1 w2 b2 n2', 'ohp militarypress zpress'],
  ['vpush', 's2 e1 w2 b2 n2 k1', 'pushpress'],
  ['vpush', 's2 e1 w2 b1 n2', 'bradford behindneckpress'],
  ['vpush', 's2 e1 w1 b1 n2', 'dbshoulderpress seateddbpress arnold'],
  ['vpush', 's2 e1 w1 b1 n1', 'landminepress'],
  ['vpush', 's2 e1 w2 n2', 'smithshoulderpress pikepushup pikepushupsh handstandhold'],
  ['lateral', 's2 n1', 'latraise cablelatraise onearmlatraise leaninglatraise bandedlatraise scaption sixwayraise'],
  ['lateral', 's2 e1 w1 n1', 'uprow'],
  ['front', 's2 n1', 'frontraise platefrontraise cablefrontraise'],
  // ── 팔 ──
  ['curl', 'e2 w2', 'bbcurl reversecurl'],
  ['curl', 'e2 w1', 'dbcurl preachercurl dbpreachercurl concentrationcurl cablecurl spidercurl onearmcablecurl ezcurl machinepreacher'],
  ['curl', 'e2 w1 s1', 'incdbcurl'],
  ['curl', 'e2', 'hammercurl cablehammer'],
  ['triext', 'e2 w1', 'pushdown ropepushdown onearmpushdown'],
  ['triext', 'e2', 'kickback cablekickback'],
  ['triext', 'e2 w2', 'revpushdown'],
  ['triext', 'e2 s2 w1', 'ohext ohropeext onearmohext ohbarext'],
  ['triext', 'e2 s1 w1', 'lyingext'],
  ['triext', 'e2 s1 w2', 'skullcrusher'],
  ['tripress', 'e2 s2 w2', 'dipstri benchdip closegripbench diamondpushuptri'],
  ['tripress', 'e2 s2 w1', 'dipmachine'],
  // ── 복근 ──
  ['absflex', 'n2 b1', 'crunch'],
  ['absflex', 'b2 n1 h1', 'cablecrunch abcrunchmc'],
  ['absflex', 'n2 b2 h2', 'vup declinesitup'],
  ['absleg', 'b2 h2', 'legraise flutterkick'],
  ['absleg', 'b1 h1 n1', 'revcrunch'],
  ['absleg', 'b1 h2', 'seatedknee'],
  ['absleg', 's2 e1 w1 b1 h2', 'hanginglegraise hangingkneeraise'],
  ['absleg', 's1 e1 b1 h2', 'captainschair'],
  ['abshold', 's1 b1', 'plank'],
  ['abshold', 's2 b1', 'sideplank'],
  ['abshold', 'h1', 'deadbug'],
  ['abshold', 'b2 n1 h1', 'hollowhold'],
  ['abshold', 'b1', 'pallofpress'],
  ['abshold', 's2 w1 b2', 'abwheel'],
  ['abshold', 's1 w2 h2 k1 a1', 'mountainclimber'],
  ['absrot', 'n2 b1 h1', 'bicyclecrunch heeltouch'],
  ['absrot', 'b2 n1 h1', 'russiantwist'],
  ['absrot', 'b2', 'dbsidebend cablewoodchop'],
  // ── 영상이 아직 없는 종목(exercises.ts STILLS, 12/26) — 같은 움직임의 종목과 같은 값에서 시작해, 더 쓰는 관절만 더했다 ──
  ['curl', 'e2 w2', 'curl21s dragcurl widecurl zottman'],
  ['triext', 'e2 s1 w2', 'jmpress'],
  ['triext', 'e2 w1', 'bandedpushdown'],
  ['vpush', 's2 e1 w1 n2', 'shoulderpressmc'],
  ['absflex', 'n2 b1 h1', 'toetouch'],
  ['absflex', 'b2 n1 h1', 'bandedcrunch'],
  ['absleg', 'b2 n2 s1 h2', 'dragonflag'],
  ['abshold', 'b2 n1 h1', 'hollowrock'],
  ['abshold', 's1 w2 b1 h2 k1 a1', 'plankjack'],
  ['abshold', 's1 e1 w2 h2', 'lsit'],
  ['abshold', 's2 b1 h2 k2', 'copenhagen'],
  ['absrot', 'b2 s1', 'woodchop'],
  ['absrot', 'b2 h2', 'scorpion windshieldwiper'],
  ['absrot', 's2 e1 w1 b2 h2', 'hangingwiper'],
  // ── 영상이 아직 없는 종목 넓힘(12/26, exercises.ts MORE) — 같은 움직임의 종목과 같은 값에서 시작해, 더 쓰는 관절만 더했다 ──
  ['pullover', 's2 e1', 'dbpullover pullovermc'],
  ['ipush', 's2 e1 w2', 'smithinclinebench'],
  ['dpush', 's1 e1', 'declinechestpressmc'],
  ['dpush', 's2 e2 w2', 'assisteddip'],
  ['hpush', 's2 e1 b1', 'cablechestpress'],
  ['hpush', 's2 e1 w2 b1', 'onearmpushup'],
  ['hpush', 's2 e1 w1', 'bandedchestpress'],
  ['fly', 's2 e1', 'inclinecablefly'],
  ['hrow', 's1 e1 w1 b2', 'meadowsrow smithrow'],
  ['hrow', 's1 e1 b1', 'onearmcablerow widecablerow revcablerow neutralcablerow'],
  ['hrow', 's1 e1', 'lowrowmc bandedrow'],
  ['hrow', 's2 e1 w2 b1', 'renegaderow'],
  ['vpull', 's2 w1', 'scappullup'],
  ['vpull', 's2 e2 w2', 'muscleup'],
  ['backext', 'b2 n1', 'superman'],
  ['backext', 'b2', 'backextmc'],
  ['backext', 'b2 h2', 'reversehyper'],
  ['neck', 'n2', 'neckcurl neckext'],
  ['hinge', 'b2 h2 k2 w1 s1', 'sumodeadlift trapbardeadlift'],
  ['hinge', 'b2 h2', 'stiffdeadlift pullthrough'],
  ['hinge', 'b2 h2 k1', 'dbdeadlift smithrdl'],
  ['squat', 'k2 h2 a1 b1 s1', 'vsquat'],
  ['squat', 'k2 h2 a2 b1 s1', 'pendulumsquat'],
  ['squat', 'k2 h2 a1', 'beltsquat'],
  ['squat', 'k2 h2 a2 b2 e2', 'zerchersquat'],
  ['squat', 'k2 h2 a2 b2 s2 w2', 'overheadsquat'],
  ['squat', 'k2 h2 a2', 'boxjump'],
  ['bridge', 'h2 k1 b1', 'hipthrustmc smithhipthrust singlelegbridge'],
  ['legcurl', 'k2 h1', 'nordiccurl'],
  ['legcurl', 'k2 b1 h1', 'ghr'],
  ['legcurl', 'k2 h2 b1', 'slidinglegcurl'],
  ['legext', 'k2 a2', 'sissysquat'],
  ['lunge', 'k2 h2 a2', 'pistolsquat splitsquat curtsylunge cossacksquat jumplunge'],
  ['lunge', 'k2 h2 a1 b1', 'smithsplitsquat'],
  ['kickback', 'h2 b1', 'glutekickbackmc'],
  ['kickback', 'h2 b1 w1', 'donkeykick'],
  ['abduct', 'h2 w1', 'firehydrant'],
  ['abduct', 'h2', 'sidelegraise clamshell'],
  ['abduct', 'h2 k1', 'bandwalk'],
  ['calf', 'a2', 'calfraisemc'],
  ['calf', 'a2 k1', 'legpresscalf'],
  ['shin', 'a2', 'tibialisraise'],
  ['rear', 's2', 'reversepecdeck bandpullapart'],
  ['rear', 's2 n1', 'yraise'],
  ['lateral', 's2 n1', 'latraisemc'],
  ['cuff', 's2', 'externalrotation internalrotation'],
  ['vpush', 's2 e1 w2 n2', 'handstandpushup'],
  ['vpush', 's2 e1 w1 b1 n2', 'bandedshoulderpress'],
  ['curl', 'e2 w1 s1', 'bayesiancurl'],
  ['curl', 'e2 w1 s2', 'highcablecurl'],
  ['curl', 'e2 w1', 'bandedcurl'],
  ['triext', 'e2 s1 w1', 'tatepress'],
  ['triext', 'e2 w1', 'triextmc'],
  ['triext', 'e2', 'crossbodycableext'],
  ['absflex', 'n2 b2 h2', 'situp'],
  ['absflex', 'n2 b1', 'sidecrunch'],
  ['absleg', 's2 e1 w1 b1 h2', 'toestobar'],
  ['abshold', 's1 w1 b1', 'birddog'],
  ['abshold', 's2 w2 b1', 'reverseplank plankshouldertap'],
  ['abshold', 's2 e1 w2 b1', 'plankupdown'],
  ['abshold', '', 'stomachvacuum'],
  ['abshold', 'w1 b2', 'suitcasecarry'],
  ['absrot', 'b2', 'rotarytorsomc'],
  ['absrot', 's1 b2', 'landminetwist'],
  ['wrist', 'w2 e1', 'wristcurl revwristcurl'],
  ['wrist', 'w2 s1', 'wristroller'],
  ['wrist', 'w2', 'handgripper'],
  ['carry', 'w1 b2 k1 n1', 'farmerwalk'],
  ['carry', 's2 w1 e1', 'deadhang'],
  ['carry', 'w2', 'platepinch'],
  ['power', 'b2 h2 k1 s1 w1', 'kbswing kbclean'],
  ['power', 'b2 h2 k2 a2 s1 e1 w2', 'powerclean'],
  ['power', 'b2 h2 k2 a2 s2 e1 w2 n2', 'cleanjerk'],
  ['power', 'b2 h2 k2 a2 s2 e1 w2', 'snatch'],
  ['power', 'b2 h2 k1 s2 e1 w2 n2', 'cleanpress'],
  ['power', 'b2 h2 k1 s2 e1 w1 n1', 'highpull'],
  ['power', 'k2 h2 a2 b2 s2 e1 w2 n2', 'thruster'],
  ['power', 's2 w2 b1 h2 k2', 'turkishgetup'],
  ['power', 'k2 h2 a2 s2 w1', 'wallball'],
  ['power', 's2 b2 k1 h2', 'ballslam'],
  ['power', 'b2 h2 k1 s2 w1', 'dbsnatch'],
  ['cardio', 's1 w2 b1 h2 k2 a2', 'burpee'],
  ['cardio', 's2 e1 w1 b1 k1', 'battlerope'],
  ['cardio', 'k2 h2 a2 s1', 'sledpush'],
  ['cardio', 'k2 a2 h1 b1 s1 e1', 'sledpull'],
  ['cardio', 's2 w2 k1', 'bearcrawl'],
  ['cardio', 'a2 k2 s1', 'jumpingjack'],
  ['cardio', 's2 w2 b1', 'inchworm'],
  ['cardio', 'k2 a2 h2', 'highknees'],
  ['cardio', 'a2 k2', 'jumprope'],
  ['cardio', 'k2 h2 a2', 'skaterjump'],
  // ── 도구 · 자세 변형 넓힘(12/30, exercises.ts MORE 끝) ──
  ['hpush', 's2 e1 w2', 'pinpress'],
  ['dpush', 's2 e2 w2', 'ringdips weighteddip'],
  ['vpull', 's2 e2 w1', 'weightedpullup'],
  ['shrug', 'n2 s1', 'cableshrug'],
  ['hinge', 'b2 h2 k1', 'dbrdl'],
  ['pullover', 's2 e1', 'ropestraightarm'],
  ['hinge', 'b1 h2 k1', 'cablerdl'],
  ['vpull', 's2 e2 w2', 'weightedchinup'],
  ['squat', 'k2 h2 a1', 'gymballsquat'],
  ['lunge', 'k2 h2 a2 b2 s2 w2', 'overheadlunge'],
  ['lunge', 'k2 h2 a2 b1 s1', 'barbellstepup barbellreverselunge'],
  ['abduct', 'h2 k1', 'monsterwalk'],
  ['calf', 'a2', 'singlelegcalf dbcalfraise'],
  ['calf', 'a2 b1 s1', 'smithcalf'],
  ['lunge', 'k2 h2 a2', 'dblunge dbreverselunge dbbulgarian dbstepup'],
  ['kickback', 'h2 b1', 'bandkickback'],
  ['vpush', 's2 e1 w1 b1 n2', 'onearmdbpress cableshoulderpress'],
  ['lateral', 's2 n1', 'cableyraise seatedlatraise behindbackcablelat'],
  ['lateral', 's2 e1 w1 n1', 'cableuprightrow smithuprow'],
  ['lateral', 's2 e1 n1', 'dbuprightrow ezuprow'],
  ['rear', 's2', 'bandfacepull'],
  ['curl', 'e2 s1', 'inclinehammer'],
  ['curl', 'e2 w1', 'seateddbcurl ezcablecurl'],
  ['curl', 'e2 w2', 'cablereversecurl'],
  ['triext', 'e2 w1', 'vbarpushdown ezpushdown onearmrevpushdown'],
  ['abshold', 's1 b2', 'weightedplank'],
  ['abshold', 'b1', 'bandpallof'],
  ['power', 'b2 h2 k1 s2 w1', 'kbsnatch'],
  // ── 홈트 · 몸풀기(2027-01-01) ──
  ['squat', 'k2 h2 a1', 'bandedsquat sittostand'],
  ['hinge', 'b2 h2 k1', 'bandedrdl'],
  ['bridge', 'h2 k1 b1', 'bandedglutebridge glutebridgemarch wallbridge frogpump bridgeabduction singleleghipthrust bandedhipthrust'],
  ['lunge', 'k2 h2 a2', 'bandedsplitsquat lungekneeup duckwalk shrimpsquat lungepulse lateralstepup'],
  ['triext', 'e2 s2 w1', 'bandedoverheadext'],
  ['hrow', 's1 e1 b2', 'bandedbentoverrow'],
  ['rear', 's2 b1', 'bandedreversefly wallangel'],
  ['hpush', 's2 e1 w2 b1', 'bandedpushup staggeredpushup tpushup'],
  ['fly', 's2 e1', 'bandedfly'],
  ['absrot', 's1 b2', 'plankhipdip'],
  ['abshold', 's2 b1', 'sideplankhipdip'],
  ['abshold', 's1 w2 b1 k1', 'bearplank'],
  ['absrot', 'h1 b1', 'standingkneetoelbow standingsidecrunch'],
  ['dpush', 's1 e1 w2', 'wallpushup'],
  ['backext', 'b2 n1 s1', 'proneswimmer'],
  ['pullover', 's2 b1 n1', 'pronelatpulldown'],
  ['cardio', 'k2 a2', 'buttkick'],
  ['squat', 'k2 h1 a2', 'wallsitcalfraise'],
  ['squat', 'k2 h2 a2', 'squatpulse squatcalfraise squatkneeraise squathold narrowsquat hindusquat squatjack squatsidekick broadjump'],
  ['cardio', 'k1 a1 s1', 'stepjack'],
  ['cardio', 'k2 a2 h1', 'fastfeet joginplace'],
  ['cardio', 's2 e1 k1 a1', 'shadowboxing'],
  ['absleg', 'b1 h1', 'toetap'],
  ['absflex', 'n2 b1 h1', 'singlelegstretch doublecrunch'],
  ['absrot', 'n2 b1', 'crosscrunch'],
  ['abshold', 's1 b1 k1', 'kneeplank'],
  ['abshold', 's1 b1 h1', 'plankleglift plankoutstep'],
  ['abshold', 's1 w1 b1 h2', 'spiderplank'],
  ['abshold', 's2 w2 h1 b1', 'planktopike'],
  ['abshold', 's2 w2 b1 k1', 'bearshouldertap'],
  ['hpush', 's1 w2 b1', 'scapularpushup'],
  ['rear', 's2 n1 b1', 'traise wraise'],
  ['kickback', 'h2 b1', 'pronelegraise froglift'],
  ['abshold', 's2 b1 h2', 'sideplankleglift starplank'],
  ['adduct', 'h2', 'innerthighraise'],
  ['legext', 'k2', 'chairlegext bandedlegext'],
  ['hrow', 's1 e1 b1', 'towelrow'],
  ['cardio', 's1 w2 b1 h2 k2 a1', 'squatthrust'],
  ['hpush', 's2 e2 w2 b1', 'pseudoplanche typewriterpushup'],
  ['tripress', 'e2 s1 w2', 'kneediamondpushup'],
  ['abshold', 's2 b2 a1', 'bodysaw'],
  ['vpush', 's2 e1 w2 b1 n1', 'wallwalk'],
  ['hrow', 's1 e1 w1', 'doorrow'],
  ['tripress', 'e2 s2 w2', 'floordip'],
  ['curl', 'e2 w1 b1', 'towelcurl'],
  ['squat', 'k2 h2 a1 b1', 'sumosquatpulse'],
  ['lunge', 'k2 h2 a2 b1', 'lungetwist'],
  ['calf', 'a2', 'seatedheelraise bandedcalfraise'],
  ['abduct', 'h2', 'sidelyingcircle'],
  ['abshold', 'b2 n1 h2', 'boathold'],
  ['absrot', 's2 w2 b1 h1', 'crabtoetouch'],
  ['absrot', 's2 b2', 'sideplankrotation'],
  ['absflex', 'n2 b2 h2', 'butterflysitup rollup'],
  ['absflex', 'n2 b1 s1', 'longarmcrunch'],
  ['absleg', 'b1 h2', 'singlelegraise'],
  ['absleg', 'b2 h2 n1', 'legraisehiplift'],
  ['absleg', 'b2 h2', 'legcircle'],
  ['abshold', 'b2 n2 h2 s1', 'hundred'],
  ['absflex', 'b2 n2 h2', 'teaser'],
  ['abshold', 's1 w2 b1 h2 k1 a1', 'crossclimber'],
  ['cardio', 'a2 k2 s1', 'crossjack sealjack'],
  ['squat', 'k2 h2 a2 s1', 'starjump'],
  ['squat', 'k2 h2 a2 b1', 'tuckjump backpacksquat'],
  ['cardio', 'a2 k2 h1', 'lateralhop'],
  ['cardio', 'k2 h2 a2', 'sideshuffle stairclimb'],
  ['cardio', 'h2 k1 a1', 'frontkick'],
  ['cardio', 'h2 k1 a1 s1', 'kneestrike'],
  ['cardio', 'k2 h2 a1 s1 e1', 'squatpunch'],
  ['cardio', 's1 w2 b1 h2 k2 a2', 'sprawl plankjumpin'],
  ['cardio', 's2 e1 w2 h1 k1', 'crabwalk'],
  ['squat', 'k2 h2 a2 b1 s1 w1', 'dbfrontsquat'],
  ['hinge', 'b2 h2 k1 s1', 'dbgoodmorning'],
  ['legcurl', 'k2 b1', 'dblegcurl'],
  ['curl', 'e2', 'crossbodyhammer bandedhammercurl'],
  ['cuff', 's2 e1 w1 n1', 'dbhalo'],
  ['absrot', 's2 h2 b2 e1', 'dbwindmill'],
  ['absflex', 'n2 b2 h2 s1', 'dbsitup'],
  ['hrow', 's1 e1 w1 b2', 'backpackrow'],
  ['hinge', 'b2 h2 n1', 'bandedgoodmorning'],
  ['legcurl', 'k2', 'bandedlegcurl'],
  ['front', 's2 n1', 'bandedfrontraise'],
  ['lateral', 's2 e1 w1 n1', 'bandeduprow'],
  ['shrug', 'n2 s1', 'bandedshrug'],
  ['pullover', 's2 e1', 'bandedstraightarm'],
  ['hinge', 'b2 h2', 'bandedpullthrough'],
  ['ipush', 's2 e1 w1', 'bandedinclinepress'],
  ['power', 'k2 h2 a2 b1 s2 e1 w1 n2', 'bandedthruster'],
  ['triext', 'e2', 'bandedtrikickback'],
  ['stretch', 's1', 'cheststretch crossbodystretch armcircle'],
  ['stretch', 's1 e1', 'tricepsstretch'],
  ['stretch', 'w1', 'wriststretch wristcircle'],
  ['stretch', 's1 n1', 'shoulderroll'],
  ['stretch', 'b1 s1', 'sidebendstretch'],
  ['stretch', 's1 b1', 'latstretch openbook'],
  ['stretch', 'h1 k1', 'butterflystretch figurefour hip9090 hamstringstretch'],
  ['stretch', 'b1 h1 k1', 'forwardfold kneestochest'],
  ['stretch', 'h2 k2', 'frogstretch pigeonpose'],
  ['stretch', 'k2 h2 a2', 'deepsquatstretch'],
  ['stretch', 'h1', 'legswing legswingside'],
  ['stretch', 'a1', 'anklecircle calfstretch'],
  ['stretch', 'k2 a1', 'kneecircle'],
  ['stretch', 's1 b1 k1', 'puppypose'],
  ['stretch', 'b1 n1', 'foamback'],
  ['stretch', 'k1 h1 s1', 'foamquad'],
  ['stretch', 'a1 w1 s1', 'foamcalf'],
  ['stretch', 'h1 w1 s1', 'foamglute'],
  ['stretch', 'h1 k1 s1', 'foamside'],
  ['stretch', 'b1 w1 k1', 'catcow'],
  ['stretch', 'k2 h1 b1 s1', 'childspose'],
  ['stretch', 'b2 w1 s1', 'cobrastretch'],
  ['stretch', 's2 w2 h1 a1', 'downwarddog'],
  ['stretch', 's1 n1 b1 k1', 'threadneedle'],
  ['stretch', 'h2 k2 b1 s1 w1 a1', 'worldsgreatest'],
  ['stretch', 'b1', 'pelvictilt torsotwist'],
  ['stretch', 'b2 h1', 'supinetwist'],
  ['stretch', 'n1', 'neckstretch'],
  ['stretch', 'h1 k1 a1', 'marchinplace'],
  ['stretch', 'h1 b1', 'hipcircle'],
  ['stretch', 'k1 h1 a1', 'quadstretch'],
  ['stretch', 'h1 k2', 'hipflexorstretch'],
];

interface Row { pattern: Pattern; load: Partial<Record<Joint, 1 | 2>> }
const TABLE = new Map<string, Row>();
for (const [pattern, codes, ids] of ROWS) {
  const load: Partial<Record<Joint, 1 | 2>> = {};
  for (const c of codes.split(' ')) load[KEY[c[0]]] = Number(c[1]) as 1 | 2;
  for (const id of ids.split(' ')) TABLE.set(id, { pattern, load });
}

/** 표에 적힌 종목 id — 테스트가 현역 종목과 맞춰 본다 */
export const jointTableIds = (): string[] => [...TABLE.keys()];

/** 이 종목이 그 관절을 얼마나 쓰나 — 0 · 1 · 2. 표에 없는 종목은 모르는 것이라 2(빼는 쪽) */
export function loadOn(id: string, j: Joint): 0 | 1 | 2 {
  const r = TABLE.get(id);
  return r ? r.load[j] ?? 0 : 2;
}

/** 아픈 곳에 힘이 많이 실리는 종목인가 */
export const hurts = (id: string, pain: readonly Joint[]): boolean => pain.some((j) => loadOn(id, j) === 2);
/** 아픈 곳 중 이 종목이 많이 쓰는 곳 — 화면에 '무릎'처럼 보일 때 */
export const hurtsWhere = (id: string, pain: readonly Joint[]): Joint[] => pain.filter((j) => loadOn(id, j) === 2);
/** 조금이라도 쓰는 정도의 합 — 바꿀 종목을 고를 때 낮은 쪽이 먼저 */
export const loadSum = (id: string, pain: readonly Joint[]): number => pain.reduce((a, j) => a + loadOn(id, j), 0);

export const patternOf = (id: string): Pattern | undefined => TABLE.get(id)?.pattern;
/** 여러 관절을 함께 쓰는 큰 종목인가 */
export const isBig = (id: string): boolean => { const p = patternOf(id); return !!p && BIG.has(p); };

/** 몸 전체에 걸리는 부담 — 채울 종목을 고를 때 가벼운 쪽부터 */
export const loadAll = (id: string): number => JOINTS.reduce((a, j) => a + loadOn(id, j), 0);

/** 아픈 곳이 많아 그날 종목이 거의 안 남을 때 채우는 부위 순서 — 다음 날 운동과 덜 겹치는 것부터 */
export const FILL_ORDER: readonly Part[] = ['abs', 'legs', 'back', 'chest', 'biceps', 'triceps', 'shoulders'];
