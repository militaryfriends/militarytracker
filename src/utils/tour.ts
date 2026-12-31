/**
 * 화면 둘러보기(12/25) — 단계 · 글 · 시간 · 자리 계산만. 그리는 곳은 src/components/AppTour.tsx,
 * 비출 자리는 화면이 guideSpot('id') 로 달아 둔다(useGuideSpots, src/stores/guideStore.ts). RN 을 가져오지 않아 단위 테스트가 돈다.
 *
 * 12/25 대표: "3개만으로 부족할 수도 있음. 각 페이지에 맞는 ui가 뜨고 자동으로 넘어가서 알려줘야 함" — 탭을 하나씩 옮겨 가며
 * 그 화면의 핵심 하나만 밝힌다. 말은 두 줄(무엇 · 어떻게)뿐.
 *
 * 글 규칙: 지금 그 화면에 보이는 것만 말한다. 플랜 없음 · 코치 잠김 · 몸을 아직 계산 안 함 같은 상태는 글이 다르다 —
 * 상태를 따로 계산하지 않고 '그 상태에서만 그려지는 자리(mark)가 있는가'로 고른다. 그래서 화면과 글이 어긋나지 않는다.
 * 따옴표로 부르는 이름은 그 화면의 버튼 글자 그대로(src/utils/__tests__/tour1225.test.ts 가 지킨다).
 */
import { BUST, THUMB, type CoachPose } from './tourCoach';

export interface Box { x: number; y: number; w: number; h: number }
/**
 * 말풍선 · 대상이 놓일 수 있는 세로 범위(위 안전 영역 ~ 탭 바 위).
 * page = 대상이 보이기 시작하는 곳 — 위에 붙어 있는 제목 줄 아래. 말풍선은 제목 줄을 덮어도 되지만, 대상이 그 밑으로 들어가면 제목 줄이 밝혀진다.
 */
export interface Area { top: number; page: number; bottom: number }

export type TourTab = 'home' | 'plan' | 'coach' | 'diet' | 'my';

export interface TourView {
  /** 이 자리가 화면에 있으면 이 글을 쓴다. null = 기다려도 아무 자리가 안 나왔을 때(탭 아이콘만 비춘다) */
  mark: string | null;
  /** 이 자리도 같이 있으면 이 글은 쓰지 않는다 */
  unless?: string;
  /** 자리 대신 탭 아이콘만 비춘다 */
  iconOnly?: boolean;
  /** 화면에 고정된 자리(탭 바) — 화면을 내려서 찾지 않는다 */
  fixed?: boolean;
  title: string;
  body: string;
  /** 저절로 넘어가지 않을 때(이전을 눌렀다 · 동작 줄이기 · 화면 읽어 주기)의 글 */
  bodyManual?: string;
  /** 말풍선과 같이 다 안 들어갈 때 남길 쪽 — 끝에 있는 버튼 · 입력 칸을 말할 때는 'end' */
  keep?: 'start' | 'end';
  /** 구멍의 모서리 · 바깥 여백 — 대상 카드에 맞춘다 */
  radius?: number;
  pad?: number;
  /** 말풍선 위에 서는 2D 코치의 몸짓(src/utils/tourCoach.ts). 이 단계는 말풍선을 밝힌 곳 위에 둔다 — 아래에 두면 코치가 밝힌 곳을 가려 설 수 없다 */
  coach?: CoachPose;
}

export interface TourStep { tab: TourTab; views: readonly TourView[] }

export const TOUR: readonly TourStep[] = [
  {
    tab: 'home',
    views: [{
      mark: 'tabbar', fixed: true, radius: 31, pad: 0, coach: 'finger',
      title: '메뉴는 아래 {n}개가 전부예요',
      body: '하나씩 보여 드릴게요. 가만히 있으면 저절로 넘어가요.',
      bodyManual: "'다음'을 누르면 하나씩 보여 드려요.",
    }],
  },
  {
    tab: 'plan',
    views: [
      { mark: 'plan-days', radius: 18, pad: 6, title: '날마다 할 운동을 미리 짜 뒀어요', body: '번호를 누르면 그날 운동이 나와요. 순서와 종목도 바꿀 수 있어요.' },
      { mark: 'plan-empty', radius: 22, pad: 0, title: '여기서 루틴을 골라요', body: '고르고 나면 날마다 할 운동이 번호로 나와요.' },
    ],
  },
  {
    tab: 'coach',
    views: [
      { mark: 'coach-ask', keep: 'end', radius: 22, pad: 6, coach: 'nod', title: '궁금하면 코치에게 물어보세요', body: '내 운동 · 체중 기록을 읽고 답해요.' },
      { mark: 'coach-lock', iconOnly: true, title: '코치는 구독하면 쓸 수 있어요', body: '내 운동 · 체중 기록을 읽고 답해 주는 AI 코치예요.' },
    ],
  },
  {
    tab: 'diet',
    views: [
      // 사진 읽기는 맥스만 된다 — 'diet-photo' 는 맥스일 때만 달린다(MealLog). 맥스에게는 '찍으면 바로 계산'을, 나머지에게는 그것이 맥스 요금제의 것임을 말한다(12/26 대표). 집밥 예시는 적는 칸에 이미 보인다(예: 김치찌개, 계란 2개).
      // 두 문장 사이에서 줄을 바꾼다 — 360 폭에서 둘째 문장의 첫 낱말만 윗줄 끝에 걸렸다
      { mark: 'diet-log', unless: 'diet-photo', radius: 22, pad: 0, title: '먹은 걸 글로 적으면 칼로리를 계산해요', body: "밖에서 먹은 것도 '빅맥 세트'처럼 적어요.\nMAX 요금제는 사진만 찍어도 계산해요." },
      { mark: 'diet-log', radius: 22, pad: 0, title: '먹은 걸 글로 적으면 칼로리를 계산해요', body: "밖에서 먹은 것도 '빅맥 세트'처럼 적어요.\n카메라로 찍으면 칼로리를 바로 계산해요." },
      { mark: null, title: '식단은 여기서 적고 봐요', body: '내 정보를 넣으면 하루에 먹을 칼로리를 계산해요.' },
    ],
  },
  {
    tab: 'my',
    views: [
      { mark: 'my-body', keep: 'end', radius: 22, pad: 0, title: '내 몸을 3D로 볼 수 있어요', body: "실제와 다르면 '내 몸 맞추기'를 눌러 고쳐요." },
      { mark: 'my-calc', radius: 22, pad: 0, title: '내 몸을 3D로 볼 수 있어요', body: "'내 몸 계산하기'를 누르면 키 · 체중 · 허리로 만들어 드려요." },
    ],
  },
  {
    tab: 'my',
    views: [
      { mark: 'my-weight', unless: 'my-calc', keep: 'end', radius: 22, pad: 0, title: '일주일에 한 번, 체중만 적어 주세요', body: '적을 때마다 지금 몸이 바로 바뀌어요.' },
      { mark: 'my-weight', keep: 'end', radius: 22, pad: 0, title: '일주일에 한 번, 체중만 적어 주세요', body: '적은 체중은 여기에 모아서 보여 드려요.' },
    ],
  },
  {
    tab: 'home',
    views: [
      { mark: 'home-today', radius: 28, pad: 0, coach: 'thumb', title: '이제 여기서 시작하면 돼요', body: "'시작'을 누르면 자세 영상과 함께 세트를 하나씩 안내해요." },
      { mark: 'home-done', radius: 28, pad: 0, coach: 'thumb', title: '오늘 할 일은 늘 여기에 있어요', body: "'다음 운동'을 누르면 다음 차례를 미리 할 수 있어요." },
      { mark: 'home-empty', radius: 22, pad: 0, coach: 'thumb', title: '루틴을 고르면 시작할 수 있어요', body: "'루틴 선택하기'를 누르면 바로 고를 수 있어요." },
    ],
  },
];

/** 지금 화면에 있는 자리로 글을 고른다. 아직 아무 자리도 없으면 null(더 기다린다) */
export function pickView(step: TourStep, has: (mark: string) => boolean): TourView | null {
  return step.views.find((v) => v.mark !== null && has(v.mark) && !(v.unless && has(v.unless))) ?? null;
}

/** 기다려도 자리가 안 나왔을 때 쓸 글 — 없으면 그 단계는 건너뛴다 */
export function lastResort(step: TourStep): TourView | null {
  return step.views.find((v) => v.mark === null) ?? null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 읽는 시간(ms) — 2.5초 + 글자마다 70ms, 4.5 ~ 9초. 알파벳은 한글보다 빨리 읽혀 0.6 글자로 센다 */
export function readMs(text: string): number {
  let units = 0;
  for (const ch of text) units += (ch.codePointAt(0) ?? 0) > 0x2e7f || ch === ' ' ? 1 : 0.6;
  return Math.round(clamp(2500 + 70 * units, 4500, 9000));
}

/**
 * 저절로 끝나야 하는 때 — null 이면 계속, 'done' 이면 끝까지 본 것으로 친다.
 *  · 운동 화면 · 결과가 떴다, 밝힌 뒤에 다른 탭이 열렸다(알림을 눌렀다)
 *  · 마지막 장에서 밝힌 버튼을 눌러 다른 화면으로 떠났다('루틴 선택하기' · 종목 사진) — 돌아왔을 때 옛 말풍선이 남아 있으면 안 된다
 * 앞 장에서 다른 화면이 위에 뜬 것은 끝이 아니다 — 멈췄다가 돌아오면 이어서.
 */
export function tourEnds(s: { path: string; tab: TourTab; lit: boolean; last: boolean; busy: boolean }): 'done' | 'skip' | null {
  const here = s.path === `/tabs/${s.tab}`;
  const gone = s.lit && !here && (s.last || onTabs(s.path));
  if (!s.busy && !gone) return null;
  return s.last ? 'done' : 'skip';
}

/** 탭 화면이 맨 위에 있다 */
export const onTabs = (path: string): boolean => path.startsWith('/tabs/');

/** 대상과 말풍선 사이 */
export const BUBBLE_GAP = 12;
/** 밝힌 네모가 화면 옆 가장자리에서 떨어지는 만큼 */
const EDGE = 8;
/** 이보다 조금 보이는 대상은 비추지 않는다 */
const MIN_HOLE = 48;
/** 엄지까지 세우느라 대상의 아래 끝을 잘라도 되는 만큼 — '오늘 할 일' 카드의 아래 여백이라 글은 안 잘린다 */
const TRIM = 16;
/** 대상이 길어 다 못 보여도 이만큼은 보인다 — '오늘 할 일' 제목부터 '시작' 버튼까지(버튼 아래 끝이 115 ~ 171) */
const LIT_MIN = 200;

/**
 * 코치가 서는 단계에서 대상의 윗변이 올 자리 — 그 위에 말풍선, 그 위에 코치. 엄지까지 설 자리를 먼저 찾고, 그러느라 대상이 잘리면 머리와 어깨만.
 * 화면은 위로만 밀 수 있으니 지금 자리보다 아래로는 못 간다. 자리가 안 나면 null — 코치 없이 여느 단계처럼 둔다.
 */
function underCoach(box: Box, bubbleH: number, area: Area, coach?: CoachPose): number | null {
  if (!coach) return null;
  for (const [room, cut] of coach === 'thumb' ? [[THUMB, TRIM], [BUST, box.h - LIT_MIN]] : [[BUST, box.h - LIT_MIN]]) {
    const y = area.top + room + bubbleH + BUBBLE_GAP;
    if (y <= box.y && y + box.h - area.bottom <= Math.max(0, cut)) return Math.max(y, Math.min(box.y, area.bottom - box.h));
  }
  return null;
}

/**
 * 대상과 말풍선이 같이 보이려면 얼마나 더 내려야 하는가(지금 자리 기준, 0 이상).
 * 화면보다 긴 대상은 keep 쪽을 남긴다 — 'start' 면 위쪽이 화면 밖으로 나가지 않는 만큼만 내린다.
 * 고정된 자리(탭 바)는 내려도 안 움직인다 — 내리면 뒤 화면만 밀려 있게 된다.
 */
export function scrollFor(box: Box, bubbleH: number, area: Area, { keep, fixed, coach }: Pick<TourView, 'keep' | 'fixed' | 'coach'> = {}): number {
  if (fixed) return 0;
  const y = underCoach(box, bubbleH, area, coach);
  // 반올림하면 코치 자리가 모자랄 수 있다 — 버린다
  if (y !== null) return Math.floor(box.y - y);
  const inView = box.y >= area.page && box.y + box.h <= area.bottom;
  const under = box.y + box.h + BUBBLE_GAP + bubbleH <= area.bottom;
  const over = box.y - BUBBLE_GAP - bubbleH >= area.top;
  if (inView && (under || over)) return 0;
  const need = box.y + box.h + BUBBLE_GAP + bubbleH - area.bottom;
  const room = box.y - area.page;
  return Math.max(0, Math.round(keep === 'end' ? need : Math.min(need, room)));
}

/** 밝힐 네모 — 바깥 여백을 두고, 화면 폭을 꽉 채우는 자리(코치 입력 칸)는 가장자리에서 조금 떼어 테두리가 다 보이게 */
export function frame(b: Box, pad: number, screenW: number): Box {
  const x = Math.max(EDGE, b.x - pad);
  return { x, y: b.y - pad, w: Math.min(screenW - EDGE, b.x + b.w + pad) - x, h: b.h + pad * 2 };
}

/**
 * 말풍선 자리와 실제로 밝힐 구멍 — 대상 아래에 두고, 안 들어가면 위. 둘 다 안 되면 남길 쪽(keep)의 반대편에 두고 대상을 그만큼만 밝힌다.
 * 대상이 없으면(탭 아이콘만) 탭 바 바로 위. 탭 바 자체(area 아래)를 비출 때는 그 위. 코치가 서는 단계는 코치까지 들어가면 위가 먼저.
 */
export function placeBubble(box: Box | null, bubbleH: number, area: Area, { keep, coach }: Pick<TourView, 'keep' | 'coach'> = {}): { top: number; hole: Box | null } {
  const low = Math.max(area.top, area.bottom - bubbleH);
  if (!box) return { top: low, hole: null };
  if (box.y >= area.bottom) return { top: Math.max(area.top, box.y - BUBBLE_GAP - bubbleH), hole: box };
  const y0 = Math.max(box.y, area.page);
  const y1 = Math.min(box.y + box.h, area.bottom);
  if (y1 - y0 < MIN_HOLE && box.h >= MIN_HOLE) return { top: low, hole: null };
  const hole = { ...box, y: y0, h: Math.max(0, y1 - y0) };
  const over = y0 - BUBBLE_GAP - bubbleH;
  if (coach && over - area.top >= BUST && y1 - y0 >= Math.min(box.h, LIT_MIN)) return { top: over, hole };
  // 1 은 화면을 내릴 때 반올림한 만큼 — 그 차이로 말풍선이 반대쪽으로 튀지 않게
  if (y1 + BUBBLE_GAP + bubbleH <= area.bottom + 1) return { top: Math.min(low, y1 + BUBBLE_GAP), hole };
  if (over >= area.top - 1) return { top: Math.max(area.top, over), hole };
  if (keep === 'end') {
    const from = area.top + bubbleH + BUBBLE_GAP;
    return { top: area.top, hole: y1 - from >= MIN_HOLE ? { ...hole, y: from, h: y1 - from } : null };
  }
  const cut = low - BUBBLE_GAP;
  return { top: low, hole: cut - y0 >= MIN_HOLE ? { ...hole, h: cut - y0 } : null };
}

/** 어두운 막의 모양 — 화면 전체에서 둥근 네모 구멍을 뺀다(SVG path, fillRule evenodd) */
export function maskPath(w: number, h: number, holes: readonly (Box & { r: number })[]): string {
  const n = (v: number) => Math.round(v * 10) / 10;
  let d = `M0 0H${n(w)}V${n(h)}H0Z`;
  for (const b of holes) {
    const r = Math.max(0, Math.min(b.r, b.w / 2, b.h / 2));
    const a = `A${n(r)} ${n(r)} 0 0 1`;
    d += `M${n(b.x + r)} ${n(b.y)}H${n(b.x + b.w - r)}${a} ${n(b.x + b.w)} ${n(b.y + r)}V${n(b.y + b.h - r)}${a} ${n(b.x + b.w - r)} ${n(b.y + b.h)}`
      + `H${n(b.x + r)}${a} ${n(b.x)} ${n(b.y + b.h - r)}V${n(b.y + r)}${a} ${n(b.x + r)} ${n(b.y)}Z`;
  }
  return d;
}
