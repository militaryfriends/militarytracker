/** 3D 몸과 영상이 '화면에 나오기 전에' 자리 표시를 치우거나 그려 버려 빈칸 · 검은 칸이 보이던 것(12/25 가상 폰 녹화) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

test('3D 몸: 첫 그림이 화면에 나온 뒤에만 준비됐다고 알리고, 그때까지 자리 표시를 둔다', () => {
  const eng = read('src/components/body/avatar3d/engine.native.ts');
  // 그리기 → 줄이 다 끝나길 기다림(답을 돌려받는 호출) → 알림 순서
  assert.match(eng, /gl\.endFrameEXP\(\);[\s\S]*gl\.getError\(\);\s+opts\.onFirst\?\.\(\);/);
  const av = read('src/components/body/avatar3d/Avatar3D.tsx');
  assert.equal(av.match(/setState\('ready'\)/g)?.length, 1);
  assert.match(av, /onFirst: \(\) => \{ if \(alive\.current\) setState\('ready'\); \}/);
  // 판이 새로 생기면(가려졌다 돌아온 안드로이드) 다시 덮는다 — 끊긴 페이드가 덮개를 치우지 않게 finished 를 본다
  assert.match(av, /fade\.setValue\(0\);\s+setCovered\(false\);\s+setState\('loading'\);/);
  assert.match(av, /\(\{ finished \}\) => \{ if \(finished\) setCovered\(true\); \}/);
});

test('expo-gl 의 getError 는 앞의 그리기가 끝나야 답한다', () => {
  assert.match(read('node_modules/expo-gl/common/EXWebGLMethods.cpp'), /NATIVE_METHOD\(getError\) \{[^}]*addBlockingToNextBatch/);
});

test('영상: 칸이 자리잡고 그 화면이 앞에 있을 때만 넣는다(안드로이드) — 종목 · 유산소 모두', () => {
  const hook = read('src/hooks/useLoopVideo.ts');
  assert.match(hook, /if \(!lazy \|\| !placed \|\| !shown\) return;/);
  assert.match(hook, /nav\.addListener\('focus'/);
  for (const p of ['src/components/ExerciseMedia.tsx', 'src/components/CardioMedia.tsx']) {
    const src = read(p);
    assert.match(src, /useLoopVideo\(/);
    assert.match(src, /surfaceType="textureView"/);
    assert.match(src, /onLayout=\{onLayout\}/);
    assert.doesNotMatch(src, /useVideoPlayer/);
  }
});

test('영상: 앱을 나갔다 돌아오면 이어서 튼다 — 멈춘 그림으로 남지 않는다', () => {
  const hook = read('src/hooks/useLoopVideo.ts');
  assert.match(hook, /AppState\.addEventListener\('change', \(st\) => \{\s+if \(st !== 'active' \|\| !on\.current\) return;/);
  // 안드로이드는 영상을 넣은 뒤에만 튼다(빈 플레이어를 틀지 않는다)
  assert.match(hook, /const on = useRef\(!lazy\);/);
  assert.match(hook, /on\.current = true; player\.play\(\);/);
});

test('시작 화면: 가입 · 로그인 화면에 가려져 있는 동안에는 저절로 넘기지 않는다', () => {
  const src = read('app/welcome.tsx');
  assert.match(src, /useFocusEffect\(useCallback\(\(\) => \{\s+if \(reduce \|\| !autoOn\) return;/);
});

test('3D 몸: 폰이 임시 저장을 비워 텍스처 파일이 사라져도 반바지가 까매지지 않는다(1/1)', () => {
  const eng = read('src/components/body/avatar3d/engine.native.ts');
  // 화면을 열 때마다, 렌더러를 만들기 전에 파일을 확인한다
  assert.match(eng, /await Promise\.all\(fileTextures\.map\(refreshTexture\)\);[\s\S]*makeRenderer\(T, gl, canvas\)/);
  // 파일이 없거나 비었으면 다시 풀고, 그래도 없으면 한 가지 색
  assert.match(eng, /new File\(asset\.localUri\)\.size > 0;/);
  assert.match(eng, /asset\.downloaded = false;\s+await asset\.downloadAsync\(\);/);
  assert.match(eng, /: \{ data: spare, width: 1, height: 1 \};/);
});

test('expo-asset 은 한 번 푼 파일이 지워졌는지 다시 보지 않는다 : 그래서 우리가 본다', () => {
  assert.match(read('node_modules/expo-asset/src/Asset.ts'), /if \(this\.downloaded\) \{\s+return this;/);
});
