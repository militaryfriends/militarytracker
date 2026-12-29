/** 첫 실행 뒤로가기(12/28 대표: 성별을 잘못 골랐으면 뒤로 가져야 한다) — 어디로 가나, 고른 성별은 어떻게 되나 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { create } from 'zustand';
import { askScrollY, introBack, onboardBack, opensAtChoose, pulledBack, resultFallback, rootBack } from '../firstRunBack';

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

interface Intro { useIntroStore: { getState: () => { seen: boolean | null; sex: string | null } }; reopenIntro: () => void; finishIntro: (s: string | null) => void; takeIntroSex: () => string | null; restoreIntro: () => Promise<void> }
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
    a.reopenIntro(); // 고르기로 되돌아옴
    // 여기서 앱을 끄면: 인트로는 봤고, 잘못 고른 성별은 남지 않는다(온보딩이 묻는다)
    const off = await boot(kept);
    assert.deepEqual({ seen: off.useIntroStore.getState().seen, sex: off.useIntroStore.getState().sex }, { seen: true, sex: null });
    a.finishIntro(second);
    const b = await boot(kept);
    assert.equal(b.useIntroStore.getState().seen, true);
    assert.equal(b.takeIntroSex(), second);
    assert.equal(b.takeIntroSex(), null); // 한 번 가져가면 끝
  });
}

test('슬라이드를 넘기는 손짓과 헷갈리지 않는다 — 첫 장에서 충분히 당겼을 때만 뒤로', () => {
  for (const x of [390, 0, -20, -55]) assert.equal(pulledBack(x), false, `${x}`);
  assert.equal(pulledBack(-56), true);
});

test('온보딩: 앞 질문으로, 처음 가입의 첫 질문은 성별 고르기로, 다시 하기는 열어 준 화면으로', () => {
  assert.equal(onboardBack(true, 3), 'prev');
  assert.equal(onboardBack(false, 1), 'prev');
  assert.equal(onboardBack(true, 0), 'intro');
  assert.equal(onboardBack(false, 0), 'pop');
});

test('다시 고르다 만 채 가입하면 온보딩이 가져간 것으로 끝난다(성별은 온보딩이 묻는다)', async () => {
  const kept: Record<string, string> = {};
  const a = await boot(kept);
  a.finishIntro('male');
  a.reopenIntro();
  assert.equal(a.takeIntroSex(), null);
  assert.equal((await boot(kept)).takeIntroSex(), null);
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

test('앱이 내려가는 것은 맨 처음 화면(언어 고르기)뿐 — 아래가 빈 화면은 모두 앞 화면으로', () => {
  for (const who of ['out', 'joining', 'member'] as const) assert.equal(rootBack('/language', who), null);
  for (const p of ['/auth/login', '/auth/signup', '/browse', '/sources']) assert.equal(rootBack(p, 'out'), '/welcome', p);
  assert.equal(rootBack('/project', 'joining'), '/project/compare');
  assert.equal(rootBack('/project/compare', 'joining'), '/onboard');
  for (const p of ['/subscribe', '/sources', '/project/start']) assert.equal(rootBack(p, 'joining'), '/project', p);
  for (const p of ['/project', '/project/compare', '/history', '/subscribe']) assert.equal(rootBack(p, 'member'), '/tabs/home', p);
  // 첫 실행 화면들은 스스로 앱을 끄지 않는다
  for (const f of ['app/intro.tsx', 'app/welcome.tsx', 'src/components/onboard/OnboardFlow.tsx', 'app/_layout.tsx']) assert.doesNotMatch(read(f), /exitApp/, f);
});

test('다시 고른 성별은 답이 메모리에 남아 있을 때도, 기기에서 되살릴 때도 온보딩이 받는다', () => {
  const flow = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(flow, /if \(mode === 'first' && st\.seeded\) \{\n\s*takeRepick\(\);/);
  assert.match(flow, /fillDraft\(saved, resume\);\n\s*takeRepick\(\);/);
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

test('가입한 뒤 성별만 고치러 온 사람 — 인사 · 대답 단추 없이 바로 하던 질문으로, 새로 고쳐도 빈 화면에 갇히지 않는다(12/30)', () => {
  const intro = read('app/intro.tsx');
  assert.match(intro, /if \(joined\) \{ timers\.current\.push\(setTimeout\(go, \d+\)\); return; \}\n\s*timers\.current\.push\(setTimeout\(\(\) => setGoOn\(true\)/);
  assert.equal(intro.match(/\{sex && !joined \? \(/g)?.length, 2);
  assert.match(intro, /const stuck = joining && !joined;/);
  assert.match(intro, /if \(stuck\) router\.replace\('\/onboard' as never\)/);
});
