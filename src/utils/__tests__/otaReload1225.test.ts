/** 코드푸시로 앱을 다시 켤 때 폰이 덮는 화면(12/25) — 정하지 않으면 흰 바탕에 파란 동그라미가 뜬다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { deferOtaOn } from '../otaDefer';

test('다시 켜는 화면의 바탕과 동그라미 색을 앱 색으로 정한다', () => {
  const src = readFileSync('src/components/OtaUpdater.native.tsx', 'utf8');
  const calls = src.match(/Updates\.reloadAsync\([^\n]*/g) ?? [];
  assert.equal(calls.length, 1);
  assert.match(calls[0], /backgroundColor: colors\.bg/);
  assert.match(calls[0], /color: colors\.ink/);
});

test('그 두 색은 폰이 읽을 수 있는 #RRGGBB 꼴이다', () => {
  const pal = JSON.parse(readFileSync('src/theme/palette.json', 'utf8')) as Record<string, { bg: string; ink: string }>;
  for (const mode of ['dark', 'light']) {
    assert.match(pal[mode].bg, /^#[0-9A-Fa-f]{6}$/, mode);
    assert.match(pal[mode].ink, /^#[0-9A-Fa-f]{6}$/, mode);
  }
});

/** apply 의 몸통을 그대로 꺼내 돌려 본다 — 부품을 못 그리는 시험이라, 바깥 것만 가짜로 준다 */
function makeApply(opt: { session?: boolean; path?: string; reload: () => Promise<void>; timers: (() => void)[] }) {
  const src = readFileSync('src/components/OtaUpdater.native.tsx', 'utf8').replace(/\r\n/g, '\n');
  const body = /const apply = async \(show: boolean\) => \{\n([\s\S]*?)\n {4}\};\n/.exec(src)?.[1];
  assert.ok(body, 'apply 를 못 찾음');
  const st = { session: !!opt.session, summary: false };
  const pendingRequired = { current: false };
  const path = { current: opt.path ?? '/tabs/home' };
  const fn = new Function('useAppStore', 'deferOtaOn', 'pathRef', 'pendingRequired', 'reloading', 'setTimeout', 'RELOAD_RETRY_MS', 'setApplying', 'Updates', 'colors',
    `return async (show) => {\n${body}\n};`) as (...a: unknown[]) => (show: boolean) => Promise<void>;
  const apply = fn({ getState: () => st }, deferOtaOn, path, pendingRequired, { current: false },
    (f: () => void) => { opt.timers.push(f); return 0; }, 1, () => {}, { reloadAsync: opt.reload }, { bg: '#000000', ink: '#FFFFFF' });
  return { apply, st, pendingRequired, path };
}

test('여러 곳이 한꺼번에 불러도 다시 켜기는 한 번만(12/26)', async () => {
  let n = 0;
  const { apply } = makeApply({ timers: [], reload: async () => { n += 1; } });
  await Promise.all([apply(true), apply(true), apply(false), apply(true)]);
  assert.equal(n, 1);
});

test('다시 켜기가 실패하면 다음에 또 부를 수 있다', async () => {
  let n = 0;
  const { apply } = makeApply({ timers: [], reload: async () => { n += 1; if (n === 1) throw new Error('x'); } });
  await apply(true);
  await apply(true);
  assert.equal(n, 2);
});

test('불렀는데 다시 켜지지 않았으면 시간이 지난 뒤 또 부를 수 있다', async () => {
  let n = 0;
  const timers: (() => void)[] = [];
  const { apply } = makeApply({ timers, reload: async () => { n += 1; } });
  await apply(true);
  await apply(true);
  assert.equal(n, 1);
  timers.forEach((f) => f());
  await apply(true);
  assert.equal(n, 2);
});

test('운동 중에 미룬 것은 다시 켜기로 치지 않는다 — 끝난 뒤 그대로 적용된다', async () => {
  let n = 0;
  const h = makeApply({ session: true, timers: [], reload: async () => { n += 1; } });
  await h.apply(true);
  assert.equal(n, 0);
  assert.equal(h.pendingRequired.current, true);
  h.st.session = false;
  await h.apply(true);
  assert.equal(n, 1);
});

test('가입하던 사람이 결과를 보거나 목표 몸을 고르는 중이면, 모두 적용이 눌려도 홈에 닿을 때까지 미룬다(12/26)', async () => {
  let n = 0;
  const h = makeApply({ path: '/project/analysis', timers: [], reload: async () => { n += 1; } });
  for (const p of ['/project/analysis', '/project/compare', '/project', '/onboard', '/project/start', '/subscribe']) {
    h.path.current = p;
    h.pendingRequired.current = false;
    await h.apply(true);
    assert.equal(n, 0, p);
    assert.equal(h.pendingRequired.current, true, p);
  }
  h.path.current = '/tabs/home';
  await h.apply(true);
  assert.equal(n, 1);
});
