/**
 * 오류 · 비정상 종료 기록(expo-observe, 12/25) — 언제 켜지는가, 부품이 없으면 정말 아무 일도 안 하는가, 오류 글에서 무엇이 지워지는가.
 * 부품은 새 스토어 빌드에만 있다. 1.1.3 까지의 앱도 같은 코드를 업데이트로 받으므로, 없을 때 부르면 앱이 켜지다 죽는다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { LEGAL_NEXT_FROM } from '../../config/entitlements';
import { cleanError, cleanText, scrubError } from '../errorScrub';
import { OBSERVE_CONFIG, OBSERVE_FROM, OBSERVE_ON, observeOpen, startObserve, type ObserveDeps, type ObserveTool } from '../observeStart';

type Handler = (e: unknown, isFatal?: boolean) => void;

/** 폰 한 대 — 부품이 있든 없든 무슨 일이 일어났는지 순서대로 적는다 */
function phone(over: Partial<ObserveDeps> = {}) {
  const log: string[] = [];
  const reported: { e: Error; where?: string }[] = [];
  const seenByTool: { message: string; stack: string }[] = [];
  const seenByPhone: { e: unknown; fatal?: boolean }[] = [];
  let handler: Handler = (e, fatal) => { seenByPhone.push({ e, fatal }); };
  const base = handler;
  const tool: ObserveTool = {
    configure: (c) => { log.push(`설정 ${JSON.stringify(c)}`); },
    setConsent: async (c) => { log.push(`허락 ${c}`); },
    reportError: (e, o) => { reported.push({ e: e as Error, where: o?.attributes?.where }); },
  };
  const deps: ObserveDeps = {
    now: OBSERVE_FROM,
    dev: false,
    has: () => { log.push('부품 있나'); return true; },
    load: () => {
      log.push('부품 부름');
      // 진짜 부품도 불러오는 순간 처리기를 끼운다(expo-app-metrics installErrorHandler)
      const before = handler;
      handler = (e, fatal) => { seenByTool.push({ message: (e as Error).message, stack: String((e as Error).stack) }); before(e, fatal); };
      return tool;
    },
    errors: { getGlobalHandler: () => handler, setGlobalHandler: (h) => { log.push('지우는 문'); handler = h; } },
    ...over,
  };
  return { deps, tool, log, reported, seenByTool, seenByPhone, crash: (e: unknown) => handler(e, true), untouched: () => handler === base };
}

test('부품이 없는 앱(1.1.3 까지)에서는 아무 일도 하지 않는다', () => {
  const p = phone({ has: () => false, load: () => { throw new Error('부르면 앱이 죽는다'); } });
  const report = startObserve(p.deps);
  report(new Error('x'), 'screen');
  assert.deepEqual(p.log, []);
  assert.deepEqual(p.reported, []);
  assert.ok(p.untouched(), '전역 처리기도 그대로');
});

test('있는지 묻다가 던져도, 부르다가 던져도 앱은 그대로 간다', () => {
  for (const over of [
    { has: () => { throw new Error('모듈 확인 실패'); } },
    { load: () => { throw new Error('부르기 실패'); } },
  ] as Partial<ObserveDeps>[]) {
    const p = phone(over);
    assert.doesNotThrow(() => startObserve(p.deps)(new Error('x'), 'avatar3d'));
    assert.deepEqual(p.reported, []);
  }
});

test('시행일 1밀리초 전까지는 있는지 묻지도 않고, 그 순간부터 켜진다', () => {
  assert.ok(OBSERVE_FROM >= LEGAL_NEXT_FROM, '방침 시행일보다 먼저 켜지 않는다');
  assert.equal(observeOpen(OBSERVE_FROM - 1), false);
  assert.equal(observeOpen(OBSERVE_FROM), true);
  assert.equal(observeOpen(NaN), false);

  const before = phone({ now: OBSERVE_FROM - 1 });
  startObserve(before.deps)(new Error('x'), 'screen');
  assert.deepEqual(before.log, []);
  assert.deepEqual(before.reported, []);
  assert.ok(before.untouched());

  const after = phone();
  startObserve(after.deps)(new Error('x'), 'screen');
  assert.deepEqual(after.log, ['부품 있나', '부품 부름', '지우는 문', `설정 ${JSON.stringify(OBSERVE_CONFIG)}`, '허락 granted'], '허락은 맨 끝 — 먼저 하면 그 사이 기본값(전부 보냄)이 된다');
  assert.equal(after.reported.length, 1);
});

test('개발 중인 앱에서는 켜지 않는다', () => {
  const p = phone({ dev: true });
  startObserve(p.deps)(new Error('x'), 'screen');
  assert.deepEqual(p.log, []);
});

test('오류와 비정상 종료만 — 성능 값 · 네트워크 · 화면 이동은 켜지 않는다', () => {
  assert.deepEqual(OBSERVE_CONFIG, { sampleRate: 0, errorSampleRate: 1, networkTraces: false });
});

test('끄는 스위치 — 허락을 거두고(폰에 남은 기록도 지워진다) 아무것도 보내지 않는다', () => {
  const p = phone({ on: false });
  startObserve(p.deps)(new Error('x'), 'screen');
  assert.deepEqual(p.log, ['부품 있나', '부품 부름', '허락 not-granted']);
  assert.deepEqual(p.reported, []);
});

test('오류 글을 지우는 문을 못 끼우면 켜지 않는다', () => {
  for (const errors of [null, undefined, { getGlobalHandler: () => null, setGlobalHandler: () => {} }]) {
    const p = phone({ errors });
    startObserve(p.deps)(new Error('x'), 'screen');
    assert.ok(!p.log.includes('허락 granted'));
    assert.deepEqual(p.reported, []);
  }
});

test('허락을 저장하지 못해도(안드로이드에서 던질 수 있다) 앱이 죽지 않는다', async () => {
  const p = phone();
  p.tool.setConsent = () => Promise.reject(new Error('저장 실패'));
  let leaked = 0;
  const onLeak = () => { leaked += 1; };
  process.on('unhandledRejection', onLeak);
  startObserve(p.deps);
  await new Promise((r) => setTimeout(r, 20));
  process.off('unhandledRejection', onLeak);
  assert.equal(leaked, 0);
});

test('앱이 죽는 오류 — 도구에도 폰의 종료 기록에도 지운 글만 간다', () => {
  const p = phone();
  startObserve(p.deps);
  const e = new Error("No document to update: projects/demo-1/databases/(default)/documents/users/k3Jf82mQpLzX0aVbT7cRyWnE1d43 (김민수, minsu@example.com, 78.5kg)");
  e.name = 'FirebaseError';
  e.stack = `FirebaseError: ${e.message}\n    at save (address at index.android.bundle:1:2345)\n    at next (native)`;
  p.crash(e);
  const phoneSaw = p.seenByPhone[0].e as Error;
  assert.equal(phoneSaw, e, '같은 오류 그대로 넘긴다 — RN 이 붙인 다른 칸이 남는다');
  assert.equal(p.seenByPhone[0].fatal, true);
  for (const s of [p.seenByTool[0].message, p.seenByTool[0].stack, phoneSaw.message, String(phoneSaw.stack)]) {
    assert.doesNotMatch(s, /k3Jf82|김민수|minsu|example\.com|78/);
    assert.match(s, /No document to update: projects\/\[id\]\/databases\/\(default\)\/documents\/users\/\[id\]/);
  }
  assert.match(String(phoneSaw.stack), /^FirebaseError: No document[^\n]*\n {4}at save \(address at index\.android\.bundle:1:2345\)\n {4}at next \(native\)$/);
});

test('얼린 오류 · 글자만 던진 것 · 이상한 값도 지운 사본으로 넘어간다', () => {
  const frozen = Object.freeze(new Error('회원 minsu@example.com'));
  const a = scrubError(frozen) as Error;
  assert.equal(a.message, '[text] [mail]');
  assert.equal((scrubError('닭가슴살 100g') as Error).message, '[text] [n]g');
  assert.equal((scrubError({ code: 'x' }) as Error).message, 'thrown object');
  const nasty = { get message(): string { throw new Error('읽지 마'); } };
  assert.equal((scrubError(nasty) as Error).message, 'unreadable error');
  for (const v of [null, undefined, 0, Symbol('s')]) assert.ok(scrubError(v) instanceof Error);
});

test('화면에서 잡은 오류 — 사본만 지운다(화면 글과 메일은 회원이 직접 보고 보낸다)', () => {
  const p = phone();
  const report = startObserve(p.deps);
  const e = new Error('회원 minsu@example.com');
  report(e, 'screen');
  assert.equal(e.message, '회원 minsu@example.com');
  assert.equal(p.reported[0].e.message, '[text] [mail]');
  assert.equal(p.reported[0].where, 'screen');
});

test('오류 글에서 지우는 것과 남기는 것', () => {
  const T: [string, string][] = [
    // 남긴다 — 고치는 데 쓰는 말
    ["Cannot read property 'kcal' of undefined", "Cannot read property 'kcal' of undefined"],
    ["Property 'foo' doesn't exist", "Property 'foo' doesn't exist"],
    ["Can't find variable: foo", "Can't find variable: foo"],
    ['undefined is not a function', 'undefined is not a function'],
    ['Rendered more hooks than during the previous render.', 'Rendered more hooks than during the previous render.'],
    ['Text strings must be rendered within a <Text> component.', 'Text strings must be rendered within a <Text> component.'],
    ["Cannot find native module 'ExpoCamera'", "Cannot find native module 'ExpoCamera'"],
    ['Missing or insufficient permissions.', 'Missing or insufficient permissions.'],
    ['Firebase: Error (auth/too-many-requests).', 'Firebase: Error (auth/too-many-requests).'],
    ['Minified React error #310; visit https://react.dev/errors/310 for the full message', 'Minified React error #310; visit https://react.dev/[path] for the full message'],
    ['Request failed with status code 404', 'Request failed with status code 404'],
    ['HTTP 503', 'HTTP 503'],
    // 지운다 — 회원 것
    ['The email address minsu.kim+gym@example.com is already in use', 'The email address [mail] is already in use'],
    ['Unsupported field value: undefined (found in field items.0.name in document meals/AbCdEf0123456789xyzA)', 'Unsupported field value: undefined (found in field items.[n].name in document meals/[id])'],
    ["Object 'feedback/k3Jf82mQpLzX0aVbT7cRyWnE1d43/1.jpg' does not exist. (storage/object-not-found)", "Object 'feedback/[id]' does not exist. (storage/object-not-found)"],
    ["Cannot read property '닭가슴살' of undefined", "Cannot read property '[text]' of undefined"],
    ['"Grilled chicken 150g" is not valid JSON', '"[value]" is not valid JSON'],
    ["'닭가슴살 100g' 을 찾지 못했어요", "'[value]' [text]"],
    ['JSON Parse error: Unexpected token: 김', 'JSON Parse error: Unexpected token: [text]'],
    ['鶏むね肉 200g を保存できません', '[text] [n]g [text]'],
    ['weight 78.5kg on 2026-12-25 must be > 0', 'weight [n]kg on [n] must be > [n]'],
    ['code 010-1234-5678', 'code [n]'],
    ['Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123_-xyz0987654', 'Bearer [id].[id].[id]'],
    ['file:///var/mobile/Containers/Data/Application/1B2C/IMG_0012.jpg is not readable', 'file://[path] is not readable'],
    ['GET https://firestore.googleapis.com/v1/projects/p/x?key=AIzaSyA-1234567890 failed', 'GET https://firestore.googleapis.com/[path] failed'],
    ['data:image/jpeg;base64,/9j/4AAQSkZJRg== is broken', '[data] is broken'],
  ];
  for (const [raw, want] of T) assert.equal(cleanText(raw), want, raw);
  assert.ok(cleanText('가나다 '.repeat(900) + 'minsu@example.com').length <= 300);
  assert.doesNotMatch(cleanText(`${'가'.repeat(1990)} minsu@example.com`), /minsu/, '길이에 잘린 이메일 토막도 남지 않는다');
});

test('stack 은 코드 자리만 남긴다', () => {
  const e = new Error('첫 줄\n둘째 줄 김민수');
  e.stack = 'Error: 첫 줄\n둘째 줄 김민수\n    at a (address at main.jsbundle:1:10)\n    at 메모 김민수\n    ... skipping 3 frames';
  assert.equal(cleanError(e).stack, 'Error: [text]\n    at a (address at main.jsbundle:1:10)');
});

test('켜 둔 동안은 방침에 적혀 있어야 한다 — 방침 글 없이 도구만 합치거나, 시작하는 날만 바꾸면 여기서 걸린다', () => {
  if (!OBSERVE_ON) return;
  // 이 기록은 1.6(공고 2026-12-25)에서 알렸다. 공고 · 바뀐 점은 1.6 판에서, 지금 판에는 표 줄과 시작하는 날이 남아 있는지 본다
  const nowPage = readFileSync('public/privacy.html', 'utf8');
  assert.match(nowPage, /<tr><td>오류 · 비정상 종료 기록<\/td><td>오류의 종류[^\n]*2027년 1월 24일부터/);
  const privacy = readFileSync('public/privacy-1-6.html', 'utf8');
  assert.match(privacy, /<tr><td>오류 · 비정상 종료 기록<\/td><td>오류의 종류/);
  const from = privacy.match(/시행일 (\d{4}-\d{2}-\d{2})/)?.[1];
  assert.ok(from && OBSERVE_FROM >= Date.parse(`${from}T00:00:00+09:00`));
  const [y, m, d] = new Date(OBSERVE_FROM + 9 * 3600_000).toISOString().slice(0, 10).split('-').map(Number); // 한국 날짜
  assert.ok(readFileSync('public/delete-account.html', 'utf8').includes(`${y}년 ${m}월 ${d}일부터 모으는 앱의 오류`));
  // 방침 9항 — 불리한 변경은 30일 전에 공지: 공고일 + 30일보다 먼저 켜지 않는다
  const told = privacy.match(/공고 (\d{4}-\d{2}-\d{2})/)?.[1];
  assert.ok(told && OBSERVE_FROM >= Date.parse(`${told}T00:00:00+09:00`) + 30 * 86400_000, '공고 뒤 30일');
  // 방침의 다른 내용보다 늦게 시작하면 그 날짜가 방침 세 자리(모으는 정보 표 · 바뀌는 내용 글 · 바뀌는 내용 표)에 적혀 있다
  if (OBSERVE_FROM > Date.parse(`${from}T00:00:00+09:00`)) {
    const day = `${y}년 ${m}월 ${d}일부터`;
    assert.ok(privacy.split('\n').find((l) => l.includes('<tr><td>오류 · 비정상 종료 기록</td><td>오류의 종류'))?.includes(`(${day})`), '모으는 정보 표');
    assert.ok(privacy.includes(`오류 · 비정상 종료 기록은 알린 날부터 30일 뒤인 ${day} 모읍니다`), '바뀌는 내용 글');
    assert.ok(privacy.split('\n').find((l) => l.includes('<tr><td>오류 · 비정상 종료 기록</td><td>모으지 않음'))?.includes(`${day},`), '바뀌는 내용 표');
  }
});

// ─── 넣어 둔 자리 — 다른 데서 그냥 부르거나, 설정 하나가 빠지면 여기서 걸린다 ───
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(p).isDirectory() ? (n === '__tests__' ? [] : walk(p)) : /\.tsx?$/.test(n) ? [p] : [];
});

test('부품은 한 파일에서만, 있는지 본 뒤에만 부른다. 웹 묶음에는 들어가지 않는다', () => {
  const users = [...walk('app'), ...walk('src')].filter((f) => /(?:from|require\(|import\()\s*['"]expo-(?:observe|app-metrics)/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(users, ['src/services/observe.native.ts']);
  const native = readFileSync('src/services/observe.native.ts', 'utf8');
  assert.match(native, /^import type \* as ExpoObserve from 'expo-observe';$/m, '형식만 — 실행 때는 사라진다');
  assert.match(native, /has: hasNativeObserve,\n\s*load: \(\) => \(require\('expo-observe'\)/);
  assert.match(readFileSync('src/utils/nativeBuild.ts', 'utf8'), /requireOptionalNativeModule\('ExpoObserve'\) && !!requireOptionalNativeModule\('ExpoAppMetrics'\)/);
  const layout = readFileSync('app/_layout.tsx', 'utf8');
  assert.match(layout, /^import \{ reportProblem \} from '\.\.\/src\/services\/observe';/, '맨 첫 줄');
  assert.doesNotMatch(readFileSync('metro.config.js', 'utf8'), /inlineRequires/, '켜면 첫 줄에서 시작하지 않는다');
  // 화면에서 잡아서 앱이 죽지 않는 오류 — 우리가 직접 알리는 두 곳
  assert.match(layout, /reportProblem\(error, 'screen'\)/);
  assert.match(readFileSync('src/components/body/avatar3d/engine.native.ts', 'utf8'), /reportProblem\(e \?\? 'unknown', 'avatar3d'\)/);
});

test('빌드 설정 — 허락 전에는 폰이 스스로도 모으지 않고, 오류 난 줄을 읽을 수 있게 올린다', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const plugin = app.plugins.find((x: unknown) => Array.isArray(x) && x[0] === 'expo-observe');
  assert.deepEqual(plugin?.[1], { consent: 'not-granted' });
  const eas = JSON.parse(readFileSync('eas.json', 'utf8'));
  assert.equal(eas.build.production.uploadSourceMaps, true);
  assert.equal(eas.build.production.ios.uploadDebugSymbols, true);
  // 58.0 에는 허락 잠금이 없다 — `expo install --fix` 가 내려 버리면 첫 실행에 기본값으로 나간다
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const [, major, minor] = /^~(\d+)\.(\d+)\./.exec(pkg.dependencies['expo-observe'])!;
  assert.ok(Number(major) > 58 || (Number(major) === 58 && Number(minor) >= 1));
  assert.ok(pkg.expo.install.exclude.includes('expo-observe'));
});
