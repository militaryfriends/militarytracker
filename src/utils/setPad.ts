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
 * today = 오늘 적은 값에서 온 것(화면에서 조금 더 진하게).
 */
export function setHint(
  sets: readonly PadSet[], refs: readonly SetDetail[] | null | undefined, si: number, f: PadField,
): { v: string; today: boolean } {
  const own = refs?.[si];
  const ownV = own && own[f] > 0 ? String(own[f]) : '';
  let prevIdx = -1;
  for (let j = si - 1; j >= 0; j--) {
    if (sets[j]?.[f].trim() && num(sets[j][f]) > 0) { prevIdx = j; break; }
  }
  if (prevIdx < 0) return { v: ownV, today: false };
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
 *  · 무게: 덤벨만 쓰는 종목은 0.5kg 씩 100kg 까지(7.5 · 12.5kg 덤벨도 눈금에 있다),
 *          그 밖(바벨 · 스미스 · 머신 · 케이블 · 원판)은 2.5kg 씩 400kg 까지.
 * 눈금에 없는 값(예: 7kg 원판 머신)은 [숫자로 입력]으로 넣는다 — 굴림자는 그 값을 눈금 사이에 두고 건드리지 않는다.
 */
export function wheelSpec(field: PadField, timed: boolean, eq: readonly string[] | null | undefined): WheelSpec {
  if (field === 'r') return timed ? { step: 5, count: 121, major: 6, mid: 2 } : { step: 1, count: 101, major: 5, mid: 0 };
  const dbOnly = Array.isArray(eq) && eq.length > 0 && eq.every((x) => x === 'db');
  return dbOnly ? { step: 0.5, count: 201, major: 10, mid: 2 } : { step: 2.5, count: 161, major: 4, mid: 2 };
}

/** 값에 가장 가까운 눈금 번호(범위 밖이면 끝 눈금) */
export function wheelIdx(value: number, spec: WheelSpec): number {
  const v = Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(spec.count - 1, Math.round(v / spec.step)));
}

/** 눈금 번호 → 칸에 넣는 글자('62.5' · '12'). 0 번 눈금은 '0' */
export function wheelVal(idx: number, spec: WheelSpec): string {
  const i = Math.max(0, Math.min(spec.count - 1, Math.round(idx)));
  return String(Math.round(i * spec.step * 100) / 100);
}
