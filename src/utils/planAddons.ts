/**
 * 부위 집중 루틴 붙이기 · 떼기 (2026-11-28 대표 결정: 분할 루틴은 플랜 전체 교체, 부위 집중 루틴은 "○○데이에 붙이기 + 지금 한 번만 하기").
 * 순수 함수 — 단위 테스트 대상. 저장은 화면에서 savePlan.
 */
import type { Plan, PlanDay } from '../types';

export interface AddonSource {
  rid: string;
  name: string;
  ids: readonly string[];
  /** 어느 요일에 붙이면 맞는지(부위 낱말: 등 · 가슴 · 하체 · 어깨 · 이두 · 삼두 · 코어 …) */
  attach: readonly string[];
}

/**
 * 하루 종목 상한(12/21) — 서버 규칙이 운동 기록 한 건에 종목 30개까지만 받는다(firestore.rules validLog).
 * 넘기면 그날 운동 기록이 통째로 거절됐다. 저장 때 나눠 담기도 하지만(logSplit), 루틴에서부터 넘지 않게 막는다.
 */
export const MAX_DAY_EX = 30;

/** 낱말(일부만 들어 있어도) → 부위. 위에서부터 본다 */
const PART_WORDS: readonly [RegExp, readonly string[]][] = [
  [/레그|하체|스쿼트|레그프레스|런지|힌지|데드|대퇴|둔근|햄스트링|종아리|카프/, ['하체']],
  [/풀\s?데이|(^|\s)풀(\s|$)|등|로우|랫풀|풀업|턱걸이|광배/, ['등', '이두']],
  [/푸시|가슴|벤치|인클라인|플라이|딥스|체스트/, ['가슴', '삼두']],
  [/어깨|숄더|레이즈|오버헤드|밀리터리/, ['어깨']],
  [/팔\s?데이|(^|\s)팔(\s|$)|이두|삼두|컬|암\s?데이/, ['이두', '삼두']],
  [/코어|복근|플랭크|할로우/, ['코어']],
  [/홈|맨몸|푸시업|팔굽혀/, ['맨몸']],
  [/전신|풀바디/, ['전신']],
];

/** 요일 이름 · focus → 부위 낱말들(순서 유지, 중복 없음) */
export function partsOf(text: string | undefined): string[] {
  const out: string[] = [];
  for (const [re, parts] of PART_WORDS) {
    if (text && re.test(text)) for (const p of parts) if (!out.includes(p)) out.push(p);
  }
  return out;
}

/** 요일 이름에 부위가 직접 안 써 있을 때 보는 말(팔 날 · 레그데이 · 풀데이 …) */
const ALIAS: Record<string, string[]> = {
  이두: ['팔'], 삼두: ['팔'], 하체: ['레그', '다리'], 등: ['풀', '당기'], 가슴: ['푸시', '미는'], 어깨: ['숄더'], 코어: ['복근'],
};

/**
 * 붙이기 좋은 요일 — 점수가 가장 높은 요일, 같으면 종목이 적은 요일(11/28 검수: 넓게 묶은 부위로 고르면 이두가 푸시데이로 갔다)
 *  3: 요일 이름 · focus 에 부위 낱말이 그대로 있다("등 · 이두", "가슴·삼두")
 *  2: 별칭이 있다(팔 · 레그 · 풀 …)
 *  1: 넓은 부위 읽기(partsOf)로만 맞는다
 */
export function suggestDay(plan: Plan, src: Pick<AddonSource, 'attach'>): number {
  if (!plan.days.length) return 0;
  const score = (d: PlanDay) => {
    const t = `${d.name} ${d.focus}`;
    if (src.attach.some((a) => t.includes(a))) return 3;
    if (src.attach.some((a) => (ALIAS[a] ?? []).some((w) => t.includes(w)))) return 2;
    if (partsOf(t).some((p) => src.attach.includes(p))) return 1;
    return 0;
  };
  let best = 0;
  plan.days.forEach((d, i) => {
    const a = score(d); const b = score(plan.days[best]);
    if (a > b || (a === b && d.ids.length < plan.days[best].ids.length)) best = i;
  });
  return best;
}

/** 사실상 같은 동작(도구 · 손잡이만 다름) — 그날 하나가 있으면 다른 하나는 붙이지 않는다 */
const SIMILAR: readonly string[][] = [
  ['pushdown', 'ropepushdown', 'bandedpushdown', 'vbarpushdown', 'ezpushdown', 'revpushdown', 'onearmpushdown', 'onearmrevpushdown'],
  ['facepull', 'facepullsh', 'bandfacepull'],
  ['reversefly', 'reardeltfly', 'inclinereardelt', 'reversepecdeck', 'bandpullapart', 'bandedreversefly', 'traise'],
  ['ohext', 'ohropeext', 'onearmohext', 'bandedoverheadext', 'ohbarext'],
  ['rdl', 'rdlleg', 'smithrdl', 'stiffdeadlift', 'dbrdl', 'cablerdl', 'bandedrdl'],
  ['hammercurl', 'cablehammer', 'inclinehammer', 'crossbodyhammer', 'bandedhammercurl'],
  ['dipschest', 'dipstri', 'weighteddip', 'ringdips'],
  ['pikepushup', 'pikepushupsh'],
  ['diamondpushup', 'diamondpushuptri', 'kneediamondpushup'],
  ['shrug', 'bbshrug', 'cableshrug', 'bandedshrug'],
  ['latpull', 'widelatpull', 'revlatpull', 'onearmlatpull', 'neutrallatpull', 'vbarlatpull'],
  ['closelatpull', 'revlatpull', 'onearmlatpull', 'neutrallatpull', 'vbarlatpull'],
  ['cablerow', 'widecablerow', 'revcablerow', 'neutralcablerow'],
  ['pullup', 'assistedpullup', 'negativepullup', 'weightedpullup'],
  // 영상이 아직 없는 종목(12/26, exercises.ts MORE) — 기구만 다른 같은 동작
  ['deadlift', 'sumodeadlift', 'trapbardeadlift', 'dbdeadlift'],
  ['hipthrust', 'hipthrustmc', 'smithhipthrust', 'bandedhipthrust'],
  ['glutebridge', 'singlelegbridge', 'bandedglutebridge', 'glutebridgemarch', 'wallbridge', 'frogpump', 'bridgeabduction', 'singleleghipthrust'],
  ['calfraise', 'calfraisemc', 'legpresscalf', 'dbcalfraise', 'smithcalf', 'singlelegcalf', 'bandedcalfraise'],
  ['glutekickback', 'glutekickbackmc', 'donkeykick', 'bandkickback'],
  ['splitsquat', 'smithsplitsquat', 'bulgarian', 'dbbulgarian', 'bandedsplitsquat', 'lungepulse'],
  ['backext', 'backextmc'],
  ['cablepullover', 'pullovermc', 'dbpullover'],
  ['latraise', 'latraisemc', 'seatedlatraise'],
  // 도구 · 자세만 다른 변형(12/30, exercises.ts MORE 끝)
  ['chinup', 'weightedchinup'],
  ['stepup', 'dbstepup', 'barbellstepup', 'lateralstepup', 'stairclimb'],
  ['lunge', 'dblunge', 'lungetwist'],
  ['reverselunge', 'dbreverselunge', 'barbellreverselunge', 'lungekneeup'],
  ['plank', 'weightedplank', 'kneeplank', 'plankoutstep'],
  ['uprow', 'dbuprightrow', 'cableuprightrow', 'ezuprow', 'smithuprow', 'bandeduprow'],
  ['cablelatraise', 'behindbackcablelat'],
  ['straightarmpull', 'ropestraightarm', 'bandedstraightarm'],
  ['dbcurl', 'seateddbcurl', 'towelcurl'],
  ['cablecurl', 'ezcablecurl'],
  ['reversecurl', 'cablereversecurl'],
  ['pallofpress', 'bandpallof'],
  ['dbshoulderpress', 'onearmdbpress'],
  ['bandwalk', 'monsterwalk'],
  ['dbsnatch', 'kbsnatch'],
  ['bench', 'pinpress'],
  ['bwsquat', 'bandedsquat', 'squatpulse', 'squatcalfraise', 'squatkneeraise', 'narrowsquat', 'squatpunch'],
  ['bbrow', 'bandedbentoverrow'],
  ['pushup', 'bandedpushup', 'staggeredpushup', 'tpushup'],
  ['dbfly', 'bandedfly'],
  ['sideplank', 'sideplankhipdip', 'sideplankleglift', 'sideplankrotation', 'starplank'],
  ['inclinepushup', 'wallpushup'],
  ['superman', 'proneswimmer'],
  ['wallsit', 'wallsitcalfraise', 'squathold'],
  ['sidecrunch', 'standingsidecrunch'],
  ['jumpingjack', 'stepjack', 'crossjack', 'sealjack'],
  ['deadbug', 'toetap'],
  ['crunch', 'doublecrunch', 'longarmcrunch'],
  ['bicyclecrunch', 'crosscrunch'],
  ['plankshouldertap', 'bearshouldertap'],
  ['boxsquat', 'sittostand'],
  ['legext', 'chairlegext', 'bandedlegext'],
  ['bandedrow', 'towelrow'],
  ['burpee', 'squatthrust', 'sprawl'],
  ['archerpushup', 'typewriterpushup'],
  ['invertedrow', 'doorrow'],
  ['benchdip', 'floordip'],
  ['sumosquat', 'sumosquatpulse'],
  ['pistolsquat', 'shrimpsquat'],
  ['seatedcalf', 'seatedheelraise'],
  ['sidelegraise', 'sidelyingcircle'],
  ['situp', 'butterflysitup', 'rollup', 'dbsitup'],
  ['legraise', 'singlelegraise'],
  ['revcrunch', 'legraisehiplift'],
  ['hollowhold', 'hundred'],
  ['vup', 'teaser'],
  ['mountainclimber', 'crossclimber'],
  ['highknees', 'joginplace'],
  ['jumpsquat', 'starjump', 'tuckjump'],
  ['goblet', 'dbfrontsquat', 'backpacksquat'],
  ['goodmorning', 'dbgoodmorning', 'bandedgoodmorning'],
  ['lyinglegcurl', 'dblegcurl', 'bandedlegcurl'],
  ['dbrow', 'backpackrow'],
  ['frontraise', 'bandedfrontraise'],
  ['pullthrough', 'bandedpullthrough'],
  ['incdbpress', 'bandedinclinepress'],
  ['thruster', 'bandedthruster'],
  ['kickback', 'bandedtrikickback'],
];
const familyOf = new Map<string, string[]>();
for (const g of SIMILAR) for (const id of g) familyOf.set(id, g);
/** 그날 종목 중에 같은 동작(또는 같은 종목)이 이미 있는가 */
export const hasSimilar = (dayIds: readonly string[], id: string): boolean =>
  dayIds.includes(id) || (familyOf.get(id) ?? []).some((x) => dayIds.includes(x));

/**
 * 그 요일 끝에 묶음을 붙인다. 이미 그날에 있는 종목 · 같은 동작은 다시 넣지 않는다. 같은 묶음을 다시 붙이면 바꾸지 않는다.
 * skip: 화면이 정하는 추가 거르기(집에서 못 하는 종목 · 허리 부하 종목이 이미 있는 날 등)
 */
export function attachAddon(plan: Plan, dayIdx: number, src: AddonSource, skip?: (id: string, dayIds: readonly string[]) => boolean): Plan {
  const day = plan.days[dayIdx];
  if (!day || day.addons?.some((a) => a.rid === src.rid)) return plan;
  const add: string[] = [];
  for (const id of src.ids) {
    const now = [...day.ids, ...add];
    if (now.length >= MAX_DAY_EX) break; // 12/21 하루 상한(서버 기록 규칙 30종목)
    if (hasSimilar(now, id) || skip?.(id, now)) continue;
    add.push(id);
  }
  if (!add.length) return plan;
  const next: PlanDay = {
    ...day,
    ids: [...day.ids, ...add],
    addons: [...(day.addons ?? []), { rid: src.rid, name: src.name, ids: add }],
  };
  return { ...plan, days: plan.days.map((d, i) => (i === dayIdx ? next : d)) };
}

/**
 * 떼면 그날 종목이 하나도 안 남는가(7차 새2) — 본 종목을 모두 빼고 묶음 종목만 남은 날.
 * 그대로 떼면 빈 날이 서버에도 저장돼 홈 '시작'이 먹통이 되고 다음 날로 안 넘어갔다.
 */
export function detachEmpties(plan: Plan, dayIdx: number, rid: string): boolean {
  const day = plan.days[dayIdx];
  const addon = day?.addons?.find((a) => a.rid === rid);
  if (!day || !addon) return false;
  return day.ids.every((id) => addon.ids.includes(id));
}

/** 그날에 남은 종목의 세트 수 · 무게 · 횟수만 남긴다 — 뺐다 다시 넣은 종목은 앱이 정한 수부터 */
export function keepSets(d: PlanDay): PlanDay {
  if (!d.sets && !d.auto && !d.aim) return d;
  const { sets, auto, aim, ...day } = d;
  const left = <T,>(x: Record<string, T> | undefined): Record<string, T> | null => {
    const r = Object.fromEntries(Object.entries(x ?? {}).filter(([id]) => d.ids.includes(id)));
    return Object.keys(r).length ? r : null;
  };
  const a = left(sets), b = left(auto), c = left(aim);
  return { ...day, ...(a ? { sets: a } : {}), ...(b ? { auto: b } : {}), ...(c ? { aim: c } : {}) };
}

/** 묶음을 뗀다 — 그 묶음이 더한 종목만 빠진다. 떼면 그날이 비게 되면 바꾸지 않는다(detachEmpties) */
export function detachAddon(plan: Plan, dayIdx: number, rid: string): Plan {
  const day = plan.days[dayIdx];
  const addon = day?.addons?.find((a) => a.rid === rid);
  if (!day || !addon || detachEmpties(plan, dayIdx, rid)) return plan;
  const rest = (day.addons ?? []).filter((a) => a.rid !== rid);
  const next: PlanDay = keepSets({ ...day, ids: day.ids.filter((id) => !addon.ids.includes(id)) });
  if (rest.length) next.addons = rest;
  else delete next.addons;
  return { ...plan, days: plan.days.map((d, i) => (i === dayIdx ? next : d)) };
}

/** 이 묶음이 붙어 있는 요일 번호(없으면 -1) */
export const attachedDay = (plan: Plan | null | undefined, rid: string): number =>
  plan ? plan.days.findIndex((d) => d.addons?.some((a) => a.rid === rid)) : -1;

/**
 * 새 플랜으로 바뀔 때(재구성 · 분할 루틴 교체) 붙여 둔 묶음을 새 플랜의 맞는 요일로 옮긴다(11/28 대표: "재구성에도 안내").
 * sources: rid → 묶음 정보(종목 · 붙일 부위). 루틴 데이터에서 다시 찾는다 — 못 찾으면 옛 묶음 종목 그대로, 부위 없이(종목 가장 적은 요일).
 * 돌려주는 moved = 옮긴 묶음 이름들(안내 문구용).
 */
export function carryAddons(
  oldPlan: Plan | null | undefined, newPlan: Plan, sources: (rid: string) => AddonSource | undefined,
  skip?: (id: string, dayIds: readonly string[]) => boolean,
): { plan: Plan; moved: string[] } {
  let plan = newPlan;
  const moved: string[] = [];
  for (const d of oldPlan?.days ?? []) {
    for (const a of d.addons ?? []) {
      // 12/21 사용자가 묶음에서 뺀 종목은 옮길 때 되살리지 않는다 — 옛 묶음에 남아 있던 것과,
      // 그날 이미 있어(같은 동작 포함) 붙일 때 건너뛴 것만. 뺀 종목은 그날 목록에서도 빠져 있다(removeExercise)
      const found = sources(a.rid);
      const src = found
        ? { ...found, ids: found.ids.filter((id) => a.ids.includes(id) || hasSimilar(d.ids, id)) }
        : { rid: a.rid, name: a.name, ids: a.ids, attach: [] };
      const next = attachAddon(plan, suggestDay(plan, src), src, skip);
      if (next !== plan) { plan = next; moved.push(src.name); }
    }
  }
  return { plan, moved };
}

/**
 * 종목 하나 빼기(12/18 선웅 님 노션 — 루틴 종목 수를 사용자가 바꾼다). 붙인 묶음의 종목이면 그 묶음 목록에서도 빼고, 비면 묶음째 없앤다.
 * 그날 마지막 한 종목은 못 뺀다.
 */
export function removeExercise(plan: Plan, dayIdx: number, at: number): Plan {
  const day = plan.days[dayIdx];
  if (!day || day.ids.length <= 1 || at < 0 || at >= day.ids.length) return plan;
  const id = day.ids[at];
  const next: PlanDay = keepSets({ ...day, ids: day.ids.filter((_, i) => i !== at) });
  if (day.addons) next.addons = day.addons.map((a) => ({ ...a, ids: a.ids.filter((x) => x !== id) })).filter((a) => a.ids.length > 0);
  return { ...plan, days: plan.days.map((d, i) => (i === dayIdx ? next : d)) };
}

/** 종목 하나 더하기 — 붙인 묶음 앞(그날 본 종목의 끝)에 넣는다. 이미 있는 종목이면 그대로 */
export function addExercise(plan: Plan, dayIdx: number, id: string): Plan {
  const day = plan.days[dayIdx];
  if (!day || day.ids.includes(id) || day.ids.length >= MAX_DAY_EX) return plan;
  const fromAddon = new Set((day.addons ?? []).flatMap((a) => a.ids));
  let k = day.ids.length;
  while (k > 0 && fromAddon.has(day.ids[k - 1])) k--;
  const next: PlanDay = { ...day, ids: [...day.ids.slice(0, k), id, ...day.ids.slice(k)] };
  return { ...plan, days: plan.days.map((d, i) => (i === dayIdx ? next : d)) };
}
