// 12/24 대표: "실제 몸과 다르다면 '맞추기' 버튼을 통해 바꿔보세요 하는데 맞추기 버튼이 찾기 어려워 이런 것들 다 잡고 수정".
// 글(말풍선 · 오류 안내 · 코치 답)이 가리키는 이름이 화면에 그 글자 그대로, 버튼으로 있는지 지킨다.
// RN 화면은 여기서 못 돌리므로 원문에서 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { route } from '../../../functions/src/coach/intent';

const read = (p: string) => readFileSync(p, 'utf8');
const my = read('app/tabs/my.tsx');
const card = read('src/components/body/MyBodyCard.tsx');
const plan = read('app/tabs/plan.tsx');
const prompt = read('functions/src/coach/prompt.ts');

test("내 몸 탭: 말풍선이 가리키는 '내 몸 맞추기'가 그 글자 그대로 버튼으로 있다", () => {
  assert.match(my, /아래 '내 몸 맞추기'를 눌러 고쳐요/);
  // 같은 말 두 번 금지 — 돌려 보라는 말은 몸 아래 한 줄('좌우로 밀어 돌려 보세요')만
  assert.doesNotMatch(/<ScreenTip k="my" text="([^"]*)"/.exec(my)?.[1] ?? '돌려', /돌려/);
  assert.match(card, /좌우로 밀어 돌려 보세요/);
  // 버튼 글자 — 말풍선이 부르는 이름과 한 글자도 다르지 않게
  assert.match(card, /<Text style=\{s\.fitTxt\}>내 몸 맞추기<\/Text>/);
  // 회색 밑줄 글자가 아니라 테두리 · 바탕 · 40dp 높이가 있는 버튼
  const btn = /fitBtn: \{([\s\S]*?)\},\n/.exec(card)?.[1] ?? '';
  assert.match(btn, /borderWidth: 1/);
  assert.match(btn, /backgroundColor/);
  assert.match(btn, /minHeight: 4\d/);
  const txt = /fitTxt: \{([^}]*)\}/.exec(card)?.[1] ?? '';
  assert.doesNotMatch(txt, /underline/);
  assert.match(txt, /colors\.ink/);
});

test('안내 글이 부르는 버튼 이름이 그 화면에 있다', () => {
  // 운동 탭 맨 아래 '루틴 바꾸기'
  for (const p of ['app/profile/edit.tsx', 'app/project/start.tsx']) assert.match(read(p), /'루틴 바꾸기'에서/, p);
  assert.match(plan, /<Text style=\{s\.regenLabel\}>루틴 바꾸기<\/Text>/);
  // 식단 — 다시 구성 실패 안내가 부르는 버튼
  assert.match(read('src/data/sorry.ts'), /DIET_KEPT = .*'AI로 다시 채우기'를 눌러 주세요/);
  assert.match(read('app/tabs/diet.tsx'), /setDietFail\(t\(DIET_KEPT\)\)/);
  assert.match(read('src/components/meal/MyPlan.tsx'), /'AI로 다시 채우기'/);
  // 초대 코드 카드
  assert.match(read('src/components/InviteCode.tsx'), />초대 코드가 있나요\?</);
  // 목표 고르기를 미룬 사람에게 — 오늘 탭 맨 위에 그 글자 그대로 버튼이 있다(예전엔 없어진 '내 변화 프로젝트' 카드를 가리켰다, 12/25)
  const goal = read('app/project/index.tsx');
  assert.doesNotMatch(goal, /오늘 탭의 "내 변화 프로젝트" 카드/);
  if (/오늘 탭의 \[/.test(goal)) assert.match(goal, /오늘 탭의 \[목표 몸 4가지 보기\]에서/);
  assert.match(read('src/components/body/HomeHero.tsx'), /<Text style=\{s\.ghostTxt\}>목표 몸 4가지 보기<\/Text>/);
});

/** 주석을 뺀 줄만 */
function codeLines(file: string): string[] {
  const out: string[] = [];
  let block = false;
  for (const raw of read(file).split('\n')) {
    const s = raw.trim();
    if (block) { if (s.includes('*/')) block = false; continue; }
    if (s.startsWith('/*') || s.startsWith('{/*')) { if (!s.includes('*/')) block = true; continue; }
    if (s.startsWith('//') || s.startsWith('*')) continue;
    out.push(raw.replace(/\s\/\/ .*$/, '').replace(/\{\/\*.*?\*\/\}/g, ''));
  }
  return out;
}
function walk(dir: string, hit: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== '__tests__' && n !== 'i18n' && n !== 'node_modules') walk(p, hit); }
    else if (/\.tsx?$/.test(n)) hit.push(p);
  }
  return hit;
}

test("앱 글자: 없는 탭 이름(홈 · 자세 탭 · MY 탭 · 루틴 탭)으로 길을 알려 주지 않는다 — 탭은 오늘 · 운동 · 코치 · 식단 · 내 몸", () => {
  const layout = read('app/tabs/_layout.tsx');
  for (const t of ['오늘', '운동', '코치', '식단', '내 몸']) assert.ok(layout.includes(`title: '${t}'`), t);
  const bad = /홈의 |홈에서 |자세 탭|MY 탭|루틴 탭|마이 탭/;
  for (const f of [...walk('app'), ...walk('src')]) {
    for (const line of codeLines(f)) assert.doesNotMatch(line, bad, f);
  }
});

test('코치 지도: 지금 탭 이름으로, 화면에 있는 버튼 이름으로 안내한다', () => {
  const guide = /\[app\] 앱 사용법([\s\S]*?)<\/examples>/.exec(prompt)?.[1] ?? '';
  assert.ok(guide.length > 200);
  // 옛 이름으로 길을 알려 주지 않는다('그런 탭은 없다'고 말하는 한 줄만 예외)
  const body = guide.replace(/\(홈 · 자세 · MY 라는 탭은 없다[^)]*\)/, '');
  assert.doesNotMatch(body, /자세 탭|루틴 탭|MY|홈 /);
  assert.doesNotMatch(prompt.replace(/\(홈 · 자세 · MY 라는 탭은 없다[^)]*\)/, ''), /자세 탭|루틴 탭|MY 탭/);
  assert.doesNotMatch(read('functions/src/coach/know.ts'), /자세 탭|루틴 탭|MY 탭/);
  for (const t of ['오늘 탭 =', '운동 탭 =', '식단 탭 =', '내 몸 탭 =']) assert.ok(guide.includes(t), t);
  // 지도가 따옴표로 부르는 이름은 화면 글자 그대로
  const where: Record<string, string> = {
    '내 몸 맞추기': card,
    '종목과 자세': read('src/components/WorkoutSwitch.tsx'),
    '루틴 바꾸기': plan,
    '다른 루틴 둘러보기': plan,
    '편집': plan,
    '종목 추가': plan,
    // 12/25 — 지금 화면에 있는 이름으로 다시 썼다(없어진 '내 변화 프로젝트' 카드 · 톱니 · 내 몸 탭의 구독 관리를 안내하던 것)
    '진행률 · 체크인': read('src/components/body/HomeHero.tsx'),
    '목표 몸 4가지 보기': read('src/components/body/HomeHero.tsx'),
    '다른 날 하기': read('app/tabs/home.tsx'),
    '의견 · 오류 보내기': read('app/profile/settings.tsx'),
    '리뷰': read('app/tabs/home.tsx'),
    '초대 코드가 있나요?': read('src/components/InviteCode.tsx'),
    '바코드로 담기': read('src/components/meal/MealLog.tsx'),
    '설정': my,
    '구독': read('app/profile/settings.tsx'),
    '구독 관리 · 해지': read('app/profile/settings.tsx'),
    '화면 사용법 다시 보기': read('app/profile/settings.tsx'),
    '휴식 알림이 늦게 올 수 있어요': read('src/components/NudgeSettings.tsx'),
    '켜러 가기': read('src/components/NudgeSettings.tsx'),
  };
  assert.doesNotMatch(guide, /톱니|프로젝트 카드/);
  for (const [name, src] of Object.entries(where)) {
    assert.ok(guide.includes(`'${name}'`), `지도에 '${name}'`);
    assert.ok(src.includes(name), `화면에 ${name}`);
  }
  // 유산소 루틴 위치 — '다른 루틴 둘러보기' 안의 '체중 감량 · 유산소'
  assert.match(read('app/routine/index.tsx'), /title="체중 감량 · 유산소"/);
  assert.match(prompt, /'다른 루틴 둘러보기' 의 '체중 감량 · 유산소'/);
});

test("코치: '3D 몸이 내 몸과 달라요, 어디서 고쳐요'는 앱 사용법으로 간다", () => {
  assert.equal(route('3D 몸이 제 몸이랑 좀 달라요. 어디서 고쳐요?').intent, 'app');
  assert.match(prompt, /내 몸 탭에서 3D 몸 바로 아래 '내 몸 맞추기' 를 누르면/);
});

test('코치 외국어판: 지도에 나오는 화면 이름을 그 언어 앱 이름으로 바꿔 부른다', () => {
  for (const lang of ['en', 'ja', 'zh'] as const) {
    const add = read(`functions/src/coach/${lang}.ts`);
    const dict = JSON.parse(read(`src/i18n/${lang}/ui.json`)) as Record<string, string>;
    for (const k of ['내 몸 맞추기', '종목과 자세', '루틴 바꾸기', '다른 루틴 둘러보기', '내 정보', '의견 · 오류 보내기', '리뷰', '목표 몸 4가지 보기', '다른 날 하기',
      '바코드로 담기', '휴식 알림이 늦게 올 수 있어요', '켜러 가기', '화면 사용법 다시 보기', '초대 코드가 있나요?',
      '오늘', '운동', '코치', '식단', '내 몸', '구독 관리 · 해지', '운동 조절', '체중 기록', '운동 기록', '코치 말투', '계정 삭제']) {
      assert.ok(add.includes(`${k}=${dict[k]}`), `${lang}: ${k}`);
    }
  }
});
