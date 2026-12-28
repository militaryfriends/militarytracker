/** 워치 · 건강 앱 연동은 프리미엄부터(12/25 대표 '연동은 프리미엄부터 가자') */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { isMaxFeature, isProFeature } from '../../config/entitlements';

const read = (p: string): string => readFileSync(p, 'utf8');

test('연동은 유료 기능이고 MAX 전용은 아니다 — PREMIUM부터 열린다', () => {
  assert.equal(isProFeature('health_sync'), true);
  assert.equal(isMaxFeature('health_sync'), false);
});

test('서버와 열쇠가 같다(서버는 막을 것이 없어 이름만 맞춘다)', () => {
  assert.match(read('functions/src/entitlement.ts'), /\| 'nutrition' \| 'health_sync';/);
});

test('무료면 읽고 쓰기가 멈춘다 — 모든 읽기 · 보내기가 거치는 healthOn 이 구독을 본다', () => {
  const src = read('src/services/health/index.ts');
  assert.match(src, /return !!impl\.kind && !!uid && s\.on && s\.uid === uid && healthAllowed\(\);/);
  assert.match(src, /u\?\.role === 'admin' \|\| isProSub\(normalizeSub\(u\?\.sub\)\)/);
});

test('화면: 무료 회원에게는 연결 버튼 대신 구독으로 가는 버튼, 가입 때는 건강 앱을 묻지 않는다', () => {
  const screen = read('app/profile/health.tsx');
  assert.match(screen, /const allowed = useEntitlement\(\)\.can\('health_sync'\);/);
  const locked = /\{!allowed \? \(([\s\S]*?)\) : !on \? \(/.exec(screen)?.[1] ?? '';
  assert.match(locked, /router\.push\('\/subscribe\?f=health_sync'\)/);
  assert.doesNotMatch(locked, /onPress=\{connect\}/);
  assert.match(read('src/components/onboard/OnboardFlow.tsx'), /!!healthKind && healthAllowed\(\) && !healthOn\(user\?\.uid\)/);
  assert.match(read('app/subscribe.tsx'), /\['워치 · 건강 앱 연동', \[false, true, true\]\]/);
});
