/**
 * 내 변화 프로젝트 화면의 숫자 표기 — 반올림은 표시할 때만(엔진은 반올림하지 않은 값을 들고 있다).
 * 반올림 규칙은 엔진의 roundTo(검산표와 같은 "딱 절반이면 짝수 쪽").
 */
import { parseCell, roundTo } from '../../utils/bodyComp';
import { legacyGoal, legacyGoalOf, muscleLabel, type Nutrition, type Phase, type Strategy } from '../../utils/projection';
import type { BodyAnalysis, StoredProject, UserProfile } from '../../types';
import type { AnalysisInput } from '../../utils/bodyAnalysis';
import { GYM_KIT } from '../../data/equipment';
import { t } from '../../i18n';

/** 82 → '82', 71.94 → '71.9' */
export const kg = (v: number): string => {
  const r = roundTo(v, 1);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};
/** 소수 1자리 고정 — 프로젝트 카드 */
export const pct1 = (v: number): string => roundTo(v, 1).toFixed(1);
/** 정수 — "체지방 26%" */
export const pct0 = (v: number): string => String(roundTo(v, 0));
/** 부호 붙인 kg — '−11.6kg' (진짜 마이너스 기호) */
export const signedKg = (v: number): string => `${v < 0 ? '−' : '+'}${kg(Math.abs(v))}kg`;

export const kcal = (v: number): string => `${Math.round(v).toLocaleString('ko-KR')}kcal`;

export const PHASE_LABEL: Record<Phase, string> = { cut: '감량', gain: '린매스업', keep: '고정' };

/** "목표 체형 도달" · "목표 체형 거의 도달 (83%)" · "목표의 70% 지점" — 다음 목표 프로젝트는 "다음 목표…" */
export function reachLine(p: StoredProject): string {
  const who = p.kind === 'next' ? '다음 목표' : '목표 체형';
  if (p.reachesGoal) return t('{who} 도달', { who });
  const n = Math.round(p.progressPct);
  // 아바타 칸은 목표 칸에 들어왔지만 도달 판정 전 — 숫자를 함께 쓴다
  if (p.end.cell === p.goal.cell) return t('{who} 거의 도달 ({n}%)', { who, n });
  return t('{v}의 {n}% 지점', { v: p.kind === 'next' ? '다음 목표' : '목표', n });
}

/** 실천 조건 한 줄 — "주 4회 · 하루 2,330kcal · 단백질 164g" */
export const practiceLine = (n: Nutrition, days: number): string =>
  t('주 {days}회 · 하루 {n} · 단백질 {proteinG}g', { days, n: kcal(n.kcal), proteinG: n.proteinG });

export const muscleOf = (cell: string): string => muscleLabel(cell);
/**
 * 근육량을 '양'으로 — 몸 모양 말('근육질')은 살이 많은 몸에 붙으면 거짓말이 된다.
 * 비만한 몸은 체중을 받치느라 제지방이 실제로 많다 → '많음'은 사실, '근육질'은 아니다(11/27).
 * 기준: M2 ≈ 운동 안 하는 사람 평균.
 */
export const MUSCLE_AMOUNT = ['적은 편', '보통', '많은 편', '많음', '아주 많음'] as const;
export const muscleAmountOf = (cell: string): string => MUSCLE_AMOUNT[Math.min(4, Math.max(0, parseCell(cell).m - 1))];

/** 같은 장소에서 고른 목록은 그대로, 장소가 바뀌었거나 없으면 그 장소 기본값(헬스장 = 전부).
 *  프로필은 merge 저장이라 빼 버리면 서버에 예전 장소의 목록이 남는다. */
function equipFor(env: 'gym' | 'home', equip: string[] | undefined): { equip?: string[] } {
  if (Array.isArray(equip)) return { equip: [...equip] };
  return env === 'gym' ? { equip: [...GYM_KIT] } : {};
}

/**
 * 계산 → 저장할 프로필. 화면 밖 값(알레르기 · 신경 쓰이는 부위)은 base 에서.
 * strategy(고른 카드, 없으면 추천 카드)가 profile.goal · strategy 를 정한다 — 식단 · 코치 칼로리가 카드와 같아진다.
 */
export function profileFromAnalysis(
  a: Pick<BodyAnalysis, 'input' | 'goal' | 'comp'>, base?: UserProfile | null, strategy?: Strategy,
): UserProfile {
  const i: AnalysisInput = a.input;
  return {
    sex: i.sex,
    age: String(i.age),
    height: String(i.heightCm),
    weight: String(i.weightKg),
    goal: strategy ? legacyGoalOf(strategy) : legacyGoal(a.comp, a.goal),
    env: i.env,
    days: i.days as UserProfile['days'],
    level: i.level,
    food: i.food,
    allergy: base?.allergy ?? '',
    ...(i.waistCm ? { waistCm: i.waistCm } : {}),
    ...(a.goal.mode === 'pick' ? { goalArchetypeId: a.goal.archetypeId } : {}),
    // 온보딩 10단계에서 고른 부위 — 빠뜨리면 루틴 보조 종목이 사라진다
    ...(base?.focus?.length ? { focus: base.focus } : {}),
    // 온보딩 '가진 기구' — 빠뜨리면 저장이 안 돼 없는 기구 종목이 루틴에 들어간다(12/1 클라이언트 검수).
    // 맨몸만([])도 값이다. 장소와 안 맞는 예전 목록은 버리고 헬스장이면 전부, 홈트면 묻기 전 가정으로.
    ...equipFor(i.env, base?.env === i.env ? base?.equip : undefined),
    ...(strategy ? { strategy } : {}),
    // 보고 맞춘 체형은 다시 계산해도 남긴다(그림 전용). 단 성별이 바뀌면 버린다 — 남자 몸에 맞춘 어깨 · 상체 값이
    // 여자 몸에 그대로 얹혀 어깨만 넓은 몸이 나왔다(11/27 대표 "여자 아바타가 안 예쁘다")
    ...(base?.bodyShape && base.sex === i.sex ? { bodyShape: base.bodyShape } : {}),
  };
}
