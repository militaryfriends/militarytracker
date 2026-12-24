/**
 * 폰 규격 점검(12/24, 에뮬레이터 320 · 344 · 360 · 411 · 690dp)에서 나온 배치 문제를 다시 놓치지 않게.
 * 숫자는 화면이 쓰는 그 함수(screenFit.ts)로 계산하고, 화면이 그 함수를 쓰는지는 원문에서 확인한다(RN 화면은 여기서 못 불러온다).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { goalCardWidth, guideGrid, heroWidth, WIDE } from '../screenFit';

/** 점검한 폭(dp): 작은 폰 · 폴드 커버 · 보통 · 큰 폰 · 폴드 펼침 */
const PHONES = [320, 344, 360, 411];
const FOLD_OPEN = 690;
const PAD = 36; // 양옆 18 + 18
const GAP = 10;

test('가이드 목록: 어느 폭에서도 한 줄에 정한 칸 수만큼 들어가고, 한 칸 더는 안 들어간다', () => {
  for (const w of [...PHONES, 479, 480, 599, WIDE, FOLD_OPEN, 840]) {
    const { cols, basis, max } = guideGrid(w);
    const inner = w - PAD;
    const row = (n: number) => (n * basis * inner) / 100 + (n - 1) * GAP;
    assert.ok(row(cols) <= inner, `${w}dp: ${cols}칸이 한 줄에 안 들어간다`);
    assert.ok(row(cols + 1) > inner, `${w}dp: ${cols + 1}칸이 들어가 버린다`);
    // 꽉 찬 줄은 남는 폭을 나눠 갖고, 마지막 줄 외톨이는 한 칸 폭보다 커지지 않는다
    assert.ok(max > basis && max < 100 / cols, `${w}dp: 칸 최대 폭`);
  }
  // 전에 깨지던 곳: 좁은 폰은 한 줄에 하나씩(2칸이 안 들어감), 폴드 펼침은 2칸이라 포스터 2편이 화면을 다 채웠다
  for (const w of PHONES) assert.equal(guideGrid(w).cols, 2, `${w}dp`);
  assert.equal(guideGrid(FOLD_OPEN).cols, 4);
  const old = (w: number) => (2 * 48.5 * (w - PAD)) / 100 + GAP <= w - PAD;
  assert.equal(old(360), false); // 옛 값(48.5% 두 칸)은 360 폰에서도 넘쳤다 — 이 테스트가 보는 것이 그 문제가 맞는지 확인
});

test('종목 화면 영상: 보통 폰은 폭을 꽉 채우고, 넓은 화면은 높이의 반을 넘지 않는다', () => {
  for (const [w, h] of [[320, 640], [344, 882], [360, 800], [411, 914], [360, 560]]) assert.equal(heroWidth(w, h), w, `${w}x${h}`);
  // 폴드 펼침(690 x 829): 정사각 영상이 화면 높이의 83%를 차지했다
  assert.equal(heroWidth(690, 829), 415);
  assert.ok(heroWidth(690, 829) <= 829 / 2 + 1);
  // 가로로 긴 태블릿도 영상이 화면보다 넓어지지 않는다
  assert.equal(heroWidth(600, 2000), 600);
});

test('목표 카드: 보통 폰은 두 칸, 넓은 화면은 4장이 한 줄에 다 들어간다', () => {
  for (const w of PHONES) {
    const c = goalCardWidth(w);
    assert.ok(c * 2 + GAP + PAD <= w, `${w}dp 두 칸`);
    assert.ok(c * 3 + GAP * 2 + PAD > w, `${w}dp 세 칸은 안 들어간다`);
  }
  for (const w of [WIDE, FOLD_OPEN, 840]) {
    const c = goalCardWidth(w);
    assert.ok(c * 4 + GAP * 3 + PAD <= w, `${w}dp 네 칸`);
    assert.ok(c * 5 + GAP * 4 + PAD > w, `${w}dp 다섯 칸은 안 들어간다`);
  }
  // 전: 폴드 펼침에서 카드 237dp 두 장만 한 줄(왼쪽 520 안) — 지금은 4장
  assert.equal(goalCardWidth(FOLD_OPEN), 156);
  assert.equal(goalCardWidth(599), goalCardWidth(520)); // 넓은 화면 기준 바로 아래는 예전 그대로
});

test('세 화면이 이 함수와 화면 크기 훅(useScreenSize)을 쓴다 — 창 크기(useWindowDimensions)로 배치하면 PC 웹의 폰 틀에서 깨진다', () => {
  const guides = readFileSync('app/library/guides.tsx', 'utf8');
  assert.match(guides, /const grid = guideGrid\(width\);/);
  assert.match(guides, /const \{ width \} = useScreenSize\(\);/);
  assert.doesNotMatch(guides, /useWindowDimensions/);
  assert.doesNotMatch(guides, /width: '48\.5%'/);
  const ex = readFileSync('app/exercise/[exerciseId].tsx', 'utf8');
  assert.match(ex, /const win = useScreenSize\(\);\s+const heroW = heroWidth\(win\.width, win\.height\);/);
  const proj = readFileSync('app/project/index.tsx', 'utf8');
  assert.match(proj, /const \{ width \} = useScreenSize\(\);/);
  assert.match(proj, /const colW = goalCardWidth\(width\);/);
});

test('스위치: 안드로이드 다크에서 켠 스위치가 보이게 — 모든 Switch 가 webSwitch 를 색 지정 뒤에 펼친다', () => {
  const sw = readFileSync('src/ui/webSwitch.ts', 'utf8');
  // 손잡이가 판보다 큰 안드로이드: 검은 손잡이가 검은 카드에 묻혀 켠 스위치가 잘린 흰 조각처럼 보였다
  assert.match(sw, /Platform\.OS === 'android' && getThemeMode\(\) === 'dark'\) return \{ thumbColor: '#FFFFFF', trackColor: \{ false: colors\.panel3, true: colors\.red \} \};/);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.tsx')) files.push(p);
    }
  };
  walk('app');
  walk('src');
  let count = 0;
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/<Switch\b[\s\S]*?\/>/g)) {
      count += 1;
      const tag = m[0];
      const at = tag.indexOf('{...webSwitch(');
      assert.ok(at > 0, `${f}: webSwitch 없는 Switch`);
      // 뒤에 온 값이 이긴다 — 색 지정보다 뒤에 있어야 한다
      assert.ok(at > tag.indexOf('thumbColor=') && at > tag.indexOf('trackColor='), `${f}: webSwitch 가 색 지정보다 앞`);
    }
  }
  assert.ok(count >= 9, `Switch ${count}개`);
});
