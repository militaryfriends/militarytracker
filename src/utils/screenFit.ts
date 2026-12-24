/**
 * 화면 폭에 맞춘 배치 값(12/24 폰 규격 점검 — 320 · 344(폴드 커버) · 360 · 411 · 690(폴드 펼침)).
 * 화면 파일(RN)은 테스트에서 못 불러와서, 숫자를 정하는 곳만 여기 둔다.
 * 폭 · 높이는 src/ui/screenSize.ts 의 useScreenSize 값을 넣는다(PC 웹에서는 폰 틀 크기 — 창 크기를 넣으면 틀 안에서 네 칸으로 쪼개진다).
 */

/** 넓은 화면(폴드 펼침 · 태블릿) 기준 폭 */
export const WIDE = 600;
/** 양옆 여백(18 + 18) · 칸 사이 */
const PAD = 36;
const GAP = 10;

/**
 * 가이드 전체 목록 — 칸 수와 한 칸의 폭(%).
 * 전에는 48.5% 두 칸 고정: 안쪽 폭 334dp 아래(360 폰까지)에서는 두 칸 + 사이 10 이 넘쳐 한 줄에 하나씩 떨어졌고,
 * 폴드 펼침에서는 포스터 하나가 화면을 다 채워 한 화면에 2편만 보였다.
 * basis 로 줄을 나누고(작게) grow 로 남는 폭을 나눠 가지며, max 로 마지막 줄의 외톨이가 늘어나지 않게 막는다.
 */
export function guideGrid(width: number): { cols: number; basis: number; max: number } {
  const cols = width >= WIDE ? 4 : width >= 480 ? 3 : 2;
  return { cols, basis: 100 / cols - 5, max: 100 / cols - 1.5 };
}

/**
 * 종목 화면 맨 위 영상의 폭 — 보통 폰은 폭을 꽉 채운다(정사각).
 * 넓은 화면에서는 정사각 영상이 첫 화면을 다 차지해 세트 · 횟수가 안 보였다 → 화면 높이의 반까지만, 가운데에.
 */
export function heroWidth(width: number, height: number): number {
  return width >= WIDE ? Math.min(width, Math.round(height * 0.5)) : width;
}

/**
 * 목표 고르기의 카드 한 장 폭 — 보통 폰은 두 칸(520 까지만 커진다).
 * 넓은 화면은 4장을 한 줄에: 두 칸으로 묶어 두면 오른쪽 반이 비고 뒤의 두 목표가 화면 아래로 내려갔다.
 */
export function goalCardWidth(width: number): number {
  return width >= WIDE ? Math.floor((width - PAD - GAP * 3) / 4) : Math.floor((Math.min(width, 520) - PAD - GAP) / 2);
}
