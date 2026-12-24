// 화면 둘러보기(12/25 대표: "화면 사용법 다시 보기 누르니까 설정화면 그대로에서 인터페이스가 시작됨 … 각 페이지에 맞는 ui가 뜨고 자동으로 넘어가서
// 알려줘야 함") — 계산(시간 · 글 고르기 · 내리기 · 말풍선 자리)과, 다시 어긋나면 안 되는 코드 모양을 지킨다.
// 시작 화면 3 · 5장(영상이 없던 회색 상자)도 여기서.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUBBLE_GAP, TOUR, lastResort, maskPath, pickView, placeBubble, readMs, scrollFor, type Area, type Box, type TourView } from '../tour';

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

const AREA: Area = { top: 32, bottom: 540 };
const at = (y: number, h: number): Box => ({ x: 16, y, w: 288, h });
/** 내린 다음 화면에 보이는 모양 */
const after = (b: Box, bubble: number, keep?: 'start' | 'end') => {
  const d = scrollFor(b, bubble, AREA, keep);
  return { d, ...placeBubble({ ...b, y: b.y - d }, bubble, AREA) };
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
  for (const bubble of [120, 170, 240]) for (const h of [60, 140, 300, 520]) for (const y of [-200, 0, 40, 200, 420, 1200]) for (const keep of ['start', 'end'] as const) {
    const r = after(at(y, h), bubble, keep);
    const why = JSON.stringify({ bubble, h, y, keep, r });
    assert.ok(r.top >= AREA.top && r.top + bubble <= AREA.bottom + 0.5, why);
    if (!r.hole) continue;
    assert.ok(r.hole.y >= AREA.top && r.hole.y + r.hole.h <= AREA.bottom + 0.5, why);
    assert.ok(r.hole.y + r.hole.h <= r.top || r.top + bubble <= r.hole.y, why);
  }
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
  assert.match(layout, /if \(st\.session \|\| st\.summary \|\| useGuideStore\.getState\(\)\.tour\) return false;/);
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
  for (const v of views) if (v.mark) assert.ok(SCREENS.includes(`'${v.mark}'`), v.mark);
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
      if (name === '김치찌개, 계란 2개') continue; // 버튼이 아니라 적는 예
      n += 1;
      assert.ok(where[name], `${text} → ${name}`);
      assert.ok(where[name].includes(`'${name}'`) || where[name].includes(`>${name}<`), name);
      for (const d of dict) assert.ok(d[text].includes(d[name]), `${d[text]} ← ${d[name]}`);
    }
  }
  assert.ok(n >= 5);
});

test('탭 수는 화면에서 센다 — 관리자 계정은 여섯 개라 글에 못 박지 않는다', () => {
  assert.match(TOUR[0].views[0].title, /\{n\}개/);
  assert.match(read('src/components/AppTour.tsx'), /k\.startsWith\('tab-'\)/);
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
