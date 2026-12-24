/**
 * 먹은 것 기록 → 코치가 말할 수 있는 사실과 판정(2026-12-25). 순수 함수 — 읽는 쪽은 context.ts.
 *
 * 외부 AI 로 나가는 것은 여기서 만든 문장뿐이다: 하루 합계 · 평균 · 목표 대비 %. 음식 이름은 넣지 않는다
 * (개인정보처리방침 3절 · 앱의 '코치가 식단 기록 보기' 안내와 같게 — 항목을 늘리면 셋을 같이 고친다).
 *
 * 가장 조심할 것: 덜 적은 날을 '적게 먹은 날'로 읽지 않는다. 점심만 적은 날의 700kcal 는 적게 먹은 것이 아니라 덜 적은 것이다.
 * 그래서 평균 · 판정은 '거의 다 적은 날'(fullDay)만으로 내고, 그런 날이 3일이 안 되면 판정하지 않는다.
 */
import type { Phase } from './signals';

export interface SigMeal {
  date: string; // YYYY-MM-DD (로컬)
  /** 아침 · 점심 · 저녁 · 간식 */
  t: string;
  kcal: number;
  p: number;
  /** 나트륨(mg) — 값이 있는 음식만 더한 것 */
  na?: number;
  /** 나트륨 값이 있는 음식의 열량 — na 가 하루를 얼마나 대표하는지 본다 */
  naKcal?: number;
}
export interface DietIn {
  meals: SigMeal[];
  /** 하루 목표 — 앱 엔진 값(앱이 보낸다). AI 가 정하지 않는다 */
  target: { kcal: number; protein: number };
}

export interface DietAvg {
  /** 거의 다 적은 날 수 */
  days: number;
  kcal: number;
  p: number;
  kcalPct: number;
  pPct: number;
  /** 하루 평균 나트륨(mg) — 값이 모자라면 null */
  na: number | null;
}
export interface DietResult {
  /** 오늘 먹은 것 한 줄 — 오늘 기록이 없으면 null */
  today: string | null;
  /** 지난 7일 한 줄 — 기록이 하나도 없으면 null */
  week: string | null;
  sodium: string | null;
  /** 판정할 만큼 기록이 있을 때만 */
  avg: DietAvg | null;
  verdict: { kcal: 'low' | 'ok' | 'high'; p: 'low' | 'near' | 'ok' } | null;
}

/** 판정에 필요한 '거의 다 적은 날' 수 */
export const DIET_MIN_DAYS = 3;
/** 살펴보는 지난 날 수(오늘은 빼고 — 아직 다 안 먹었다) */
export const DIET_WINDOW = 7;
/** 나트륨 하루 기준(mg) — 2025 한국인 영양소 섭취기준 만성질환위험감소섭취량(65세 아래) */
export const SODIUM_REF = 2300;
const MAIN = ['아침', '점심', '저녁'];

const n0 = (x: number) => Math.round(x).toLocaleString('en-US');
const pctOf = (a: number, b: number) => Math.round((a / b) * 100);

/** 거의 다 적은 날인가 — 세 끼를 다 적었거나, 두 끼라도 목표의 70% 넘게 적은 날 */
export function fullDay(slots: ReadonlySet<string>, kcal: number, target: number): boolean {
  const main = MAIN.filter((x) => slots.has(x)).length;
  return main >= 3 || (main >= 2 && kcal >= target * 0.7);
}

/** 단계마다 '목표 범위 안'의 폭이 다르다 — 감량은 넘기는 쪽을, 증량은 모자란 쪽을 먼저 본다 */
const BAND: Record<Phase, [number, number]> = { cut: [75, 110], keep: [80, 112], gain: [90, 118] };

export function readDiet(i: DietIn, phase: Phase, todayN: number, dayNum: (d: string) => number): DietResult | null {
  const { kcal: tk, protein: tp } = i.target;
  if (!(tk > 0) || !(tp > 0)) return null;
  const by = new Map<number, { kcal: number; p: number; na: number; naKcal: number; slots: Set<string> }>();
  for (const m of i.meals) {
    const d = dayNum(m.date);
    if (!Number.isFinite(d) || d > todayN || d < todayN - DIET_WINDOW) continue;
    if (!(m.kcal > 0) || m.kcal > 20000 || !(m.p >= 0)) continue;
    const x = by.get(d) ?? { kcal: 0, p: 0, na: 0, naKcal: 0, slots: new Set<string>() };
    x.kcal += m.kcal; x.p += m.p; x.na += m.na ?? 0; x.naKcal += m.naKcal ?? 0; x.slots.add(m.t);
    by.set(d, x);
  }
  if (!by.size) return null;

  // ── 오늘 — 판정이 아니라 남은 양. 회원 화면(식단 탭)의 숫자와 같아야 한다
  const t = by.get(todayN);
  let today: string | null = null;
  if (t) {
    const k = tk - t.kcal, p = tp - t.p;
    const kt = k >= 0 ? `${n0(k)}kcal 남음` : `${n0(-k)}kcal 넘김`;
    today = `오늘 먹은 것 기록(지금까지): ${n0(t.kcal)}kcal · 단백질 ${n0(t.p)}g — 하루 목표에서 ${kt} · 단백질 ${p > 0 ? `${n0(p)}g 남음` : '목표는 채움'}`;
  }

  // ── 지난 7일
  const past = [...by].filter(([d]) => d < todayN).map(([, x]) => x);
  const full = past.filter((x) => fullDay(x.slots, x.kcal, tk));
  if (!past.length) return { today, week: null, sodium: null, avg: null, verdict: null };
  if (full.length < DIET_MIN_DAYS) {
    return {
      today, sodium: null, avg: null, verdict: null,
      week: `지난 ${DIET_WINDOW}일 먹은 것 기록: 세 끼를 거의 다 적은 날이 ${full.length}일뿐 — 많이 먹는지 적게 먹는지 판정하기엔 기록이 모자람`,
    };
  }
  const mean = (f: (x: (typeof full)[number]) => number) => full.reduce((a, x) => a + f(x), 0) / full.length;
  const kcal = Math.round(mean((x) => x.kcal)), p = Math.round(mean((x) => x.p));
  const kcalPct = pctOf(kcal, tk), pPct = pctOf(p, tp);
  // 나트륨은 값이 있는 음식의 열량이 하루의 70% 를 넘을 때만 말한다
  const sum = (f: (x: (typeof full)[number]) => number) => full.reduce((a, x) => a + f(x), 0);
  const na = sum((x) => x.naKcal) >= sum((x) => x.kcal) * 0.7 ? Math.round(sum((x) => x.na) / full.length) : null;
  const [lo, hi] = BAND[phase];
  const verdict: DietResult['verdict'] = { kcal: kcalPct < lo ? 'low' : kcalPct > hi ? 'high' : 'ok', p: pPct < 80 ? 'low' : pPct < 95 ? 'near' : 'ok' };
  const kv = { low: '목표보다 적음', ok: '목표 범위 안', high: '목표보다 많음' }[verdict.kcal];
  const pv = { low: '모자람', near: '조금 모자람', ok: '채우는 중' }[verdict.p];
  return {
    today,
    week: `지난 ${DIET_WINDOW}일 먹은 것 기록(거의 다 적은 ${full.length}일 평균): 하루 ${n0(kcal)}kcal, 목표의 ${kcalPct}% — ${kv} · 단백질 ${n0(p)}g, 목표의 ${pPct}% — ${pv}`,
    sodium: na == null ? null
      : `먹은 것 기록의 나트륨(거의 다 적은 ${full.length}일 평균): 하루 ${n0(na)}mg, 하루 기준 ${n0(SODIUM_REF)}mg 의 ${pctOf(na, SODIUM_REF)}% — ${na > SODIUM_REF * 1.1 ? '기준보다 많음' : '기준 안팎'}`,
    avg: { days: full.length, kcal, p, kcalPct, pPct, na },
    verdict,
  };
}
