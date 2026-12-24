/**
 * 쉬는 동안 화면 켜 두기(12/24) — 저장값과 '언제까지'의 규칙, 화면 코드의 배선.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { awakeUntil, REST_AWAKE_DEFAULT_ON, REST_AWAKE_GRACE_MS, restAwakeFromSaved } from '../restAwake';

const T = 1_800_000_000_000;

test('저장값: 끈 사람만 끔, 처음은 켬', () => {
  assert.equal(REST_AWAKE_DEFAULT_ON, true);
  assert.equal(restAwakeFromSaved(null), true);
  assert.equal(restAwakeFromSaved('on'), true);
  assert.equal(restAwakeFromSaved('off'), false);
  assert.equal(restAwakeFromSaved('??'), true);
});

test('휴식 중이면 휴식 끝 + 1분까지', () => {
  assert.equal(REST_AWAKE_GRACE_MS, 60_000);
  assert.equal(awakeUntil(0, T + 90_000, null, T), T + 90_000 + 60_000);
  // ±15초로 바뀌면 새 끝 시각을 따른다
  assert.equal(awakeUntil(T + 150_000, T + 105_000, T + 90_000, T + 10_000), T + 105_000 + 60_000);
});

test('휴식이 제 시간에 끝나면 앞서 정한 시각 그대로, 건너뛰면 지금 + 1분', () => {
  const until = T + 90_000 + 60_000;
  // 제 시간에 끝남: 앞 휴식의 끝이 이미 지났다
  assert.equal(awakeUntil(until, null, T + 90_000, T + 90_500), until);
  // 건너뜀: 앞 휴식의 끝이 아직 앞에 있다
  assert.equal(awakeUntil(until, null, T + 90_000, T + 20_000), T + 20_000 + 60_000);
});

test('운동을 시작하고 첫 세트 전에는 켜 두지 않는다', () => {
  assert.equal(awakeUntil(0, null, null, T), 0);
});

test('운동 화면: 훅은 이른 반환보다 앞, 떠날 때 끈다', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  const hook = src.indexOf('const restAwakeOn = useRestAwake();');
  assert.ok(hook > 0 && hook < src.indexOf('if (!session) return null;'));
  assert.match(src, /awakeTo\.current = awakeUntil\(awakeTo\.current, restEndsAt, awakePrevEnd\.current, now\);/);
  assert.match(src, /if \(!hasSession \|\| !restAwakeOn\) \{[\s\S]{0,120}screenAwake\(false\);/);
  assert.match(src, /useEffect\(\(\) => \(\) => \{\s*if \(awakeTimer\.current\) clearTimeout\(awakeTimer\.current\);\s*screenAwake\(false\);\s*\}, \[\]\);/);
});

test('서비스: 네이티브 모듈이 있는 빌드에서만 처음 쓸 때 불러온다(웹 · 없는 빌드는 건너뛴다)', () => {
  const src = readFileSync('src/services/restAwake.ts', 'utf8');
  assert.doesNotMatch(src, /^import .* from 'expo-keep-awake'/m);
  // require 앞에서 모듈이 있는지 먼저 본다 — 없는 빌드의 require 는 try/catch 로 못 막는다
  const guard = src.indexOf("if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoKeepAwake')) return (mod = null);");
  const req = src.indexOf("mod = require('expo-keep-awake') as K;");
  assert.ok(guard > 0 && req > guard);
  // 켜기가 거절되면 표시를 되돌린다
  assert.match(src, /catch\(\(\) => \{ if \(on\) awake = false; \}\)/);
});

test('설정: 칸과 사전', () => {
  const src = readFileSync('app/profile/settings.tsx', 'utf8');
  assert.match(src, /<Text style=\{s\.setTitle\}>쉬는 동안 화면 켜 두기<\/Text>/);
  assert.match(src, /setRestAwake\(v\);/);
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    assert.ok(d['쉬는 동안 화면 켜 두기'], lang);
    assert.ok(d['세트를 기록하면 휴식이 끝나고 1분 뒤까지 화면이 꺼지지 않아요.'], lang);
  }
  assert.match(readFileSync('app/_layout.tsx', 'utf8'), /restoreRestAwake\(\)/);
});
