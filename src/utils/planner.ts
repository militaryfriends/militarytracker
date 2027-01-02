import { normDayCardio } from './cardioDay';
import { exById, exFilter, isAuto, STILLS, type Place } from '../data/exercises';
import { JOIN } from '../data/autoJoin';
import { canDo, kitOf } from '../data/equipment';
import { mediaIdOf, videoIdsOf } from '../data/mediaAlias';
import { DANGER, LUMBAR, WEEKLY_ONCE, allSlotIds, splitLabel, splitTemplates, type DayTemplate, type Slot } from '../data/planTemplates';
import mediaSnapshot from '../data/mediaManifest.json';
import { routineById } from '../data/routines';
import { FocusPart, Plan, PlanDay, UserProfile } from '../types';
import { t as tx } from '../i18n';
// 같은 종목뿐 아니라 사실상 같은 동작(다이아몬드 푸시업 · 다이아몬드 푸시업(삼두) 등)도 그날 하나만(12/22 실기기 r04)
import { hasSimilar } from './planAddons';

// ─── 시드 난수 (재생성 시마다 다른 구성) ───────────────────────────────────
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── 프리셋 루틴 → 플랜 ────────────────────────────────────────────────────
export function planFromRoutine(routineId: string): Plan | null {
  const r = routineById(routineId);
  if (!r) return null;
  return {
    routineId: r.id,
    days: r.days.map<PlanDay>((d) => ({ id: d.id, name: d.name, focus: d.focus, ids: d.exIds })),
    planSrc: 'PRESET',
    planReason: `${r.name} · ${r.subtitle}`,
  };
}

// ─── 자동 생성 플랜 — 정석 템플릿 (AI 실패 시 폴백 / 무료 기본값 / 다시 생성) ───────────
// 무작위 생성은 쓰지 않는다: 레벨이 높을수록 변형 · 고난도 종목(길로틴 · 아처 · 플라이오)만 뽑히던 문제(10/31 피드백 3절).
// 템플릿(src/data/planTemplates.ts)의 슬롯을 채운다. seed 를 주면 슬롯 안의 대체 종목으로 바꾼다('자동 재구성').

const VIDEO_IDS = videoIdsOf((mediaSnapshot as { items?: Record<string, { video?: string }> }).items ?? {});
/** 영상을 빌려 쓰는 종목(무릎 푸시업 → 푸시업)도 영상 있는 종목으로 본다 */
const HAS_VIDEO = { has: (id: string): boolean => VIDEO_IDS.has(mediaIdOf(id)) || (id in JOIN && isAuto(id)) };

/** 이 칸에 더 올 수 있는 종목 — 영상이 올라온 것만(autoJoin.ts). 내 레벨을 넘는 것, 헬스장의 맨몸 · 밴드 변형(복근은 빼고)은 넣지 않는다 */
export function joinsOf(base: readonly string[], level: 1 | 2 | 3, place: Place): string[] {
  return Object.keys(JOIN).filter((id) => {
    const e = exById(id);
    if (!e || !isAuto(id) || e.lv > level || !e.pl.includes(place) || !JOIN[id].some((x) => base.includes(x))) return false;
    return place === 'home' || e.part === 'abs' || e.eq.some((k) => k !== 'bw' && k !== 'band');
  });
}
/** 늘어난 종목은 그날 같은 동작이 이미 있으면 넣지 않는다(카프레이즈 두 가지 · 레터럴 두 가지) */
const twice = (ids: readonly string[], id: string): boolean => id in JOIN && hasSimilar(ids, id);

/**
 * 쉬운 대체 종목을 먼저 권할 사람(12/23) — 입문이면서 여성이거나 BMI 27 이상.
 * 운동 경험이 없는 사람에게 홈트 첫 종목으로 일반 푸시업이 나오면 한 개도 못 하고 그만둔다 → 무릎 · 인클라인 푸시업부터.
 */
export function easyOf(p: Pick<UserProfile, 'sex' | 'level' | 'height' | 'weight'>): boolean {
  if ((p.level ?? 2) !== 1) return false;
  if (p.sex === 'female') return true;
  const h = Number(p.height) / 100;
  const w = Number(p.weight);
  return h > 0 && w > 0 && w / (h * h) >= 27;
}

/**
 * 이 슬롯에서 고를 수 있는 종목(장소 · 존재 · 위험 · 가진 기구) — 영상 있는 것이 앞.
 * 가진 기구로 슬롯 후보가 다 빠지면 같은 부위 대체 종목 — 단, 자동 루틴 템플릿 어딘가의 슬롯 후보인 종목 안에서만
 * (보여주기용 변형 종목은 자동 루틴에 들어가지 않는다는 원칙, planner.test.ts). 그래도 없으면 빈 목록 → 슬롯 생략.
 */
export function slotCandidates(slot: Slot, level: 1 | 2 | 3, place: Place, kit?: Set<string>, easy = false): string[] {
  const own = level === 1 && slot.beginner ? slot.beginner : slot.opts;
  const base = [...own, ...joinsOf(own, level, place)];
  const usable = (id: string) => {
    const e = exById(id);
    // 쉬운 대체를 권할 사람에게는 일반 푸시업 변형을 넣지 않고, 그 밖의 사람에게는 쉬운 전용 종목(무릎 푸시업)을 넣지 않는다
    if (easy ? EASY_SKIP.has(id) : EASY_ONLY.has(id)) return false;
    return !!e && e.pl.includes(place) && !DANGER.has(id) && (!kit || canDo(id, kit));
  };
  let ok = base.filter(usable);
  // 쉬운 대체가 있는 칸 — 쉬운 종목을 앞에 두고 원래 후보를 뒤에(자동 재구성 · AI 가 고를 수 있게)
  if (easy && slot.easy) {
    const ez = slot.easy.filter(usable);
    if (ez.length) return [...ez, ...ok.filter((id) => !ez.includes(id))];
  }
  if (!ok.length && kit) {
    const ref = exById(slot.opts[0]) ?? exById(base[0]);
    if (ref) {
      const pool = [...allSlotIds(place)].filter((id) => {
        const e = exById(id);
        return !!e && e.part === ref.part && e.lv <= Math.max(level, 2) && usable(id);
      });
      // 같은 세부 타겟 → 같은 밀기 · 당기기 → 나머지 순
      const score = (id: string) => { const e = exById(id)!; return (e.g === ref.g ? 0 : 2) + (e.ppl === ref.ppl ? 0 : 1); };
      ok = pool.sort((a, b) => score(a) - score(b));
      // 기구가 하나도 없는 집에는 등 종목이 없어 '홈 풀' 날에도 등이 통째로 빠졌다(2027-01-02 전수 점검) — 영상이 있는 맨몸 등 종목이라도 넣는다.
      // 엎드려 랫풀다운 · 수건 로우 · 문틀 로우는 영상이 올라오면 autoJoin 으로 먼저 들어온다
      if (!ok.length && ref.part === 'back') ok = BW_BY_PART.back.filter((id) => isAuto(id) && usable(id));
    }
  }
  // 영상 있는 종목을 앞으로 — 같은 그룹 안에서는 원래 순서(정석 우선) 유지
  return [...ok.filter((id) => HAS_VIDEO.has(id)), ...ok.filter((id) => !HAS_VIDEO.has(id))];
}

type TplOpts = { level: 1 | 2 | 3; place: Place; perDay: number; seed?: number; kit?: Set<string>; easy?: boolean };

/**
 * 템플릿 → 플랜. variant 0 = 기본(각 슬롯 첫 후보), 그 밖에는 슬롯마다 seed 로 다른 후보.
 * 허리 부하 종목은 같은 날 하나, 데드리프트 · 랙풀은 주 1회 — 어기면 그 슬롯의 다음 후보.
 */
export function planFromTemplates(templates: DayTemplate[], o: TplOpts): PlanDay[] {
  return fillShortDays(templateDays(templates, o), templates, o).filter((d) => d.ids.length > 0);
}

/** 템플릿 순서 그대로의 날들(빈 날 포함 — fillShortDays 가 같은 순서로 채운다) */
function templateDays(templates: DayTemplate[], o: TplOpts): PlanDay[] {
  const rnd = o.seed !== undefined ? mulberry32(o.seed) : null;
  const weekly = new Set<string>();
  return templates.map((t) => {
    const ids: string[] = [];
    let lumbar = false;
    const slots = t.slots.filter((sl) => !sl.optional || o.perDay > 5).slice(0, o.perDay);
    for (const sl of slots) {
      let cands = slotCandidates(sl, o.level, o.place, o.kit, o.easy).filter((id) => !ids.includes(id) && !twice(ids, id));
      cands = cands.filter((id) => !(LUMBAR.has(id) && lumbar) && !(WEEKLY_ONCE.has(id) && weekly.has(id)));
      if (!cands.length) continue;
      // 재구성도 영상 있는 후보 안에서만 바꾼다(영상 우선 원칙) — 영상 후보가 하나뿐이면 전체에서
      const withVideo = cands.filter((id) => HAS_VIDEO.has(id));
      const pool = withVideo.length >= 2 ? withVideo : cands;
      // 쉬운 대체가 앞에 온 칸은 재구성 때도 쉬운 종목 안에서만 바꾼다
      const ez = o.easy && sl.easy ? cands.filter((id) => sl.easy!.includes(id)) : [];
      const pick = ez.length ? (rnd ? ez[Math.floor(rnd() * ez.length)] : ez[0]) : rnd ? pool[Math.floor(rnd() * pool.length)] : cands[0];
      ids.push(pick);
      if (LUMBAR.has(pick)) lumbar = true;
      if (WEEKLY_ONCE.has(pick)) weekly.add(pick);
    }
    // 맨몸만(기구 없음) 홈트: 풀 · 이두 슬롯이 전부 비어 하루가 통째로 빠지거나 2종목만 남았다(11/27 전수 점검 —
    // 주 3일을 골랐는데 2일만 나옴). 맨몸 종목으로 채우고, 원래 종목이 하나도 없던 날은 '맨몸 전신' 날로 바꾼다.
    if (o.place === 'home' && ids.length < 3) {
      const empty = ids.length === 0;
      const fill = (empty ? BW_FULL_DAY : BW_FILL).map((id) => (o.easy && EASY_SWAP[id]) || id)
        .filter((id, i, arr) => arr.indexOf(id) === i && !hasSimilar(ids, id) && !(o.easy && EASY_SKIP.has(id)) && (!o.kit || canDo(id, o.kit)) && !(LUMBAR.has(id) && lumbar));
      for (const id of fill) {
        if (ids.length >= Math.min(o.perDay, empty ? 5 : 4)) break;
        ids.push(id);
        if (LUMBAR.has(id)) lumbar = true;
      }
      if (empty) return { id: `${t.id}Bw`, name: '홈 전신 (맨몸)', focus: '전신 · 코어', ids };
    }
    return { id: t.id, name: t.name, focus: t.focus, ids };
  });
}

/**
 * 가진 기구로 슬롯이 거의 다 빠진 날(헬스장 + 맨몸만 · 스미스만 등) — 하루 2종목만 남거나 날이 통째로 빠져
 * 주 5일을 골랐는데 3일만 나왔다(12/21 전수 테스트). 그 날 부위의 쉬운 맨몸 종목으로 하루 최소(습관 3 · 그 밖 4종목)까지 채운다.
 * 신경 쓰이는 부위 보조 종목을 붙인 뒤에 센다 — 이미 최소인 날(기존 조합의 루틴)은 그대로.
 * days 는 templates 와 같은 순서(빈 날 포함)여야 한다.
 */
function fillShortDays(days: PlanDay[], templates: DayTemplate[], o: TplOpts): PlanDay[] {
  const need = Math.min(o.perDay, 4);
  if (!o.kit) return days;
  const used = new Set<string>(); // 채운 종목 — 빈 날이 둘이면 같은 구성이 되지 않게 다른 날에 안 쓴 것부터
  return days.map((d, i) => {
    const t = templates[i];
    if (!t || d.ids.length >= need) return d;
    const ids = [...d.ids];
    const empty = ids.length === 0;
    let lumbar = ids.some((id) => LUMBAR.has(id));
    // 그 날의 주 부위 — 마지막 선택 슬롯(카프 · 복근 보너스)은 빼고 센다
    const dayParts = [...new Set(t.slots.filter((sl) => !sl.optional).map((sl) => exById(sl.opts[0])?.part as string | undefined).filter((x): x is string => !!x))];
    const has = (part: string) => ids.some((id) => exById(id)?.part === part);
    // 빈 날은 전신(하체 · 가슴 · 등 · 코어), 아니면 그 날 부위 중 아직 없는 것 → 있는 것 → 코어 순으로 돌아가며 하나씩
    const order = empty ? ['legs', 'chest', 'back', 'abs'] : [...dayParts.filter((x) => !has(x)), ...dayParts.filter(has), 'abs'];
    const okBw = (id: string) => {
      const e = exById(id);
      // 쉬운 대체를 권할 사람에게는 일반 푸시업 변형을 넣지 않고, 그 밖의 사람에게는 무릎 푸시업을 넣지 않는다(12/23)
      if (o.easy ? EASY_SKIP.has(id) : EASY_ONLY.has(id)) return false;
      return !!e && isAuto(id) && !hasSimilar(ids, id) && e.pl.includes(o.place) && !DANGER.has(id) && canDo(id, o.kit!)
        && e.lv <= Math.min(o.level, 2) && !(LUMBAR.has(id) && lumbar);
    };
    for (let guard = 0; ids.length < need && guard < 4; guard++) {
      const before = ids.length;
      for (const part of order) {
        if (ids.length >= need) break;
        const list = (BW_BY_PART[part] ?? []).filter(okBw);
        const id = list.find((x) => !used.has(x)) ?? list[0];
        if (id) { ids.push(id); used.add(id); if (LUMBAR.has(id)) lumbar = true; }
      }
      if (ids.length === before) break;
    }
    if (empty && ids.length) return { id: `${t.id}Bw`, name: o.place === 'home' ? '홈 전신 (맨몸)' : '전신 (맨몸)', focus: '전신 · 코어', ids };
    return { ...d, ids };
  });
}

/** 기구가 모자란 날을 채우는 부위별 쉬운 맨몸 종목(앞이 우선) — 전부 종목표에 있는 lv 1 · 2 종목 */
export const BW_BY_PART: Record<string, string[]> = {
  chest: ['kneepushup', 'pushup', 'inclinepushup', 'widepushup'],
  back: ['invertedrow', 'backext', 'negativepullup', 'superman'],
  shoulders: ['pikepushupsh'],
  triceps: ['benchdip', 'diamondpushuptri'],
  biceps: ['chinup'],
  legs: ['bwsquat', 'reverselunge', 'glutebridge', 'stepup', 'calfraise'],
  abs: ['plank', 'deadbug', 'crunch', 'legraise'],
};

/**
 * 맨몸 홈트 보충 — 기구 없이 되는 종목만.
 * 백익스텐션은 뺐다(12/23) — 영상 · 자세가 로만체어 기준이라 기구 없는 집에서는 못 한다(헬스장 전용으로 바꿈). 자리는 글루트 브릿지 · 데드버그가 채운다.
 */
export const BW_FILL = ['glutebridge', 'pikepushupsh', 'diamondpushuptri', 'widepushup', 'plank', 'deadbug'];
export const BW_FULL_DAY = ['widepushup', 'bwsquat', 'glutebridge', 'reverselunge', 'pikepushupsh', 'plank', 'deadbug'];
/** 쉬운 대체를 권할 사람(easyOf)에게는 보충 종목도 쉬운 것으로 */
const EASY_SWAP: Record<string, string> = { widepushup: 'kneepushup', pushup: 'kneepushup' };
/** 쉬운 대체를 권할 사람의 자동 루틴에는 넣지 않는 종목 — 일반 푸시업과 그 변형(무릎 · 인클라인 푸시업부터 한다) */
const EASY_SKIP = new Set(['pushup', 'widepushup', 'diamondpushup', 'diamondpushuptri', 'declinepushup', 'pikepushup', 'pikepushupsh', 'archerpushup', 'plyopushup', 'spiderpushup', 'hindupushup']);
/** 쉬운 대체로만 들어가는 종목 — 그 밖의 사람의 빈 칸 채우기에는 쓰지 않는다 */
const EASY_ONLY = new Set(['kneepushup']);
/** 저절로 고를 때 이 사람에게 넣지 않는 종목인가 — 오늘만 바꾸기(todayFit)도 같은 규칙을 쓴다 */
export const easyBlocked = (id: string, easy: boolean): boolean => (easy ? EASY_SKIP.has(id) : EASY_ONLY.has(id));

/** 신경 쓰이는 부위 → 그 부위가 있는 첫 데이에 더할 보조 종목(앞이 우선, 이미 있으면 다음) */
export const FOCUS_EXTRA: Record<FocusPart, { parts: string[]; gym: string[]; home: string[] }> = {
  chest: { parts: ['chest'], gym: ['crossover', 'pecdeck', 'dbfly'], home: ['dbfly', 'pushup'] },
  back: { parts: ['back'], gym: ['straightarmpull', 'facepull', 'reversefly'], home: ['reversefly', 'facepull'] },
  shoulders: { parts: ['shoulders'], gym: ['cablelatraise', 'latraise', 'reardeltfly', 'cablereardelt', 'bentoverraise', 'frontraise'], home: ['latraise', 'bandedlatraise'] },
  arms: { parts: ['biceps', 'triceps'], gym: ['hammercurl', 'ropepushdown', 'cablecurl'], home: ['hammercurl', 'kickback'] },
  abs: { parts: ['abs', 'legs', 'back'], gym: ['cablecrunch', 'hanginglegraise', 'plank'], home: ['plank', 'legraise', 'deadbug'] },
  legs: { parts: ['legs'], gym: ['hipthrust', 'legext', 'seatedcalf'], home: ['glutebridge', 'stepup'] },
};

function addFocus(days: PlanDay[], focus: FocusPart[] | undefined, place: Place, kit?: Set<string>, level: 1 | 2 | 3 = 2): PlanDay[] {
  if (!focus?.length) return days;
  const out = days.map((d) => ({ ...d, ids: [...d.ids] }));
  for (const f of focus) {
    const spec = FOCUS_EXTRA[f];
    const day = out.find((d) => d.ids.length < 7 && d.ids.some((id) => spec.parts.includes(exById(id)?.part ?? '')));
    if (!day) continue;
    const pick = (place === 'home' ? spec.home : spec.gym)
      // 입문(레벨 1)에게 상급(lv3) 보조 종목은 붙이지 않는다 — 케이블 없는 헬스장 + 복부에 행잉 레그레이즈가 들어갔다(12/21 전수 테스트)
      .find((id) => !hasSimilar(day.ids, id) && exById(id)?.pl.includes(place) && (!kit || canDo(id, kit)) && !(level === 1 && (exById(id)?.lv ?? 1) >= 3));
    if (pick) day.ids.push(pick);
  }
  return out;
}

/**
 * AI 플랜에 보내는 데이 · 슬롯 구조 — AI 는 데이 순서 · 이름을 그대로 두고 슬롯마다 후보 하나를 고른다(프로 개인화).
 * 결과는 conformToTemplates 가 같은 구조로 다시 맞춘다(데이 순서가 같아야 AI 선택이 살아남는다).
 */
const HOME_PULLS = ['onearmdbrow', 'invertedrow', 'bandedpulldown'];
/** 이 회원의 분할 — 집에 당기는 기구가 하나도 없으면 그에 맞는 쪽으로 */
export const splitFor = (p: UserProfile): DayTemplate[] =>
  splitTemplates(p.env, p.days, (p.level ?? 2) as 1 | 2 | 3, p.env !== 'home' || HOME_PULLS.some((id) => canDo(id, kitOf(p))));

/** AI 에게는 한 칸에 여섯까지만 보낸다 — 정석은 그대로 두고, 늘어난 종목이 넘치면 부를 때마다 다른 것을 보낸다(뒤쪽 종목이 영영 안 나오지 않게) */
function sixOf(cands: string[], rnd: () => number): string[] {
  if (cands.length <= 6) return cands;
  const more = cands.filter((id) => id in JOIN).map((id) => ({ id, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.id);
  return [...cands.filter((id) => !(id in JOIN)), ...more].slice(0, 6);
}

export function templateSlots(p: UserProfile, rnd: () => number = Math.random): { name: string; focus: string; slots: string[][] }[] {
  const level = (p.level ?? 2) as 1 | 2 | 3;
  const perDay = p.goal === 'habit' ? 3 : 5;
  return splitFor(p).map((t) => ({
    name: t.name,
    focus: t.focus,
    slots: t.slots.filter((sl) => !sl.optional || perDay > 5).slice(0, perDay)
      .map((sl) => sixOf(slotCandidates(sl, level, p.env, kitOf(p), easyOf(p)), rnd))
      .filter((c) => c.length > 0),
  }));
}

/** seed 없으면 기본 정석 구성, 있으면 슬롯 안에서만 바꾼 구성('자동 재구성') */
export function buildLocalPlan(p: UserProfile, seed?: number): Plan {
  const level = (p.level ?? 2) as 1 | 2 | 3;
  const perDay = p.goal === 'habit' ? 3 : 5;
  const templates = splitFor(p);
  const kit = kitOf(p);
  const o = { level, place: p.env, perDay, seed, kit, easy: easyOf(p) };
  // 빈 날을 남긴 채 보조 종목을 붙이고(빈 날에는 붙지 않는다), 그다음 모자란 날을 채운다 — 순서가 바뀌면 이미 4종목이 되는 날까지 채워진다
  const days = fillShortDays(addFocus(templateDays(templates, o), p.goal === 'habit' ? undefined : p.focus, p.env, kit, level), templates, o)
    .filter((d) => d.ids.length > 0);
  return {
    routineId: null,
    days,
    planSrc: 'LOCAL',
    planReason:
      p.goal === 'habit'
        ? tx('습관 형성 목표라서 {splitLabel} 구성을 하루 3종목으로 짧게 줄였습니다.', { splitLabel: splitLabel(p.env, p.days, level) })
        : tx('{v} 주 {days}일 · {splitLabel} 정석 구성입니다.', { v: p.env === 'home' ? '홈트' : '헬스장', days: p.days, splitLabel: splitLabel(p.env, p.days, level) }),
  };
}

/**
 * AI 플랜을 템플릿 슬롯에 맞춘다 — AI 는 같은 슬롯 안의 대체 종목만 고를 수 있다(프로 개인화).
 * 슬롯에 없는 종목 · 위험 종목 · 허리 부하 중복은 그 슬롯의 기본 종목으로 되돌린다.
 */
export function conformToTemplates(ai: Plan, p: UserProfile): Plan {
  const level = (p.level ?? 2) as 1 | 2 | 3;
  const perDay = p.goal === 'habit' ? 3 : 5;
  const templates = splitFor(p);
  const kit = kitOf(p);
  const easy = easyOf(p);
  const o = { level, place: p.env, perDay, kit, easy };
  // 빈 날까지 템플릿과 같은 차례로 — AI 의 날도 같은 차례라 그대로 짝이 맞는다
  const base = templateDays(templates, o);
  const weekly = new Set<string>();
  const days: PlanDay[] = base.map((bd, di) => {
    const t = templates[di];
    // 맨몸 전신 날(기구가 없어 원래 슬롯이 다 빈 날)은 템플릿의 칸이 없다 — 정석 그대로 둔다
    if (bd.id !== t.id || !bd.ids.length) return bd;
    const aiIds = new Set(ai.days[di]?.ids ?? []);
    const slots = t.slots.filter((sl) => !sl.optional || perDay > 5).slice(0, perDay);
    let lumbar = false;
    const ids: string[] = [];
    slots.forEach((sl, si) => {
      const cands = slotCandidates(sl, level, p.env, kit, easy);
      const want = cands.find((id) => aiIds.has(id)) ?? bd.ids[si] ?? cands[0];
      const ok = (id: string) => !!id && !ids.includes(id) && !twice(ids, id) && !(LUMBAR.has(id) && lumbar) && !(WEEKLY_ONCE.has(id) && weekly.has(id));
      const pick = ok(want) ? want : cands.find(ok);
      if (!pick) return;
      ids.push(pick);
      if (LUMBAR.has(pick)) lumbar = true;
      if (WEEKLY_ONCE.has(pick)) weekly.add(pick);
    });
    return { ...bd, ids };
  });
  // 가진 기구로 칸이 많이 빠진 날은 정석(buildLocalPlan)과 같이 채운다 — AI 구성만 하루 2종목으로 끝나는 날이 있었다(2027-01-02)
  return { ...ai, days: fillShortDays(addFocus(days, p.goal === 'habit' ? undefined : p.focus, p.env, kit, level), templates, o).filter((d) => d.ids.length > 0) };
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * AI 응답(days/reason)을 검증해 Plan 으로 변환. 유효하지 않으면 null.
 * 타입·길이·중복·장소를 전부 여기서 거른다 — 이 값은 저장되고 화면에 그대로 렌더된다.
 * (planReason 이 object 로 저장되면 플랜 탭이 재시작마다 크래시한다)
 */
export function planFromAI(
  raw: unknown,
  fallbackProfile: UserProfile
): Plan | null {
  const j = (raw ?? {}) as { days?: unknown; reason?: unknown };
  if (!Array.isArray(j.days) || !j.days.length) return null;
  const kit = kitOf(fallbackProfile);
  const allowed = new Set(exFilter({ place: fallbackProfile.env }).map((e) => e.id).filter((id) => canDo(id, kit)));
  const seen = new Set<string>();

  const days: PlanDay[] = j.days
    .slice(0, 7)
    .map((d, i) => {
      const x = (d ?? {}) as { id?: unknown; name?: unknown; focus?: unknown; ids?: unknown };
      const ids = (Array.isArray(x.ids) ? x.ids : [])
        .filter((id): id is string => typeof id === 'string' && allowed.has(id) && !seen.has(id))
        .slice(0, 10);
      ids.forEach((id) => seen.add(id));
      return {
        id: str(x.id, 24) || `day${i + 1}`,
        name: str(x.name, 24) || `Day ${i + 1}`,
        focus: str(x.focus, 40),
        ids,
      };
    })
    .filter((d) => d.ids.length > 0);

  if (!days.length) return null;
  return {
    routineId: null,
    days,
    planSrc: 'AI',
    planReason: str(j.reason, 200) || tx('주 {days}일 목표에 맞춘 AI 구성입니다.', { days: fallbackProfile.days }),
  };
}

/**
 * 사진 종목(STILLS)은 이 날부터 저장한 루틴에서만 남긴다(12/26). 그 전 문서에 있는 것은 예전 앱이 자동으로 넣은 것이라
 * 지금까지처럼 걸러 낸다 — 안 그러면 사진을 올리기도 전에, 뺐던 종목이 옛 루틴에 되살아난다.
 */
const STILLS_SINCE = '2026-12-26';

/**
 * 구버전 플랜 문서 보정.
 * 이전 스키마의 PlanDay 에는 id 가 없어 key 가 NaN 이 되고 중복 키 에러가 발생한다.
 * 존재하지 않는 종목 id 도 함께 걸러낸다.
 */
export function normalizePlan(plan: Plan | null | undefined): Plan | null {
  if (!plan || !Array.isArray(plan.days) || plan.days.length === 0) return null;
  const picked = typeof plan.updatedAt === 'string' && plan.updatedAt >= STILLS_SINCE;
  const known = (id: string) => !!exById(id) && (picked || !STILLS.some((e) => e.id === id));
  const days: PlanDay[] = plan.days
    .map((d, i) => ({
      id: str(d?.id, 24) || `day${i + 1}`,
      name: str(d?.name, 24) || `Day ${i + 1}`,
      focus: str(d?.focus, 40),
      // 같은 종목이 두 번 들어오면 세션에 같은 종목이 두 개 생기고 '지난 기록' 은 첫 것만 본다
      ids: Array.isArray(d?.ids) ? [...new Set(d.ids.filter((x) => typeof x === 'string' && known(x)))] : [],
      addons: Array.isArray(d?.addons) ? d.addons : undefined,
      cardio: normDayCardio(d?.cardio),
    }))
    .map((d) => {
      // 붙인 묶음은 그날 종목에 실제로 남아 있는 것만 — 하나도 없으면 묶음째 버린다
      const addons = (d.addons ?? [])
        .filter((a) => a && typeof a.rid === 'string' && Array.isArray(a.ids))
        .map((a) => ({ rid: str(a.rid, 40), name: str(a.name, 24), ids: a.ids.filter((x) => d.ids.includes(x)) }))
        .filter((a) => a.ids.length > 0);
      const { addons: _drop, cardio, ...rest } = d;
      return { ...rest, ...(addons.length ? { addons } : {}), ...(cardio ? { cardio } : {}) };
    })
    // 종목이 하나도 남지 않은 데이는 버린다 — 화면에서 undefined 참조를 만든다
    .filter((d) => d.ids.length > 0);
  if (!days.length) return null;
  const planSrc: Plan['planSrc'] =
    plan.planSrc === 'AI' || plan.planSrc === 'PRESET' || plan.planSrc === 'LOCAL' ? plan.planSrc : 'LOCAL';
  return {
    ...plan,
    days,
    planSrc,
    planReason: str(plan.planReason, 300),
    routineId: typeof plan.routineId === 'string' ? plan.routineId : null,
  };
}
