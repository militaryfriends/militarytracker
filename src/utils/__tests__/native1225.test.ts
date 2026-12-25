/** 새 빌드에만 들어가는 것(12/25) — 설정에 적은 파일이 실제로 있고, 코드가 부르는 이름과 맞는지 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const plugin = (name: string): Record<string, unknown> => {
  const hit = (app.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === name) as [string, Record<string, unknown>] | undefined;
  assert.ok(hit, `${name} 설정이 있다`);
  return hit[1];
};
const reminders = readFileSync('src/services/reminders.ts', 'utf8');

test('휴식 끝 소리: 설정에 적은 파일이 있고, 코드가 부르는 이름과 같다', () => {
  const sounds = plugin('expo-notifications').sounds as string[];
  assert.equal(sounds.length, 1);
  assert.ok(existsSync(sounds[0]), sounds[0]);
  const base = sounds[0].split('/').pop();
  assert.match(reminders, new RegExp(`REST_SOUND = '${base}'`));
  // 알림 소리는 짧아야 한다 — 1초 남짓(44.1kHz 16비트 모노면 약 88KB/초)
  assert.ok(statSync(sounds[0]).size < 200_000);
  // 안드로이드 res/raw 이름 규칙: 소문자 · 숫자 · 밑줄만
  assert.match(String(base), /^[a-z0-9_]+\.wav$/);
});

test('휴식 끝 소리: 소리 파일이 든 빌드에서만 쓰고, 그때는 새 채널을 쓴다', () => {
  assert.equal(app.extra.nativeParts.restSound, true);
  assert.match(reminders, /const restSound = \(\): boolean => REST_SOUND_ON && hasNativePart\('restSound'\)/);
  assert.match(reminders, /CH_REST_SOUND = 'rest-v2'/);
  // 예약하는 두 알림 모두 고른 채널로 — 옛 채널 이름을 그대로 적으면 소리가 안 바뀐다
  assert.equal(reminders.match(/channelId: restChannel\(\)/g)?.length, 2);
  assert.doesNotMatch(reminders, /channelId: CH_REST\b/);
});

test('알림 아이콘: 파일이 있고 작다', () => {
  const icon = plugin('expo-notifications').icon as string;
  assert.ok(existsSync(icon), icon);
  assert.ok(statSync(icon).size < 20_000);
});

test('움직임 감지 부품은 권한 창이 뜨는 것을 넣지 않는다', () => {
  assert.equal(plugin('expo-sensors').motionPermission, false);
  assert.ok((app.android.blockedPermissions as string[]).includes('android.permission.ACTIVITY_RECOGNITION'));
  assert.equal(app.ios.infoPlist.NSMotionUsageDescription, undefined);
});

test('옛 빌드가 같은 코드를 받아도 안 깨진다: 새 부품은 코드에서 바로 import 하지 않는다', () => {
  // expo-speech · expo-sensors · expo-clipboard 는 1.1.3 까지의 빌드에 없다 — 쓰는 화면을 만들 때 requireOptionalNativeModule 로 확인하고 부른다
  for (const name of ['expo-speech', 'expo-sensors', 'expo-clipboard', 'expo-live-activity', 'expo-web-browser']) {
    assert.doesNotMatch(reminders, new RegExp(`from '${name}'`));
  }
});
