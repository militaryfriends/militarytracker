import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidePlanReconcile, isDocServerConfirmed, isServerConfirmed } from '../serverTruth';

test('서버 확인 — 서버에서 왔고 내 대기 쓰기가 없을 때만', () => {
  assert.equal(isServerConfirmed({ fromCache: false, hasPendingWrites: false }), true);
  assert.equal(isServerConfirmed({ fromCache: true, hasPendingWrites: false }), false); // 오프라인 캐시 답
  assert.equal(isServerConfirmed({ fromCache: false, hasPendingWrites: true }), false); // 내 쓰기가 얹힘
  assert.equal(isServerConfirmed({ fromCache: true, hasPendingWrites: true }), false);
  assert.equal(isServerConfirmed(null), false);
  assert.equal(isServerConfirmed(undefined), false);
});

test('쿼리 문서 — 쿼리는 서버 답이어도 그 문서에 대기 쓰기가 있으면 아니다', () => {
  assert.equal(isDocServerConfirmed({ fromCache: false }, { hasPendingWrites: false }), true);
  assert.equal(isDocServerConfirmed({ fromCache: false }, { hasPendingWrites: true }), false);
  assert.equal(isDocServerConfirmed({ fromCache: true }, { hasPendingWrites: false }), false);
});

const T1 = '2026-12-21T10:00:00.000Z';
const later = '2026-12-21T10:00:05.000Z';
const earlier = '2026-12-21T09:00:00.000Z';

test('S1-1 오프라인 캐시에 내 수정이 얹혀 서버본이 새것처럼 보여도 표시를 지우지 않는다', () => {
  // 캐시의 updatedAt 은 내 대기 쓰기(T1+α) — 예전엔 이걸로 '이미 올라감'이라 판단했다
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: true, serverUpdatedAt: later, confirmed: false }), 'keepLocalAndUpload');
});

test('서버가 확인한 답이 같거나 새것이면 서버본을 받는다', () => {
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: true, serverUpdatedAt: later, confirmed: true }), 'takeServer');
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: true, serverUpdatedAt: T1, confirmed: true }), 'takeServer');
});

test('서버본이 옛것 · 없음 · updatedAt 없음이면 기기본을 지키고 다시 올린다', () => {
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: true, serverUpdatedAt: earlier, confirmed: true }), 'keepLocalAndUpload');
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: false, confirmed: true }), 'keepLocalAndUpload');
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: true, serverExists: true, serverUpdatedAt: null, confirmed: true }), 'keepLocalAndUpload');
});

test('표시가 없으면 서버본 — 단 확인 안 된 "없음"으로 기기 플랜을 지우지 않는다', () => {
  assert.equal(decidePlanReconcile({ dirtyAt: null, hasLocal: true, serverExists: true, serverUpdatedAt: earlier, confirmed: false }), 'takeServer');
  assert.equal(decidePlanReconcile({ dirtyAt: null, hasLocal: true, serverExists: false, confirmed: false }), 'keepLocal');
  assert.equal(decidePlanReconcile({ dirtyAt: null, hasLocal: true, serverExists: false, confirmed: true }), 'takeServer');
  assert.equal(decidePlanReconcile({ dirtyAt: null, hasLocal: false, serverExists: false, confirmed: false }), 'takeServer');
});

test('표시는 있는데 기기 플랜이 없으면 서버본(예전과 같다)', () => {
  assert.equal(decidePlanReconcile({ dirtyAt: T1, hasLocal: false, serverExists: true, serverUpdatedAt: earlier, confirmed: false }), 'takeServer');
});
