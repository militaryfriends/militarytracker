/**
 * 안드로이드: 화면을 끄고 한참 뒤에 누른 운동 알림의 버튼이 먹지 않던 것(12/28).
 * 멈춰만 둔 영상의 해독기가 얼려진 앱을 계속 불러서, 버튼이 앱을 깨우는 순간 폰이 앱을 껐다 → 앱을 나가면 영상을 비우고 돌아오면 다시 넣는다.
 * 여기서는 useLoopVideo 와 그것을 쓰는 두 칸(ExerciseMedia · CardioMedia)을 가짜 부품으로 실제로 돌려, 언제 비우고 언제 다시 넣는지 본다. 폰이 정말 앱을 살려 두는지는 가상 폰에서만 보인다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

type Fn = (...a: any[]) => any;
const settle = () => new Promise<void>((r) => { setImmediate(r); });
const js = (p: string) => ts.transpileModule(readFileSync(p, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const HOOK = js('src/hooks/useLoopVideo.ts'), MEDIA = { ex: js('src/components/ExerciseMedia.tsx'), cardio: js('src/components/CardioMedia.tsx') };

/** 영상 칸 하나를 띄운다. log: 플레이어가 받은 일(차례대로) · has(): 지금 든 영상 · out(): 훅이 준 것 · media: 훅만이 아니라 영상 칸까지 그린다(종목 · 유산소) */
function clip(os: 'android' | 'ios' | 'web', o: { nav?: boolean; hold?: boolean; media?: 'ex' | 'cardio' } = {}) {
  const log: string[] = [], held: Fn[] = [], later = new Map<number, Fn>(), frames: Fn[] = [], onState = new Set<Fn>(), onFocus = new Set<Fn>();
  let inside: string | null = null, src = 'A', front = true, tick = 0, gone = false, clock = 0, saved = 0;
  const player = {
    loop: false, muted: false, addListener: () => ({ remove: () => {} }),
    play: () => { if (gone) throw new Error('없어진 플레이어'); log.push('튼다'); },
    replaceAsync: (s: string | null) => {
      if (gone) throw new Error('없어진 플레이어');
      inside = s; log.push(s === null ? '비운다' : `${s} 넣는다`);
      return o.hold ? new Promise<void>((r) => { held.push(r); }) : Promise.resolve();
    },
  };
  const nav = o.nav ? { isFocused: () => front, addListener: (_: string, f: Fn) => { onFocus.add(f); return () => onFocus.delete(f); } } : undefined;
  const AppState = { currentState: 'active', addEventListener: (_: string, f: Fn) => { onState.add(f); return { remove: () => onState.delete(f) }; } };

  // 가짜 리액트 — 상태가 바뀌면 다시 그리고, 딸린 값이 바뀐 효과만 치우고 다시 건다
  const cells: any[] = []; let at = 0, todo: Fn[] = [], out: any;
  const react = {
    useContext: () => nav,
    useRef: (v: unknown) => (cells[at++] ??= { current: v }),
    useState: (v: any) => {
      const c = (cells[at++] ??= { v: typeof v === 'function' ? v() : v });
      return [c.v, (n: unknown) => { if (!Object.is(c.v, n)) { c.v = n; draw(); } }];
    },
    useEffect: (f: Fn, deps: unknown[]) => {
      const k = at++, was = cells[k];
      if (was && was.deps.every((x: unknown, i: number) => Object.is(x, deps[i]))) return;
      todo.push(() => { was?.off?.(); cells[k] = { deps, off: f() }; });
    },
  };
  const el = (type: unknown, props: any) => ({ type, props });
  const parts: Record<string, unknown> = {
    react, 'react/jsx-runtime': { jsx: el, jsxs: el, Fragment: '묶음' },
    'react-native': { AppState, Platform: { OS: os }, View: 'View', Image: 'Image', StyleSheet: { create: (x: unknown) => x } },
    'expo-router/react-navigation': { NavigationContext: {} },
    'expo-video': {
      VideoView: 'VideoView',
      useVideoPlayer: (s: string | null, setup: Fn) => { cells[at++] ??= (() => { inside = s; setup(player); return {}; })(); return player; },
    },
    './Text': { Text: 'Text' }, '../theme': { colors: {}, themed: () => ({}), useThemeMode: () => {} },
    '../data/exercises': { exById: () => null, PART_LABEL: {} }, '../data/media': { mediaIdOf: (id: string) => id, posterSource: () => '썸네일' },
    '../stores/mediaStore': { useMediaEntry: () => ({ video: 'r1' }), useMediaStore: { getState: () => ({ manifest: { items: { bench: { video: 'r1' } } } }) } },
    '../stores/mediaWarm': { startPosterWarm: () => {} },
    '../stores/videoCache': { hintVideo: () => {}, playableVideoSource: () => src, saveVideo: () => { saved += 1; }, startVideoCache: () => {} },
  };
  const load = (code: string) => {
    const mod: any = {};
    new Function('require', 'exports', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', code)(
      (n: string) => parts[n] ?? n, mod, { now: () => clock },
      (f: Fn) => frames.push(f), (i: number) => { frames[i - 1] = () => {}; },
      (f: Fn, ms: number) => { later.set(++tick, Object.assign(f, { ms })); return tick; }, (i: number) => later.delete(i),
    );
    return mod;
  };
  const hook = load(HOOK);
  parts['../hooks/useLoopVideo'] = hook;
  const media = o.media && load(MEDIA[o.media]);
  // 훅은 영상 칸 안에서 돈다. 종목 쪽은 영상이 있는 종목일 때 그리는 안쪽 칸(VideoMedia)
  const box = o.media === 'ex' ? media.default({ exId: 'bench', autoPlay: true }) : media && el(media.default, { machine: 'stair' });
  function draw() { at = 0; todo = []; out = box ? box.type(box.props) : hook.useLoopVideo(src); const run = todo; run.forEach((f) => f()); }
  draw();
  const frame = async () => { frames.forEach((f, i) => { frames[i] = () => {}; f(); }); await settle(); };
  const view = (type: string) => [out.props.children].flat().find((c: any) => c?.type === type)?.props;

  return {
    log, view, has: () => inside, out: () => out, listening: () => onState.size + onFocus.size,
    timing: () => media.videoTiming(), saved: () => saved, at: (ms: number) => { clock = ms; },
    /** 칸이 자리잡고 다음 프레임이 왔다 */
    place: async () => { (box ? view('VideoView') : out).onLayout(); await frame(); },
    /** 폰은 앱이 뒤에 있으면 프레임을 멈춘다 */
    state: async (st: 'active' | 'background') => { AppState.currentState = st; [...onState].forEach((f) => f(st)); await (st === 'active' ? frame() : settle()); },
    /** 다음 프레임이 왔다 — 앱이 뒤에 있을 때도 알림 버튼이 눌려 일하는 동안은 프레임이 다시 돈다 */
    frame: () => frame(),
    cover: () => { front = false; },
    uncover: () => { front = true; [...onFocus].forEach((f) => f()); },
    wait: async () => { const fs = [...later.values()]; later.clear(); fs.forEach((f) => f()); await frame(); return fs.map((f: any) => f.ms); },
    loaded: async () => { held.splice(0).forEach((f) => f()); await settle(); },
    source: (s: string) => { src = s; draw(); },
    close: () => cells.forEach((c) => c?.off?.()),
    /** 화면보다 플레이어가 먼저 없어졌다 — 건드리면 던진다 */
    lose: () => { gone = true; },
  };
}

test('안드로이드: 앱을 나가면 비우고, 돌아오면 다시 넣어 튼다 — 몇 번이든', async () => {
  const c = clip('android');
  await c.place();
  assert.deepEqual(c.log.splice(0), ['A 넣는다', '튼다']);
  for (let i = 0; i < 3; i++) {
    await c.state('background');
    assert.equal(c.has(), null, '나가 있는 동안에는 든 영상이 없다');
    assert.deepEqual(c.log.splice(0), ['비운다']);
    await c.state('active');
    assert.equal(c.has(), 'A');
    assert.equal(c.log.filter((x) => x === 'A 넣는다').length, 1, '한 번만 넣는다');
    assert.equal(c.log.splice(0).at(-1), '튼다');
  }
});

test('안드로이드: 칸이 자리잡기 전에 나갔다 와도 먼저 넣지 않는다', async () => {
  const c = clip('android');
  await c.state('background'); await c.state('active');
  assert.equal(c.has(), null);
  await c.place();
  assert.equal(c.has(), 'A');
});

test('안드로이드: 다른 화면에 가려져 있으면 앞으로 온 뒤에 넣는다 — 가려진 채 넣으면 검은 칸으로 남는다', async () => {
  const c = clip('android', { nav: true });
  await c.place();
  c.cover();
  await c.state('background');
  await c.state('active');
  assert.equal(c.has(), null, '가려진 동안에는 넣지 않는다');
  c.uncover();
  assert.equal(c.has(), null, '칸이 화면에 다시 붙을 때까지 기다린다');
  assert.deepEqual(await c.wait(), [300]);
  assert.equal(c.has(), 'A');
  c.log.length = 0;
  c.cover(); c.uncover(); await c.wait();
  assert.deepEqual(c.log, [], '앱을 나간 적이 없으면 가려졌다 와도 그대로 둔다');
});

test('안드로이드: 0.3초를 기다리는 사이 또 덮이면 넣지 않고, 다시 앞으로 올 때 넣는다', async () => {
  const c = clip('android', { nav: true });
  await c.place();
  c.cover();
  await c.state('background'); await c.state('active');
  c.uncover();
  c.cover();
  await c.wait();
  assert.equal(c.has(), null, '가려진 채 넣지 않는다');
  c.uncover();
  await c.wait();
  assert.equal(c.has(), 'A');
});

test('안드로이드: 앞으로 오자마자 또 나가면 넣지 않는다', async () => {
  const c = clip('android', { nav: true });
  await c.place();
  c.cover();
  await c.state('background'); await c.state('active');
  c.uncover();
  await c.state('background');
  await c.wait();
  assert.equal(c.has(), null);
  await c.state('active');
  assert.equal(c.has(), 'A');
});

test('안드로이드: 넣는 중에 나가도 든 채로 남지 않는다', async () => {
  const c = clip('android', { hold: true });
  await c.place();                 // 처음 넣는 중
  await c.state('background');
  await c.loaded();
  assert.equal(c.has(), null);
  c.out().onDrawn();               // 나간 뒤에 도착한 '그려졌다'
  assert.equal(c.out().drawn, false, '비운 칸을 그려진 칸으로 알지 않는다');
  await c.state('active');         // 다시 넣는 중
  assert.equal(c.has(), 'A');
  await c.state('background');
  await c.loaded();
  assert.equal(c.has(), null);
  await c.state('active'); await c.loaded();
  assert.equal(c.has(), 'A');
  assert.equal(c.log.at(-1), '튼다');
});

test('안드로이드: 나가 있는 동안 영상 파일이 바뀌면 돌아와서 새 파일을 한 번 넣는다 — 그 사이 알림 버튼이 눌려도 넣지 않는다', async () => {
  const c = clip('android');
  await c.place();
  await c.state('background');
  c.source('B');
  await c.frame();
  assert.equal(c.has(), null, '뒤에서 넣으면 다음 버튼이 또 먹지 않는다');
  c.log.length = 0;
  await c.state('active');
  assert.equal(c.has(), 'B');
  assert.equal(c.log.filter((x) => x === 'B 넣는다').length, 1);
  c.source('C'); await c.frame();
  assert.equal(c.has(), 'C', '보는 중에 바뀌면 바로 갈아 끼운다');
});

test('아이폰 · 웹: 비우지 않고 이어서 틀기만 한다', async () => {
  for (const os of ['ios', 'web'] as const) {
    const c = clip(os, { nav: true });
    await c.place();
    c.out().onDrawn();
    c.log.length = 0;
    await c.state('background');
    assert.deepEqual(c.log, [], os);
    assert.equal(c.out().drawn, true, os);
    await c.state('active');
    c.cover(); c.uncover(); await c.wait();
    assert.deepEqual(c.log, ['튼다'], os);
    assert.equal(c.has(), 'A', os);
  }
});

test('화면이 닫히면 듣던 것을 다 떼고, 없어진 플레이어를 건드려도 앱이 멈추지 않는다', async () => {
  const c = clip('android', { nav: true });
  await c.place();
  assert.ok(c.listening() > 0);
  c.close();
  assert.equal(c.listening(), 0);
  for (const os of ['android', 'ios'] as const) {
    const b = clip(os);
    await b.place();
    b.lose();
    await b.state('background'); await b.state('active');
  }
});

test('종목 영상: 나갔다 오면 새 장면이 그려질 때까지 썸네일이 덮고, 여는 데 걸린 시간은 처음 한 번만 잰다', async () => {
  const c = clip('android', { media: 'ex' });
  await c.place();
  assert.equal(c.view('Image')?.source, '썸네일');
  c.at(250);
  c.view('VideoView').onFirstFrameRender();
  assert.equal(c.view('Image'), undefined, '그려지면 썸네일을 치운다');
  assert.equal(c.timing(), '0.25초 (인터넷)');
  await c.state('background'); await c.state('active');
  assert.equal(c.view('Image')?.source, '썸네일', '다시 넣은 영상이 그려질 때까지 덮는다');
  c.at(90_000);
  c.view('VideoView').onFirstFrameRender();
  assert.equal(c.view('Image'), undefined);
  assert.equal(c.timing(), '0.25초 (인터넷)', '나가 있던 시간을 재지 않는다');
  assert.equal(c.saved(), 2, '다시 그려질 때도 받아 두기를 부른다. 이미 받은 것은 videoCache 가 거른다(처음에 못 받았으면 이때 받는다)');
});

test('유산소 영상(안드로이드): 영상이 그려질 때까지 그 기구의 첫 장면 사진이 덮는다 — 처음에도, 나갔다 와도', async () => {
  const c = clip('android', { media: 'cardio' });
  await c.place();
  assert.equal(c.has(), '../../assets/cardio/stair.mp4');
  for (let i = 0; i < 2; i++) {
    assert.equal(c.view('Image')?.source, '../../assets/cardio/still_stair.jpg', '빈 칸이 보이지 않는다');
    c.view('VideoView').onFirstFrameRender();
    assert.equal(c.view('Image'), undefined, '그려지면 사진을 치운다');
    await c.state('background'); await c.state('active');
  }
  // 아이폰 · 웹은 비우지 않으니 덮을 것도 없다 — 예전 그대로
  for (const os of ['ios', 'web'] as const) assert.equal(clip(os, { media: 'cardio' }).view('Image'), undefined, os);
  // 영상을 넣은 기구마다 사진도 있다
  const code = readFileSync('src/components/CardioMedia.tsx', 'utf8');
  const clips = [...code.matchAll(/(\w+): require\('..\/..\/assets\/cardio\/(\w+)\.mp4'\)/g)];
  assert.equal(clips.length, 3);
  for (const [, machine, file] of clips) {
    assert.ok(code.includes(`${machine}: require('../../assets/cardio/still_${file}.jpg')`), machine);
    assert.ok(readFileSync(`assets/cardio/still_${file}.jpg`).length < 60_000, `${machine}: 코드 푸시에 실리니 가볍게`);
  }
});
