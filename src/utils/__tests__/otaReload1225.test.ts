/** 코드푸시로 앱을 다시 켤 때 폰이 덮는 화면(12/25) — 정하지 않으면 흰 바탕에 파란 동그라미가 뜬다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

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
