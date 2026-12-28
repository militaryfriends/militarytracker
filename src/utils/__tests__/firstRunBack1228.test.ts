/** 첫 실행 뒤로가기(12/28 대표: 성별을 잘못 골랐으면 뒤로 가져야 한다) — 어디로 가나, 고른 성별은 어떻게 되나 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { create } from 'zustand';
import { askScrollY, introBack, onboardBack, opensAtChoose, pulledBack, resultFallback, welcomeBack } from '../firstRunBack';

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

interface Intro { useIntroStore: { getState: () => { seen: boolean | null; sex: string | null; repick?: boolean } }; reopenIntro: () => void; finishIntro: (s: string | null) => void; takeIntroSex: () => string | null; restoreIntro: () => Promise<void> }
/** 앱을 새로 켠 것 — 기기에 남은 것(kept)만 넘어온다 */
async function boot(kept: Record<string, string>): Promise<Intro> {
  const near: Record<string, unknown> = {
    zustand: { create },
    '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => kept[k] ?? null, setItem: async (k: string, v: string) => { kept[k] = v; } } },
  };
  const js = ts.transpileModule(read('src/stores/introStore.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} as Intro };
  new Function('module', 'exports', 'require', js)(module, module.exports, (n: string) => near[n] ?? assert.fail(`모르는 import: ${n}`));
  await module.exports.restoreIntro();
  return module.exports;
}

test('처음 켠 폰은 영상부터, 되돌아온 사람은 고르기부터', async () => {
  const a = await boot({});
  assert.equal(opensAtChoose(a.useIntroStore.getState().seen), false);
  a.finishIntro('male');
  assert.equal(opensAtChoose(a.useIntroStore.getState().seen), true);
  assert.equal(opensAtChoose(null), false);
});

test('인트로: 고른 뒤 장면은 고르기로, 고르기 · 영상 중에는 언어로, 넘어가는 중에는 그대로', () => {
  assert.equal(introBack('picked', false), 'choose');
  assert.equal(introBack('choose', false), 'language');
  assert.equal(introBack('play', false), 'language');
  for (const p of ['play', 'choose', 'picked'] as const) assert.equal(introBack(p, true), 'stay');
});

for (const [first, second] of [['male', 'female'], ['female', 'male']] as const) {
  test(`${first} → 뒤로 → ${second}: 온보딩은 나중에 고른 성별을 받고, 껐다 켜도 인트로는 다시 안 나온다`, async () => {
    const kept: Record<string, string> = {};
    const a = await boot(kept);
    a.finishIntro(first);
    assert.equal(welcomeBack(first), 'intro');
    a.reopenIntro(); // 고르기로 되돌아옴
    // 여기서 앱을 끄면: 인트로는 봤고, 잘못 고른 성별은 남지 않는다(온보딩이 묻는다)
    const off = await boot(kept);
    assert.deepEqual({ seen: off.useIntroStore.getState().seen, sex: off.useIntroStore.getState().sex }, { seen: true, sex: null });
    assert.equal(welcomeBack(null, off.useIntroStore.getState().repick), 'intro'); // 그래도 고르기로 돌아갈 길은 남는다
    a.finishIntro(second);
    const b = await boot(kept);
    assert.equal(b.useIntroStore.getState().seen, true);
    assert.equal(b.useIntroStore.getState().repick, false);
    assert.equal(b.takeIntroSex(), second);
    assert.equal(welcomeBack(b.useIntroStore.getState().sex as null), 'exit'); // 온보딩이 가져간 뒤에는 고르기로 돌아갈 까닭이 없다
  });
}

test('슬라이드를 넘기는 손짓과 헷갈리지 않는다 — 첫 장에서 충분히 당겼을 때만 뒤로', () => {
  for (const x of [390, 0, -20, -55]) assert.equal(pulledBack(x), false, `${x}`);
  assert.equal(pulledBack(-56), true);
});

test('온보딩: 앞 질문으로, 처음 가입의 첫 질문은 앱을 내리고 다시 하기는 열어 준 화면으로', () => {
  assert.equal(onboardBack(true, 3), 'prev');
  assert.equal(onboardBack(false, 1), 'prev');
  assert.equal(onboardBack(true, 0), 'exit');
  assert.equal(onboardBack(false, 0), 'pop');
});

test('다시 고르다 만 채 가입하면 온보딩이 가져간 것으로 끝난다(성별은 온보딩이 묻는다)', async () => {
  const kept: Record<string, string> = {};
  const a = await boot(kept);
  a.finishIntro('male');
  a.reopenIntro();
  assert.equal(a.takeIntroSex(), null);
  const b = await boot(kept);
  assert.equal(welcomeBack(null, b.useIntroStore.getState().repick), 'exit');
});

test('앞 질문으로 돌아오면 아래에 남은 답이 아니라 그 질문이 보인다', () => {
  assert.equal(askScrollY({ y: 0, h: 260, view: 480, later: 4 }), 0);
  assert.equal(askScrollY({ y: 300, h: 200, view: 480, later: 1 }), 296);
  assert.equal(askScrollY({ y: 300, h: 200, view: 480, later: 0 }), null); // 새 질문은 지금처럼 맨 아래로
  assert.equal(askScrollY({ y: 300, h: 600, view: 480, later: -1 }), 296); // 화면보다 긴 질문
});

test('결과 화면: 가입 중에 앱을 껐다 켜 아래가 비었으면 카드 → 지금 몸 → 질문, 가입을 마쳤으면 홈', () => {
  assert.equal(resultFallback('cards', false), '/project/compare');
  assert.equal(resultFallback('compare', false), '/onboard');
  assert.equal(resultFallback('cards', true), '/tabs/home');
  assert.equal(resultFallback('compare', true), '/tabs/home');
});

test('화면이 이 판단을 쓰고, 위에 다른 화면이 있을 때는 뒤로를 가로채지 않는다', () => {
  for (const f of ['app/intro.tsx', 'app/welcome.tsx', 'src/components/onboard/OnboardFlow.tsx']) {
    assert.match(read(f), /useFocusEffect\(useCallback\(\(\) => \{\n(?:[^\n]*\n)?\s*const sub = BackHandler\.addEventListener\('hardwareBackPress'/, f);
  }
  const intro = read('app/intro.tsx');
  assert.match(intro, /useVideoPlayer\(photo \? null : art\.video/); // 되돌아오면 영상이 없다
  assert.match(intro, /if \(photo\) \{\n\s*toEnd\(true\);\n\s*return clear;\n\s*\}\n\s*const snd = openIntroSound/); // 소리도 열지 않는다
  for (const f of ['app/project/compare.tsx', 'app/project/index.tsx']) assert.match(read(f), /<PressableScale onPress=\{goBack\}/, f);
});
