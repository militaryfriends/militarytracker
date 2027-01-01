/**
 * 영상이 생긴 종목을 자동 루틴의 어느 칸에 넣나(2027-01-01 대표 "영상 올라가는 것들은 자동으로 이제 ai가 추천해줄 수 있게끔").
 *
 * 왼쪽 종목은 오른쪽 종목이 있는 칸(planTemplates.ts)의 후보가 된다. 영상이 버킷에 올라온 종목만 실제로 나온다(exercises.ts isAuto) —
 * 영상을 올리면 앱을 고치지 않아도 그때부터 나온다. 칸의 뒤쪽에 붙으므로 기본 루틴의 첫 종목은 그대로고,
 * AI 루틴 · 자동 재구성 · 가진 기구로 칸이 비었을 때 고를 수 있다.
 * 새 종목을 등록하면 여기나 NOT_IN_ROUTINE 둘 중 하나에 적는다(autoRecommend0101.test.ts 가 지킨다).
 */
export const JOIN: Record<string, readonly string[]> = {
  // 가슴
  smithinclinebench: ['inclinebench', 'incdbpress'],
  declinechestpressmc: ['dipschest', 'declinebench'],
  cablechestpress: ['chestpressmc'],
  inclinecablefly: ['lowcablefly', 'crossover'],
  assisteddip: ['dipschest', 'dbfly'],
  bandedchestpress: ['pushup', 'dbbench'],
  // 등
  smithrow: ['bbrow'],
  meadowsrow: ['onearmdbrow'],
  onearmcablerow: ['onearmdbrow'],
  lowrowmc: ['cablerow', 'chestsupportedrow'],
  pullovermc: ['cablepullover'],
  ropestraightarm: ['straightarmpull'],
  bandedrow: ['onearmdbrow', 'invertedrow'],
  dbrdl: ['rdl', 'rdlleg'],
  cablerdl: ['rdlleg'],
  // 하체
  sumodeadlift: ['deadlift'],
  trapbardeadlift: ['deadlift'],
  dbdeadlift: ['rdl'],
  smithrdl: ['rdlleg'],
  stiffdeadlift: ['rdlleg'],
  vsquat: ['hacksquat', 'smithsquat'],
  pendulumsquat: ['hacksquat'],
  beltsquat: ['legpress'],
  hipthrustmc: ['hipthrust'],
  smithhipthrust: ['hipthrust'],
  pullthrough: ['hipthrust'],
  splitsquat: ['bulgarian', 'lunge'],
  smithsplitsquat: ['bulgarian', 'lunge'],
  dblunge: ['lunge', 'walkinglunge'],
  dbreverselunge: ['reverselunge'],
  curtsylunge: ['reverselunge'],
  barbellreverselunge: ['walkinglunge'],
  dbbulgarian: ['bulgarian'],
  dbstepup: ['stepup'],
  singlelegbridge: ['glutebridge'],
  donkeykick: ['glutebridge'],
  bandkickback: ['glutebridge'],
  calfraisemc: ['calfraise', 'seatedcalf'],
  legpresscalf: ['calfraise', 'seatedcalf'],
  smithcalf: ['calfraise', 'seatedcalf'],
  dbcalfraise: ['calfraise'],
  singlelegcalf: ['calfraise'],
  // 어깨
  shoulderpressmc: ['dbshoulderpress', 'smithshoulderpress'],
  cableshoulderpress: ['dbshoulderpress'],
  onearmdbpress: ['dbshoulderpress'],
  bandedshoulderpress: ['dbshoulderpress'],
  latraisemc: ['latraise', 'cablelatraise'],
  seatedlatraise: ['latraise'],
  behindbackcablelat: ['cablelatraise'],
  reversepecdeck: ['reardeltfly', 'reversefly'],
  bandpullapart: ['reversefly'],
  bandfacepull: ['facepull', 'facepullsh'],
  // 팔
  widecurl: ['bbcurl'],
  dragcurl: ['bbcurl'],
  seateddbcurl: ['dbcurl'],
  bandedcurl: ['dbcurl'],
  inclinehammer: ['hammercurl'],
  bayesiancurl: ['incdbcurl', 'cablecurl'],
  highcablecurl: ['cablecurl'],
  ezcablecurl: ['cablecurl'],
  triextmc: ['pushdown', 'skullcrusher'],
  tatepress: ['skullcrusher'],
  crossbodycableext: ['ropepushdown'],
  vbarpushdown: ['pushdown'],
  ezpushdown: ['pushdown'],
  bandedpushdown: ['benchdip', 'kickback'],
  // 복근
  toetouch: ['crunch'],
  situp: ['crunch'],
  bandedcrunch: ['crunch'],
  woodchop: ['bicyclecrunch'],
  birddog: ['deadbug'],
  hollowrock: ['deadbug'],
  bandpallof: ['deadbug'],
  reverseplank: ['plank'],
  plankjack: ['plank'],
  plankupdown: ['plank'],
  plankshouldertap: ['plank'],
  weightedplank: ['plank'],
  sidecrunch: ['sideplank'],
  rotarytorsomc: ['sideplank'],
};

/**
 * 영상이 있어도 루틴 칸에는 저절로 넣지 않는 것 — 상급(난이도 3)과 전완 · 전신은 따로 안 적어도 빠진다.
 * 코치에게 물어보거나 오늘 종목을 바꿀 때는 나온다. 보강 · 재활 · 폭발적인 동작 · 같은 칸이 없는 것들이다.
 */
export const NOT_IN_ROUTINE: ReadonlySet<string> = new Set((
  'cableshrug gymballsquat dbpullover pinpress scappullup superman backextmc renegaderow neckcurl neckext ' +
  'slidinglegcurl cossacksquat glutekickbackmc firehydrant sidelegraise clamshell bandwalk monsterwalk tibialisraise boxjump jumplunge reversehyper barbellstepup ' +
  'yraise cableyraise externalrotation internalrotation cableuprightrow dbuprightrow ezuprow smithuprow ' +
  'curl21s zottman cablereversecurl scorpion stomachvacuum landminetwist suitcasecarry'
).split(' '));
