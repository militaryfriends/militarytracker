/**
 * 온보딩 입력(문자열) → 엔진 입력(숫자). 검증 · 정확도 판정도 여기서 한 번만.
 * 허리 · 인바디는 범위 안일 때만 엔진에 넘긴다(범위 밖이면 다음 단계로 못 간다).
 */
import { accuracyOf, carryFits, type Accuracy, type CarryBody } from '../../utils/bodyComp';
import {
  checkInbodyDate, parseNum, validateBodyFat, validateSmm, validateWaist, waistMismatch,
} from '../../utils/body';
import type { AnalysisInput } from '../../utils/bodyAnalysis';
import type { UserProfile } from '../../types';
import type { BodyWay, DraftCarry, InbodyDraft, PrevValues } from '../../stores/onboardDraft';
import type { BodyErrors } from './StepBody';

interface DraftLike {
  profile: UserProfile;
  waist: string;
  inbody: InbodyDraft;
  bodyWay?: BodyWay | null;
  carry?: DraftCarry | null;
}

const heightOf = (d: DraftLike) => parseNum(d.profile.height);

export function validateBodyDraft(d: DraftLike): BodyErrors {
  const e: BodyErrors = {};
  // 인바디를 골랐으면 허리 칸은 안 보인다 — 남아 있는 예전 허리가 키와 안 맞아도 막지 않는다(안 보이는 오류에 갇히던 것, 12/22 실기기 r04). 계산은 waistOk 가 범위 밖 허리를 버린다
  if (d.waist.trim() && !d.inbody.on) e.waist = validateWaist(d.waist, heightOf(d));
  if (d.inbody.on) {
    e.bf = validateBodyFat(d.inbody.bf);
    e.smm = validateSmm(d.inbody.smm, parseNum(d.profile.weight));
    const dt = checkInbodyDate(d.inbody.date);
    e.date = dt.error;
    e.stale = dt.stale;
  }
  return e;
}

const waistOk = (d: DraftLike): number | undefined =>
  d.waist.trim() && !validateWaist(d.waist, heightOf(d)) ? parseNum(d.waist) : undefined;

const inbodyOk = (d: DraftLike): AnalysisInput['inbody'] => {
  if (!d.inbody.on) return undefined;
  const e = validateBodyDraft({ ...d, waist: '' });
  if (e.bf || e.smm || e.date) return undefined;
  return { bfPct: parseNum(d.inbody.bf), smmKg: parseNum(d.inbody.smm), date: d.inbody.date };
};

/** 허리가 체중과 안 맞으면 확인 안내(진행은 막지 않는다) — 인바디를 넣었으면 인바디가 우선이라 안내하지 않는다 */
export function waistWarn(d: DraftLike): string | null {
  const w = waistOk(d);
  if (!w || inbodyOk(d)) return null;
  const p = d.profile;
  return waistMismatch(p.sex, parseNum(p.age), parseNum(p.height), parseNum(p.weight), w);
}

/** 이어 갈 수 있는 지난 체크인의 몸 — 방금 적은 성별 · 키 · 체중과 안 맞으면 null(새로 계산한다) */
export function carryOf(d: Pick<DraftLike, 'profile' | 'carry'>): CarryBody | null {
  const c = d.carry;
  if (!c || c.sex !== d.profile.sex || c.heightCm !== parseNum(d.profile.height) || !carryFits(c.weightKg, parseNum(d.profile.weight))) return null;
  return { bfPct: c.bfPct, weightKg: c.weightKg, accuracy: c.accuracy };
}

/** 지금 입력으로 정해지는 정확도 — 미터가 실시간으로 따라간다 */
export function draftAccuracy(d: DraftLike): Accuracy {
  const from = d.bodyWay === 'keep' ? carryOf(d) : null;
  if (from) return from.accuracy;
  return accuracyOf({ waistCm: waistOk(d), inbody: inbodyOk(d) });
}

export function buildAnalysisInput(d: DraftLike): AnalysisInput {
  const p = d.profile;
  const from = d.bodyWay === 'keep' ? carryOf(d) : null;
  const waistCm = from ? undefined : waistOk(d);
  const inbody = from ? undefined : inbodyOk(d);
  return {
    sex: p.sex,
    age: parseNum(p.age),
    heightCm: parseNum(p.height),
    weightKg: parseNum(p.weight),
    ...(waistCm ? { waistCm } : {}),
    ...(inbody ? { inbody } : {}),
    ...(from ? { from } : {}),
    level: p.level,
    days: p.days,
    env: p.env,
    food: p.food,
  };
}

/**
 * 다시 하기에서 미리 채운 허리가 지금 몸과 안 맞을 수 있나(12/22 실기기 S2 — 84.6→58kg 로 바꿔도 허리 90 이 그대로 남아,
 * 그냥 넘기면 마른 몸을 허리 90 으로 계산했다). 허리를 그대로(사용자가 안 고침) 두었고 성별이 바뀌었거나 체중이 2kg 이상 바뀌면 true.
 * 2kg 미만은 허리도 거의 그대로라(대략 1kg 에 1cm 안쪽) 남긴다.
 */
export const STALE_WAIST_KG = 2;
export function staleSeedWaist(d: { profile: UserProfile; waist: string; prev: PrevValues | null }): boolean {
  const pv = d.prev;
  if (!pv || !pv.waist.trim() || d.waist.trim() !== pv.waist.trim()) return false;
  if (pv.sex !== d.profile.sex) return true;
  const a = parseNum(pv.weight);
  const b = parseNum(d.profile.weight);
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 && Math.abs(a - b) >= STALE_WAIST_KG;
}

/** 기구 · 빼고 싶은 음식이 다시 하기에서 미리 채운 값 그대로인가 — 그대로면 '지난번에 고른 값'이라고 알려 준다(값은 두고) */
export function prevKept(d: { profile: UserProfile; prev: PrevValues | null }, k: 'equip' | 'allergy'): boolean {
  const pv = d.prev;
  if (!pv) return false;
  if (k === 'allergy') return !!pv.allergy.trim() && (d.profile.allergy ?? '').trim() === pv.allergy.trim();
  const now = d.profile.equip ?? null;
  if (!pv.equip || !pv.equip.length || !now) return false;
  return now.length === pv.equip.length && [...now].sort().join('|') === [...pv.equip].sort().join('|');
}
