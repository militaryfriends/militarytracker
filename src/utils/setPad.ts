/**
 * 운동 기록 숫자판(2026-12-23 대표 · 선웅 통화) — 무게 · 횟수 칸을 누르면 시스템 키보드가 아니라 화면 안 숫자판이 뜬다.
 *  · 시스템 키보드는 화면 절반을 덮고(영상 · 세트 줄이 가려짐), 안드로이드는 뒤로 가기를 눌러야 내려갔다.
 *  · 숫자판은 높이를 우리가 정한다 — 영상과 세트 줄이 같이 보이고, [세트 완료] 한 번으로 기록 + 닫기 + 휴식 시작.
 *  · 걸음 버튼(무게 ±2.5 · ±5kg, 횟수 ±1)은 길게 누르면 계속 바뀐다 — 숫자를 치지 않고 맞추는 길.
 * 이 파일은 화면 없이 시험할 수 있는 계산만 둔다(화면: src/components/session/SetPad.tsx).
 */
import type { SetDetail } from '../types';

export type PadField = 'w' | 'r';
export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';
export interface PadSet { w: string; r: string; done: boolean }

/** 칸에 들어가는 자릿수 — 무게 999.99 까지(저장 상한 1000 아래), 횟수 · 초 999 까지 */
const LIMIT = { w: { int: 3, dec: 2 }, r: { int: 3, dec: 0 } } as const;

const num = (v: string): number => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * 0 을 하나 더 쳤거나 소수점을 빠뜨린 무게인가(60 → 600, 22.5 → 225). 끝낸 기록은 고칠 수 없어 최고 기록 · 다음 무게까지 따라 틀리므로 한 번 묻는다(12/30).
 * best 는 이 종목에서 지금까지 든 가장 무거운 무게(지난 기록과 오늘 끝낸 세트). 가벼운 몸풀기에서 본 세트로 넘어가는 정도(20 → 60)에는 묻지 않는다.
 */
export function oddWeight(w: number, best: number): boolean {
  if (!(best > 0)) return w >= 300;
  return w >= best * 8 || (w >= 100 && w >= best * 4);
}

/**
 * 숫자판 한 번 누름. fresh = 칸을 막 골랐을 때 — 첫 숫자가 있던 값을 갈아끼우고(다시 지울 필요 없이), 지우기는 통째로 비운다.
 * 받을 수 없는 키(횟수 칸의 '.', 자릿수 초과)는 값을 그대로 돌려준다.
 */
export function padPress(value: string, key: PadKey, field: PadField, fresh: boolean): string {
  const lim = LIMIT[field];
  const held = value.replace(',', '.');
  if (key === 'back') return fresh ? '' : held.slice(0, -1);
  if (key === '.') {
    if (lim.dec === 0) return value;
    const cur = fresh ? '' : held;
    if (cur.includes('.')) return cur;
    return cur === '' ? '0.' : `${cur}.`;
  }
  const cur = fresh ? '' : held;
  const dot = cur.indexOf('.');
  if (dot >= 0) return cur.length - dot - 1 >= lim.dec ? cur : cur + key;
  if (cur === '0') return key;
  return cur.length >= lim.int ? cur : cur + key;
}

/** 칸을 떠날 때 정리 — '62.' → '62', '62.50' → '62.5', '0' · '.' → 빈 칸 */
export function padTidy(value: string): string {
  const n = num(value);
  if (!n) return '';
  return String(Math.round(n * 100) / 100);
}

/** 걸음(±) — 칸이 비었으면 흐리게 보이는 값(hint)에서 시작한다. 0 아래로 내려가지 않고, 0 이 되면 빈 칸 */
export function padStep(value: string, hint: string, d: number, field: PadField): string {
  const base = value.trim() ? num(value) : num(hint);
  const max = field === 'w' ? 999.99 : 999;
  const next = Math.min(max, Math.max(0, Math.round((base + d) * 100) / 100));
  return next > 0 ? String(next) : '';
}

/** 걸음 버튼 — 무게는 기구 걸음(원판 2.5kg · 핀 5kg)과 그 두 배, 횟수는 1회, 버티는 종목(초)은 5 · 10초 */
export function padSteps(field: PadField, timed: boolean, weightStep: number): number[] {
  if (field === 'w') return [-2 * weightStep, -weightStep, weightStep, 2 * weightStep];
  return timed ? [-10, -5, 5, 10] : [-1, 1];
}

/** [다음] — 무게 → 같은 세트 횟수 → 다음 세트의 첫 칸. 마지막 세트의 횟수면 null(닫는다) */
export function nextCell(si: number, f: PadField, setCount: number, showW: boolean): { si: number; f: PadField } | null {
  if (f === 'w') return { si, f: 'r' };
  return si + 1 < setCount ? { si: si + 1, f: showW ? 'w' : 'r' } : null;
}

/**
 * 빈 칸에 흐리게 보이는 값 — ✓ 만 누르면 이 값으로 기록된다(화면 · 완료 · 걸음이 같은 함수를 쓴다).
 *  · 횟수: 지난번 그 세트의 횟수. 지난 기록이 없으면 오늘 바로 앞에 적은 세트의 횟수.
 *  · 무게: 지난번 그 세트의 무게. 다만 오늘 앞 세트의 무게를 지난번과 다르게 적었으면 그 무게가 뒤 세트로 이어진다
 *    ("1세트를 80으로 하면 남은 세트도 80", 12/23 통화) — 지난번 세트마다 무게가 달랐던 종목(피라미드 · 드롭)은 잇지 않는다.
 *  · 횟수 칸에 지난 기록도 오늘 앞 세트도 없으면 계획의 낮은 쪽 횟수(planR, 12/24) — 처음 하는 종목의 굴림자가 0 에서
 *    시작하던 것. plan = 계획에서 온 값(내가 한 적 없는 숫자라 알림 한 번으로는 기록하지 않는다, workoutNotice.nextSet).
 * today = 오늘 적은 값에서 온 것(화면에서 조금 더 진하게).
 */
export function setHint(
  sets: readonly PadSet[], refs: readonly SetDetail[] | null | undefined, si: number, f: PadField, planR = 0,
): { v: string; today: boolean; plan?: boolean } {
  const own = refs?.[si];
  const ownV = own && own[f] > 0 ? String(own[f]) : '';
  let prevIdx = -1;
  for (let j = si - 1; j >= 0; j--) {
    if (sets[j]?.[f].trim() && num(sets[j][f]) > 0) { prevIdx = j; break; }
  }
  if (prevIdx < 0) {
    if (ownV || f !== 'r' || !(planR > 0)) return { v: ownV, today: false };
    return { v: String(planR), today: false, plan: true };
  }
  const prevV = padTidy(sets[prevIdx][f]);
  if (!ownV) return { v: prevV, today: true };
  if (f === 'r') return { v: ownV, today: false };
  const ws = (refs ?? []).map((x) => x.w).filter((w) => w > 0);
  const straight = ws.every((w) => w === ws[0]);
  if (straight && num(prevV) !== (refs?.[prevIdx]?.w ?? 0)) return { v: prevV, today: true };
  return { v: ownV, today: false };
}

/**
 * 숫자판이 떴을 때 영상 한 변(px) — 머리줄 68 + 숫자판 254 + 지난 기록 · 칸 이름 100 + 세트 2줄 112 + 여백 30 = 564 를 뺀 높이.
 * PAD_MIN_MEDIA 보다 작으면(작은 폰) 영상을 왼쪽 작은 칸으로 접는다.
 */
/**
 * 빈 횟수 칸을 채울 값이 계획에서 깔아 둔 값(plan)일 때 — 기록할지, 어느 칸을 열지(12/24 독립 검수).
 * 계획 값은 내가 한 숫자가 아니다. 굴림자에서 그 숫자를 보고 [세트 완료]를 눌렀을 때만(seen) 기록하고,
 * 그 전에는 칸을 연다: 무게를 쓰는 종목(needW)인데 무게가 비었으면 무게부터, 아니면 횟수.
 */
export function planGate(plan: boolean, hasW: boolean, needW: boolean, seen: boolean): 'record' | PadField {
  if (!plan || seen) return 'record';
  return needW && !hasW ? 'w' : 'r';
}

/**
 * 횟수 칸에 기록될 값이 아직 없다 — 적은 값도, 지난 기록 · 오늘 앞 세트도 없다(계획에서 깔아 둔 값은 '없음'으로 본다).
 * 무게 굴림자의 빨간 버튼이 [세트 완료] 대신 [다음](횟수 칸으로)이 된다.
 */
export function repsOpen(
  sets: readonly PadSet[], refs: readonly SetDetail[] | null | undefined, si: number, planR = 0,
): boolean {
  if (padTidy(sets[si]?.r ?? '')) return false;
  const h = setHint(sets, refs, si, 'r', planR);
  return !h.v || !!h.plan;
}

/**
 * 아래 큰 버튼이 무게부터 물어야 하는가(12/24). 무게 칸이 보이는 종목(needW)이라도, 이 종목을 무게 없이 해 온 사람에게
 * 세트마다 무게 굴림자를 띄우지 않는다 — 런지 · 카프레이즈처럼 맨몸으로도 하는 종목, 밴드 종목.
 * 지난번 기록이 전부 무게 없이 횟수만이거나, 오늘 무게 없이 끝낸 세트가 있으면 false(무게는 칸을 눌러 언제든 적는다).
 */
export function asksWeight(
  needW: boolean, sets: readonly PadSet[], refs: readonly SetDetail[] | null | undefined,
): boolean {
  if (!needW) return false;
  const todayNoW = sets.some((x) => x.done && !(num(x.w) > 0) && num(x.r) > 0);
  const lastNoW = !!refs?.length && refs.every((x) => !(x.w > 0)) && refs.some((x) => x.r > 0);
  return !(todayNoW || lastNoW);
}

export const PAD_MIN_MEDIA = 110;
export function padMediaSize(winW: number, winH: number, insetV: number): number {
  return Math.round(Math.min(winW - 32, winH * 0.26, winH - insetV - 564));
}

// ─── 굴림자(12/23 대표: "종목 별 단위 별로 그냥 휠로 굴린다던가") ─────────────────────────
/** 눈금 하나가 step, 눈금은 0 부터 count 개. major 눈금마다 숫자, mid 눈금은 조금 길게(0 = 없음) */
export interface WheelSpec { step: number; count: number; major: number; mid: number }

/**
 * 칸 · 종목에 맞는 눈금.
 *  · 횟수: 1회씩, 100회까지. 버티는 종목: 5초씩, 10분까지.
 *  · 무게: 덤벨 · 케틀벨만 쓰는 종목은 0.5kg 씩 100kg 까지(7.5 · 12.5kg 덤벨도 눈금에 있다),
 *          전용 도구(메디신볼 · 악력기 · 슬레드)는 1kg 씩 200kg 까지,
 *          그 밖(바벨 · 스미스 · 머신 · 케이블 · 원판)은 2.5kg 씩 400kg 까지.
 * 눈금에 없는 값(예: 7kg 원판 머신)은 [숫자로 입력]으로 넣는다 — 굴림자는 그 값을 눈금 사이에 두고 건드리지 않는다.
 */
export function wheelSpec(field: PadField, timed: boolean, eq: readonly string[] | null | undefined): WheelSpec {
  if (field === 'r') return timed ? { step: 5, count: 121, major: 6, mid: 2 } : { step: 1, count: 101, major: 5, mid: 0 };
  const only = (...k: string[]) => Array.isArray(eq) && eq.length > 0 && eq.every((x) => k.includes(x));
  if (only('etc')) return { step: 1, count: 201, major: 10, mid: 5 };
  return only('db', 'kb') ? { step: 0.5, count: 201, major: 10, mid: 2 } : { step: 2.5, count: 161, major: 4, mid: 2 };
}

/** 값에 가장 가까운 눈금 번호(범위 밖이면 끝 눈금) */
export function wheelIdx(value: number, spec: WheelSpec): number {
  const v = Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(spec.count - 1, Math.round(v / spec.step)));
}

/**
 * 굴리는 중 — 지금 자리(눈금 단위, 11.4 처럼 사이도 온다)에서 고를 눈금 번호. at = 방금까지 고른 눈금.
 * 눈금 한가운데(11.5)에 손가락을 두면 떨림만으로 11 ↔ 12 가 번갈아 바뀐다. 그래서 조금(0.1 눈금) 더 넘어가야 바꾼다. 멈추면 눈금에 딱 붙으므로 끝난 값은 같다.
 */
export function wheelMove(pos: number, at: number, spec: WheelSpec): number {
  if (!Number.isFinite(pos) || Math.abs(pos - at) < 0.6) return at;
  return Math.max(0, Math.min(spec.count - 1, Math.round(pos)));
}

/** 눈금 번호 → 칸에 넣는 글자('62.5' · '12'). 0 번 눈금은 '0' */
export function wheelVal(idx: number, spec: WheelSpec): string {
  const i = Math.max(0, Math.min(spec.count - 1, Math.round(idx)));
  return String(Math.round(i * spec.step * 100) / 100);
}
