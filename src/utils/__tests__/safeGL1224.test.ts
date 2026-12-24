/**
 * 3D 준비 중에 화면을 넘기면 앱 전체가 빈 화면이 되거나(1) 3D 가 앱을 다시 켤 때까지 꺼지던 것(2) — 12/24
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contextGone, guardSurfaceCreate, hasContext } from '../../components/body/avatar3d/safeGL';

const g = globalThis as { __EXGLContexts?: Record<string, unknown> };
/** expo-gl GLView 가 하는 일 그대로 — 판을 찾아 바로 손을 댄다 */
const makeView = () => {
  const log: string[] = [];
  const v = {
    _onSurfaceCreate: (e: { nativeEvent: { exglCtxId: number } }) => {
      (g.__EXGLContexts![String(e.nativeEvent.exglCtxId)] as { __expoSetLogging: unknown }).__expoSetLogging = () => {};
      log.push(`판 ${e.nativeEvent.exglCtxId}`);
    },
  };
  return { v, log };
};
const ev = (id: number) => ({ nativeEvent: { exglCtxId: id } });

test('판이 있으면 그대로 지나간다', () => {
  g.__EXGLContexts = { 3: {} };
  const { v, log } = makeView();
  guardSurfaceCreate(v);
  v._onSurfaceCreate(ev(3));
  assert.deepEqual(log, ['판 3']);
});

test('판이 이미 치워진 알림은 오류 없이 건너뛰고, 다시 보여 새 판이 오면 그때 그린다', () => {
  g.__EXGLContexts = {};
  const raw = makeView();
  assert.throws(() => raw.v._onSurfaceCreate(ev(7)), TypeError); // 감싸기 전 = 앱 전체가 빈 화면이던 그 오류
  const { v, log } = makeView();
  guardSurfaceCreate(v);
  assert.doesNotThrow(() => v._onSurfaceCreate(ev(7)));
  assert.deepEqual(log, []);
  g.__EXGLContexts[8] = {};
  v._onSurfaceCreate(ev(8));
  assert.deepEqual(log, ['판 8']);
  delete g.__EXGLContexts;
  assert.equal(hasContext(8), false);
  assert.doesNotThrow(() => v._onSurfaceCreate(ev(8)));
});

test('그리는 도중 판이 치워진 것과 진짜 고장을 가른다', () => {
  const base = { FRAGMENT_SHADER: 0x8b30, MEDIUM_FLOAT: 0x8df1 };
  const alive = { ...base, getShaderPrecisionFormat: () => ({ rangeMin: 15, rangeMax: 15, precision: 10 }) };
  const gone = { ...base, getShaderPrecisionFormat: () => undefined };
  const boom = { ...base, getShaderPrecisionFormat: () => { throw new Error('x'); } };
  type GL = Parameters<typeof contextGone>[0];
  assert.equal(contextGone(alive as unknown as GL), false);
  assert.equal(contextGone(gone as unknown as GL), true);
  assert.equal(contextGone(boom as unknown as GL), true);
});

test('expo-gl 이 아직 같은 이름으로 알림을 받고, 앱의 3D 화면은 안전판을 쓴다', () => {
  assert.match(readFileSync('node_modules/expo-gl/src/GLView.tsx', 'utf8'), /_onSurfaceCreate = \(/);
  const src = readFileSync('src/components/body/avatar3d/Avatar3D.tsx', 'utf8');
  assert.match(src, /guardSurfaceCreate\(this/);
  // 고장 표시(markBroken)보다 먼저 판이 치워졌는지 본다
  assert.match(src, /if \(contextGone\(gl\)\) return;\s+markBroken\(e\);/);
});
