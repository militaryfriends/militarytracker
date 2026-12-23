/**
 * 서버 답 없이 열 때 온보딩부터 보낼까(12/21 5차 · 통14)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRecentAccount, onboardFirst, onboardedKey, NEW_ACCOUNT_MS } from '../newAccount';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 21, 10, 0, 0);
/** Firebase Auth 가 주는 모양(UTC 날짜 글자) */
const createdAgo = (ms: number) => new Date(NOW - ms).toUTCString();

test('방금 가입한 계정 — 10분 안', () => {
  assert.equal(NEW_ACCOUNT_MS, 10 * MIN);
  assert.equal(isRecentAccount(createdAgo(0), NOW), true);
  assert.equal(isRecentAccount(createdAgo(9 * MIN), NOW), true);
  assert.equal(isRecentAccount(createdAgo(10 * MIN), NOW), false);
  assert.equal(isRecentAccount(createdAgo(3 * 24 * 60 * MIN), NOW), false);
  // 읽을 수 없으면 방금 가입한 계정이 아니다(홈으로)
  assert.equal(isRecentAccount(undefined, NOW), false);
  assert.equal(isRecentAccount(null, NOW), false);
  assert.equal(isRecentAccount('', NOW), false);
  assert.equal(isRecentAccount('아님', NOW), false);
  assert.equal(isRecentAccount(createdAgo(MIN), Number.NaN), false);
});

test('오래된 계정은 서버 답이 없어도 홈으로(온보딩을 마친 것으로 본다)', () => {
  assert.equal(onboardFirst({ serverMissing: false, creationTime: createdAgo(60 * MIN), onboardedHere: false }, NOW), false);
  assert.equal(onboardFirst({ serverMissing: false, creationTime: createdAgo(60 * MIN), onboardedHere: true }, NOW), false);
});

test('방금 가입한 계정은 온보딩부터 — 새 가입자가 빈 홈으로 가지 않게(12/21 수정 그대로)', () => {
  assert.equal(onboardFirst({ serverMissing: false, creationTime: createdAgo(2 * MIN), onboardedHere: false }, NOW), true);
});

test('통14 — 가입 10분 안에 온보딩을 마치고 다시 로그인한 계정은 홈으로(예전엔 문서가 올 때까지 온보딩이 다시 열렸다)', () => {
  assert.equal(onboardFirst({ serverMissing: false, creationTime: createdAgo(2 * MIN), onboardedHere: true }, NOW), false);
  assert.equal(onboardFirst({ serverMissing: false, creationTime: createdAgo(9 * MIN), onboardedHere: true }, NOW), false);
});

test('서버가 문서 없음을 확인했으면 표시가 있어도 온보딩부터(문서가 지워진 계정)', () => {
  assert.equal(onboardFirst({ serverMissing: true, creationTime: createdAgo(2 * MIN), onboardedHere: true }, NOW), true);
  assert.equal(onboardFirst({ serverMissing: true, creationTime: createdAgo(60 * MIN), onboardedHere: true }, NOW), true);
  assert.equal(onboardFirst({ serverMissing: true, creationTime: undefined, onboardedHere: false }, NOW), true);
});

test('표시의 열쇠는 계정마다 다르다', () => {
  assert.equal(onboardedKey('abc'), 'mt-onboarded:abc');
  assert.notEqual(onboardedKey('a'), onboardedKey('b'));
});
