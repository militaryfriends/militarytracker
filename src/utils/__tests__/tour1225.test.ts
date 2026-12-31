// 화면 둘러보기(12/25 대표: "화면 사용법 다시 보기 누르니까 설정화면 그대로에서 인터페이스가 시작됨 … 각 페이지에 맞는 ui가 뜨고 자동으로 넘어가서
// 알려줘야 함") — 계산(시간 · 글 고르기 · 내리기 · 말풍선 자리)과, 다시 어긋나면 안 되는 코드 모양을 지킨다.
// 시작 화면 3 · 5장(영상이 없던 회색 상자)도 여기서.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anyPopup, popupUp } from '../../stores/popupStore';
import { spotBook } from '../spotBook';
import { BUBBLE_GAP, TOUR, frame, lastResort, maskPath, pickView, placeBubble, readMs, scrollFor, tourEnds, type Area, type Box, type TourView } from '../tour';
import { phaseNutrition } from '../projection';

const read = (p: string) => readFileSync(p, 'utf8');
const pick = (i: number, ...marks: string[]) => pickView(TOUR[i], (m) => marks.includes(m));
const texts = (v: TourView) => [v.title, v.body, ...(v.bodyManual ? [v.bodyManual] : [])];
const views = TOUR.flatMap((s) => s.views);

test('순서: 오늘에서 시작해 탭을 다 돌고 오늘로 돌아온다', () => {
  assert.deepEqual(TOUR.map((s) => s.tab), ['home', 'plan', 'coach', 'diet', 'my', 'my', 'home']);
});

test('글 고르기: 그 화면에 그려진 자리로 고른다', () => {
  assert.equal(pick(1, 'plan-days')?.title, '날마다 할 운동을 미리 짜 뒀어요');
  assert.equal(pick(1, 'plan-empty')?.title, '여기서 루틴을 골라요');
  assert.equal(pick(2, 'coach-ask')?.title, '궁금하면 코치에게 물어보세요');
  // 코치가 잠긴 요금제 — 물어보라고 하지 않는다
  const lock = pick(2, 'coach-lock');
  assert.match(lock?.title ?? '', /구독하면/);
  assert.equal(lock?.iconOnly, true);
  // 몸을 아직 계산하지 않았으면 없는 '내 몸 맞추기'를 누르라고 하지 않고, 체중이 몸을 바꾼다고도 하지 않는다
  assert.match(pick(4, 'my-calc', 'my-weight')?.body ?? '', /'내 몸 계산하기'/);
  assert.match(pick(5, 'my-calc', 'my-weight')?.body ?? '', /모아서/);
  assert.match(pick(4, 'my-body', 'my-weight')?.body ?? '', /'내 몸 맞추기'/);
  assert.match(pick(5, 'my-body', 'my-weight')?.body ?? '', /바로 바뀌어요/);
  // 사진 읽기는 맥스만 — 맥스가 아니면 카메라를 누르라고 하지 않고, 어느 요금제든 밖에서 먹은 것을 적는 법은 말한다
  const [free, max] = [pick(3, 'diet-log'), pick(3, 'diet-log', 'diet-photo')];
  assert.match(free?.body ?? '', /MAX 요금제는 사진만 찍어도 계산해요/);
  assert.doesNotMatch(free?.body ?? '', /카메라/);
  assert.match(max?.body ?? '', /카메라로 찍으면 칼로리를 바로 계산해요/);
  assert.doesNotMatch(max?.body ?? '', /MAX/);
  for (const v of [free, max]) assert.match(v?.body ?? '', /^밖에서 먹은 것도 '빅맥 세트'처럼 적어요\./);
  // 오늘 운동을 마친 날은 버튼이 '시작'이 아니다
  assert.match(pick(6, 'home-today')?.body ?? '', /'시작'/);
  assert.match(pick(6, 'home-done')?.body ?? '', /'다음 운동'/);
  assert.match(pick(6, 'home-empty')?.body ?? '', /'루틴 선택하기'/);
});

test('자리가 끝까지 안 나오면: 식단만 탭 아이콘으로 말하고 나머지는 건너뛴다', () => {
  TOUR.forEach((s, i) => assert.equal(pick(i), null, `${i}`));
  assert.deepEqual(TOUR.map((s) => !!lastResort(s)), [false, false, false, true, false, false, false]);
});

test('읽는 시간: 4.5 ~ 9초, 긴 글일수록 길고 알파벳은 덜 센다', () => {
  assert.equal(readMs(''), 4500);
  assert.equal(readMs('가'.repeat(50)), 6000);
  assert.equal(readMs('가'.repeat(300)), 9000);
  assert.ok(readMs('a'.repeat(50)) < readMs('가'.repeat(50)));
  for (const v of views) for (const b of texts(v).slice(1)) {
    const ms = readMs(`${v.title} ${b}`);
    assert.ok(ms >= 4500 && ms <= 9000, v.title);
  }
});

const AREA: Area = { top: 32, page: 32, bottom: 540 };
const at = (y: number, h: number): Box => ({ x: 16, y, w: 288, h });
/** 내린 다음 화면에 보이는 모양 */
const after = (b: Box, bubble: number, keep?: 'start' | 'end', area = AREA) => {
  const d = scrollFor(b, bubble, area, { keep });
  return { d, ...placeBubble({ ...b, y: b.y - d }, bubble, area, { keep }) };
};

test('내리기: 이미 다 보이면 안 움직인다', () => {
  assert.equal(scrollFor(at(100, 120), 160, AREA), 0);
  // 아래에는 안 들어가도 위에 들어가면 그대로
  assert.equal(scrollFor(at(400, 120), 160, AREA), 0);
});

test('내리기: 화면 아래에 있던 대상은 말풍선까지 보이게 올라온다', () => {
  const r = after(at(900, 200), 160);
  assert.equal(r.hole?.h, 200);
  assert.equal(r.top, (r.hole?.y ?? 0) + 200 + BUBBLE_GAP);
  assert.equal(r.top + 160, AREA.bottom);
});

test('내리기: 화면보다 긴 대상 — 위를 남길지 끝(버튼)을 남길지', () => {
  const top = after(at(300, 460), 160, 'start');
  assert.equal(top.hole?.y, AREA.top);
  const end = after(at(300, 460), 160, 'end');
  // 끝이 말풍선 바로 위에 다 보인다
  assert.equal((end.hole?.y ?? 0) + (end.hole?.h ?? 0) + BUBBLE_GAP, end.top);
  assert.ok(end.d > top.d);
});

test('말풍선: 어떤 크기 · 자리에서도 보이는 범위 안에 있고, 밝힌 곳을 덮지 않는다', () => {
  for (const page of [32, 96]) for (const bubble of [120, 170, 240]) for (const h of [60, 140, 300, 520]) for (const y of [-200, 0, 40, 200, 420, 1200]) for (const keep of ['start', 'end'] as const) {
    const r = after(at(y, h), bubble, keep, { ...AREA, page });
    const why = JSON.stringify({ page, bubble, h, y, keep, r });
    assert.ok(r.top >= AREA.top && r.top + bubble <= AREA.bottom + 0.5, why);
    if (!r.hole) continue;
    assert.ok(r.hole.y >= page && r.hole.y + r.hole.h <= AREA.bottom + 0.5, why);
    assert.ok(r.hole.y + r.hole.h <= r.top || r.top + bubble <= r.hole.y, why);
  }
});

test('위에 붙은 제목 줄은 밝히지 않는다 — 긴 대상은 제목 줄 아래부터 보인다', () => {
  const area = { ...AREA, page: 96 };
  // 320 폭 마지막 장: '오늘 할 일'이 화면보다 길다. 제목이 제목 줄 밑으로 들어가 가려지고 그 줄이 대신 밝혀졌다
  const r = after(at(300, 460), 160, 'start', area);
  assert.equal(300 - r.d, area.page);
  assert.equal(r.hole?.y, area.page);
  // 이미 제목 줄 밑으로 들어간 대상도 보이는 만큼만
  assert.equal(placeBubble(at(40, 200), 160, area).hole?.y, area.page);
  assert.match(read('src/components/AppTour.tsx'), /page: Math\.max\(top, page \? page\.y \+ 4 : 0\)/);
});

test('내릴 수 없는 화면(코치)에서 자리가 모자라면 끝의 입력 칸을 남기고 말풍선은 위로', () => {
  assert.equal(views.find((v) => v.mark === 'coach-ask')?.keep, 'end');
  const box = at(120, 400);
  const end = placeBubble(box, 200, AREA, { keep: 'end' });
  assert.equal(end.top, AREA.top);
  assert.equal((end.hole?.y ?? 0) + (end.hole?.h ?? 0), 520);
  assert.equal(end.hole?.y, AREA.top + 200 + BUBBLE_GAP);
  // 앞쪽을 남기는 대상은 말풍선이 아래
  assert.equal(placeBubble(box, 200, AREA).hole?.y, 120);
});

test('밝힌 네모는 화면 옆 가장자리에 붙지 않는다', () => {
  assert.deepEqual(frame({ x: 0, y: 470, w: 360, h: 190 }, 6, 360), { x: 8, y: 464, w: 344, h: 202 });
  assert.deepEqual(frame({ x: 16, y: 100, w: 328, h: 60 }, 6, 360), { x: 10, y: 94, w: 340, h: 72 });
});

test('말풍선: 탭 바 · 탭 아이콘만 비출 때는 탭 바 바로 위', () => {
  const bar = placeBubble({ x: 14, y: 552, w: 292, h: 62 }, 160, AREA);
  assert.equal(bar.hole?.h, 62);
  assert.equal(bar.top + 160 + BUBBLE_GAP, 552);
  assert.deepEqual(placeBubble(null, 160, AREA), { top: 380, hole: null });
});

test('막: 구멍마다 둥근 네모 하나', () => {
  const d = maskPath(320, 640, [{ x: 10, y: 20, w: 100, h: 60, r: 18 }, { x: 0, y: 500, w: 40, h: 40, r: 99 }]);
  assert.ok(d.startsWith('M0 0H320V640H0Z'));
  assert.equal((d.match(/M/g) ?? []).length, 3);
  assert.equal((d.match(/A/g) ?? []).length, 8);
  // 모서리는 반지름의 반을 넘지 않는다
  assert.match(d, /A20 20/);
});

// ── 12/25 코드 검수에서 나온 것 ──

test('탭 화면이 두 벌 쌓였을 때: 자리는 벌마다 따로, 위 벌이 사라져도 아래 벌 자리는 남는다', () => {
  const log: string[] = [];
  const book = spotBook<string>((key, on) => log.push(`${on ? '+' : '-'}${key}`));
  assert.equal(book.ref(1, 'tabbar'), book.ref(1, 'tabbar'), '다시 그릴 때마다 새 함수면 자리가 깜빡인다');
  const lower = book.ref(1, 'tabbar')('아래');
  // 위 벌의 화면이 아직 안 그려졌으면 가려진 벌 것을 대신 주지 않는다
  assert.equal(book.get(2, 'tabbar'), undefined);
  const upper = book.ref(2, 'tabbar')('위');
  assert.deepEqual([book.get(1, 'tabbar'), book.get(2, 'tabbar')], ['아래', '위']);
  upper?.();
  assert.deepEqual([book.get(1, 'tabbar'), book.get(2, 'tabbar')], ['아래', undefined]);
  // 새것이 붙은 뒤 옛것이 떨어진다 — 새것은 남는다
  book.ref(1, 'tabbar')('새로');
  lower?.();
  assert.equal(book.get(1, 'tabbar'), '새로');
  assert.deepEqual(log, ['+1/tabbar', '+2/tabbar', '-2/tabbar', '+1/tabbar']);
});

test('탭 화면이 두 벌 쌓였을 때: 보이는 벌의 둘러보기만 시작하고 그린다', () => {
  const tour = read('src/components/AppTour.tsx');
  assert.match(tour, /const mine = useGuideStore\(\(s\) => s\.layer === scope\);/);
  assert.match(tour, /const go = mine && due && ready/);
  assert.match(tour, /return run && mine \? <Tour /);
  const layout = read('app/tabs/_layout.tsx');
  assert.match(layout, /useFocusEffect\(useCallback\(\(\) => \{ setGuideLayer\(scope\); \}, \[scope\]\)\);/);
  const [open, tabs, over, close] = ['<GuideScope.Provider value={scope}>', '</Tabs>', '<AppTour ', '</GuideScope.Provider>'].map((x) => layout.indexOf(x));
  assert.ok(open > 0 && tabs > open && over > tabs && close > over);
});

test('탭 바처럼 화면에 고정된 자리는 내려서 찾지 않고, 어떻게 끝나든 보던 화면은 맨 위로', () => {
  const bar: Box = { x: 14, y: 552, w: 292, h: 62 };
  // 표시가 없으면 내리려 든다 — 탭 바는 안 움직이니 뒤의 오늘 화면만 밀려 있었다
  assert.ok(scrollFor(bar, 160, AREA) > 0);
  assert.equal(scrollFor(bar, 160, AREA, { fixed: true }), 0);
  assert.deepEqual(views.filter((v) => v.fixed).map((v) => v.mark), ['tabbar']);
  assert.match(read('src/components/AppTour.tsx'),
    /const finish = useCallback\(\(done: boolean\) => \{\s*scrollTab\(scope, TOUR\[atRef\.current\.i\]\.tab, 0, true\);\s*endTour\(done\);/);
});

test('저절로 뜨는 창: 겹쳐 떠도 · 두 번 닫혀도 맞게 세고, 떠 있으면 시작하지 않고 시계를 멈춘다', () => {
  assert.equal(anyPopup(), false);
  const [a, b] = [popupUp(), popupUp()];
  a();
  a();
  assert.equal(anyPopup(), true);
  b();
  assert.equal(anyPopup(), false);
  const tour = read('src/components/AppTour.tsx');
  assert.match(tour, /const go = [^;]*&& !popup /);
  assert.match(tour, /hold=\{locked \|\| typing \|\| popup\}/);
  // 생체 로그인 안내 · 대기자 명단은 showAlert — 앱 안 창과 시스템 창 두 길 다 센다. 스토어 새 버전은 직접 그린 창
  assert.match(read('src/components/AlertHost.tsx'), /usePopup\(queue\.length > 0\);/);
  assert.match(read('src/utils/alert.ts'), /const down = popupUp\(\);[\s\S]*Alert\.alert\([^\n]*down\(\);/);
  assert.match(read('src/components/StoreUpdate.native.tsx'), /usePopup\(visible\);/);
});

test('저절로 끝나는 때: 마지막 장의 버튼으로 떠나면 끝난 것, 앞 장에서 다른 화면이 뜨면 멈췄다 이어서', () => {
  const end = { tab: 'home', lit: true, last: true, busy: false } as const;
  assert.equal(tourEnds({ ...end, path: '/tabs/home' }), null);
  assert.equal(tourEnds({ ...end, path: '/routine' }), 'done', "'루틴 선택하기'");
  assert.equal(tourEnds({ ...end, path: '/tabs/home', busy: true }), 'done', "'시작'");
  // 설정에서 '다시 보기'를 누른 직후 — 아직 밝히기 전이라 설정이 위에 있어도 끝이 아니다
  assert.equal(tourEnds({ ...end, lit: false, last: false, path: '/profile/settings' }), null);
  const mid = { tab: 'plan', lit: true, last: false, busy: false } as const;
  assert.equal(tourEnds({ ...mid, path: '/tabs/plan' }), null);
  assert.equal(tourEnds({ ...mid, path: '/meal' }), null);
  assert.equal(tourEnds({ ...mid, path: '/tabs/my' }), 'skip', '알림을 눌러 다른 탭이 열렸다');
  assert.equal(tourEnds({ ...mid, lit: false, path: '/tabs/home' }), null, '옮기는 중');
});

test('단계가 바뀌는 순간: 앞 단계 말풍선을 그리지 않는다 — 자리를 재기 전이라 화면 맨 위에 비쳤다', () => {
  const tour = read('src/components/AppTour.tsx');
  assert.match(tour, /const view = shown\?\.i === at\.i \? shown\.view : null;/);
  assert.match(tour, /setShown\(\{ i: at\.i, view: v \}\);/);
  assert.doesNotMatch(tour, /setView\(/);
});

// ── 코드 모양 ──

test('둘러보기는 Modal 이 아니고, 탭 위 · 운동 화면 아래에 얹힌다', () => {
  const tour = read('src/components/AppTour.tsx');
  const names = /import \{([^}]*)\} from 'react-native';/.exec(tour)?.[1] ?? '';
  assert.ok(names.includes('View'));
  assert.doesNotMatch(names, /Modal/);
  assert.doesNotMatch(tour, /<Modal/);
  const layout = read('app/tabs/_layout.tsx');
  const [tabs, over, player] = ['</Tabs>', '<AppTour ', '<SessionPlayer />'].map((x) => layout.indexOf(x));
  assert.ok(tabs > 0 && over > tabs && player > over);
  // 안드로이드 뒤로 버튼은 둘러보기가 먼저 받는다
  assert.match(layout, /if \(\(st\.session && !sessionDocked\(\)\) \|\| st\.summary \|\| useGuideStore\.getState\(\)\.tour\) return false;/);
});

test("설정 '화면 사용법 다시 보기': 설정을 닫고 오늘 탭에서 처음부터, 알림창 없음", () => {
  const src = read('app/profile/settings.tsx');
  const end = src.indexOf('화면 사용법 다시 보기</Text>');
  const row = src.slice(src.lastIndexOf('<PressableScale', end), end);
  assert.match(row, /startTour\(\);\s*router\.dismissTo\('\/tabs\/home'\);/);
  assert.doesNotMatch(row, /showAlert/);
});

const SCREENS = ['app/tabs/home.tsx', 'app/tabs/plan.tsx', 'app/tabs/coach.tsx', 'app/tabs/my.tsx', 'src/components/TabBar.tsx',
  'src/components/body/MyBodyCard.tsx', 'src/components/meal/MealLog.tsx'].map(read).join('\n');

test('비출 자리는 전부 화면에 달려 있다', () => {
  for (const v of views) for (const m of [v.mark, v.unless]) if (m) assert.ok(SCREENS.includes(`'${m}'`), m);
  // 사진 글을 고르는 자리는 맥스일 때만 달린다
  assert.match(read('src/components/meal/MealLog.tsx'), /ref=\{canPhoto \? guideSpot\('diet-photo'\) : undefined\}/);
  for (const tab of ['home', 'diet', 'my']) assert.match(read(`app/tabs/${tab}.tsx`), new RegExp(`useGuideScroll\\('${tab}', scrollRef\\)`));
});

test('글이 따옴표로 부르는 버튼은 화면 글자 그대로 있고, 외국어판도 그 언어의 버튼 이름으로 부른다', () => {
  const where: Record<string, string> = {
    다음: read('src/components/AppTour.tsx'),
    '내 몸 맞추기': read('src/components/body/MyBodyCard.tsx'),
    '내 몸 계산하기': read('src/components/body/MyBodyCard.tsx'),
    시작: read('app/tabs/home.tsx'),
    '다음 운동': read('app/tabs/home.tsx'),
    '루틴 선택하기': read('app/tabs/home.tsx'),
  };
  const dict = (['en', 'ja', 'zh'] as const).map((l) => JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>);
  let n = 0;
  for (const text of views.flatMap(texts)) {
    for (const d of dict) assert.ok(d[text], text);
    for (const [, name] of text.matchAll(/'([^']+)'/g)) {
      if (name === '빅맥 세트') continue; // 버튼이 아니라 적는 예 — 글 계산이 정말 찾는지는 dietText 쪽 시험이 본다
      n += 1;
      assert.ok(where[name], `${text} → ${name}`);
      assert.ok(where[name].includes(`'${name}'`) || where[name].includes(`>${name}<`), name);
      for (const d of dict) assert.ok(d[text].includes(d[name]), `${d[text]} ← ${d[name]}`);
    }
  }
  assert.ok(n >= 5);
});

test('운동 끝낸 날의 오늘 화면: 좁은 폰에서 이름 자리가 모자라면 다음 운동 버튼이 아랫줄로 간다', () => {
  const src = read('app/tabs/home.tsx');
  assert.match(src, /style=\{\[s\.mainRow, workoutDone && s\.mainRowDone\]\}/);
  assert.match(src, /mainRowDone: \{ flexWrap: 'wrap' \}/);
  assert.match(src, /mainTxtDone: \{ flexGrow: 1000, flexShrink: 1, flexBasis: 84, minWidth: 0 \}/);
});

test('탭 수는 화면에서 센다 — 관리자 계정은 여섯 개라 글에 못 박지 않는다', () => {
  assert.match(TOUR[0].views[0].title, /\{n\}개/);
  assert.match(read('src/components/AppTour.tsx'), /k\.startsWith\(spotKey\(scope, 'tab-'\)\)/);
});

test('시작 화면: 3장은 진짜 벤치프레스 영상, 5장은 글로 적기 — 빈 상자에 그림만 둔 장이 없다', () => {
  const src = read('app/welcome.tsx');
  assert.match(src, /<ExerciseMedia exId="bench" autoPlay=\{!reduce\} dim=\{0\}/);
  const items = (JSON.parse(read('src/data/mediaManifest.json')) as { items: Record<string, { video?: unknown }> }).items;
  assert.ok(items.bench?.video, '벤치프레스 영상이 목록에 없다');
  assert.doesNotMatch(src, /name="play"|camera-outline/);
  // 서버 식품표가 돌려준 값(12/25) — 합계는 여기서 더해 그린다
  assert.match(src, /\{ name: '김치찌개', kcal: 240, p: 18 \}, \{ name: '계란 2개', kcal: 145, p: 14 \}/);
});

test('시작 화면: 그림은 글 아래에 실제로 남은 높이를 재서 그린다 — 320 폭 영어 · 일본어에서 설명 글을 덮었다', () => {
  const src = read('app/welcome.tsx');
  assert.match(src, /<ArtBox>\{\(h\) => \(beside\(i, page, slides\.length\) \? sl\.art\(artW, h\) : null\)\}<\/ArtBox>/);
  assert.doesNotMatch(src, /pagerH - \d/);
  // 웹: 미리 그린 HTML(390)과 같은 폭으로 이어 붙은 뒤 진짜 폭으로 바꾼다 — 안 그러면 390 폭이 남아 그림이 오른쪽으로 밀린다
  assert.match(src, /const W = Math\.min\(\(joined && winW\) \|\| 390, 520\);/);
  // 맨 아래 두 글자 버튼은 긴 언어에서도 화면 안에서 줄을 바꾼다
  assert.match(src, /linkBtn: \{[^}]*flexShrink: 1/);
});

test('시작 화면: 끝 장과 첫 장도 이웃이다 — 처음으로 돌아갈 때 끝 장의 카드가 먼저 사라지지 않게', () => {
  const src = read('app/welcome.tsx');
  assert.match(src, /return Math\.min\(d, total - d\) <= 1;/);
  // 1장 사진의 발 위에 점 · 안내 칩이 겹치지 않게 아래를 바탕으로 푼다. 머리가 설명 글에 닿는 폰에서는 닿는 만큼 내린다
  assert.match(src, /top: pagerEnd - fadeH/);
  assert.match(src, /translateY: down \* p/);
});

test('시작 화면 2장: 예시 숫자는 앱의 계산식이 내는 값 그대로 — 손으로 적지 않는다', () => {
  const src = read('app/welcome.tsx');
  assert.match(src, /const EX_N = phaseNutrition\('cut', EX\);/);
  assert.doesNotMatch(src, /s\.big\}>\d/); // 큰 숫자를 글자로 박아 두지 않는다
  const ex = { sex: 'male', age: 30, heightCm: 175, weightKg: 72.4, days: 4, level: 2 } as const;
  const n = phaseNutrition('cut', ex);
  // 화면에 나란히 나오는 셋이 서로 맞는다: 유지 − 감량 조정 = 하루 목표, 단백질 = 체중 × 2g
  assert.deepEqual([n.tdee, n.kcal, n.proteinG], [2593, 2190, 145]);
  assert.equal((((n.tdee - n.kcal) * 7) / 7700).toFixed(1), '0.4');
  assert.equal(Math.round(ex.weightKg * 2), n.proteinG);
  assert.match(src, /v: '72\.4kg'/); // 6장(건강 앱)과 같은 사람
});

test('좁은 폰: 몸 배지는 머리를 안 가리고, 운동 끝 숫자는 단위를 작게 써서 한 줄이다', () => {
  const av = read('src/components/body/AvatarView.tsx');
  assert.match(av, /const badgeX = Math\.max\(-18, Math\.min\(0, Math\.round\(width \* 0\.42 - badgeW\)\)\);/);
  assert.match(av, /\{ left: badgeX \}/);
  const sum = read('src/components/SessionSummary.tsx');
  assert.match(sum, /style=\{s\.statVal\} numberOfLines=\{1\} adjustsFontSizeToFit/);
  assert.match(sum, /style=\{s\.statPart\}/);
  // 막대 위 숫자 두 줄(이번 주 · 지난주와 차이)이 카드 밖으로 나가던 것 — 줄 높이를 못 박지 않는다
  assert.doesNotMatch(read('app/tabs/my.tsx'), /barsRow: \{[^}]*height:/);
  assert.match(read('src/components/body/NextBody.tsx'), /width < 290 \? line\.replace\(' · ', '\\n'\) : line/);
});
