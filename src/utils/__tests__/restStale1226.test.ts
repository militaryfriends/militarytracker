/**
 * 끝난 휴식의 '휴식 중 · 오전 2:16:18에 끝나요' 한 줄이 알림 목록에 남던 것(12/26 에뮬레이터, 안드로이드 15).
 * 화면을 끄면 폰이 앱을 얼려 두어 그 시각에 한 줄을 고쳐 줄 코드가 돌지 않았고, 폰이 앱을 내렸다 다시 띄우면 뒷정리도 돌지 않았다.
 * 실제 알림이 바뀌는지는 기기에서 본다. 여기서는 맡기고 거두는 순서를 소스로 확인한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
const reminders = read('src/services/reminders.ts');
const cut = (from: string, to: string) => {
  const a = reminders.indexOf(from);
  const b = reminders.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `${from} … ${to}`);
  return reminders.slice(a, b);
};
const show = cut('export async function showWorkoutNotice(', 'export async function clearWorkoutNotice(');
const clear = cut('export async function clearWorkoutNotice(', 'export async function clearStaleWorkoutNotices(');
const swap = cut('async function swapAtRestEnd(', 'async function dropSwap(');

test('끝나는 시각에 바꿔 끼울 한 줄: 같은 이름 · 조용한 채널 · 다음 세트 차례', () => {
  assert.match(swap, /identifier: LIVE_ID,/);
  assert.match(swap, /title: keepWords\(tr\('운동 중 · 다음 세트 차례'\)\)/);
  assert.match(swap, /sound: false,/);
  assert.match(swap, /data: \{ tag: LIVE_TAG \}/);
  assert.match(swap, /trigger: \{ type: n\.SchedulableTriggerInputTypes\.TIME_INTERVAL, seconds: left, channelId: CH_LIVE \}/);
  // 곧 끝나는 휴식에는 맡기지 않는다(맡기는 사이에 끝난다)
  assert.match(swap, /if \(left < 2\) return;/);
});

test('쉬는 중 한 줄을 띄운 뒤에 맡긴다: 안드로이드, 스스로 줄어드는 부품이 없을 때만', () => {
  const present = show.indexOf('await n.scheduleNotificationAsync({');
  const hand = show.indexOf('await swapAtRestEnd(');
  assert.ok(present > 0 && hand > present);
  assert.match(show, /if \(o\.kind === 'rest' && o\.endsAt && !count && Platform\.OS === 'android' && seq === liveSeq\) \{/);
  // 버튼은 '다음 세트 차례' 한 줄과 같다: 한 번에 기록되는 세트면 [세트 완료] [+30초]
  assert.match(show, /await swapAtRestEnd\(n, o\.endsAt, o\.body, cats && o\.oneTap \? CAT_SET : null\);/);
  // 맡기는 사이에 한 줄을 지웠으면 맡긴 것도 거둔다
  assert.match(show, /if \(seq !== liveSeq\) await dropSwap\(n\);/);
});

test('한 줄을 새로 띄우기 전에 앞의 것을 거둔다(휴식을 늘림 · 건너뜀 · 세트 기록)', () => {
  const drop = show.indexOf('await dropSwap(n);');
  const present = show.indexOf('await n.scheduleNotificationAsync({');
  assert.ok(drop > 0 && drop < present);
});

test('한 줄을 지울 때 맡긴 것도 거둔다(앱으로 돌아옴 · 운동 끝 · 버림)', () => {
  assert.match(clear, /await dropSwap\(n\);\s+await n\.dismissNotificationAsync\(LIVE_ID\)/);
  assert.match(reminders, /async function dropSwap\(n: N\): Promise<void> \{\s+await n\.cancelScheduledNotificationAsync\(LIVE_ID\)/);
});

test('폰이 앱을 내렸다 다시 띄웠을 때: 운동 화면이 뜨면서 남은 한 줄을 지운다', () => {
  const sp = read('src/components/SessionPlayer.tsx');
  const eff = sp.slice(sp.indexOf("if (AppState.currentState !== 'background') void clearWorkoutNotice();"));
  assert.ok(eff.length > 0 && eff.indexOf("AppState.addEventListener('change'") > 0);
  // 끝내거나 버려 화면이 사라질 때의 뒷정리는 그대로
  assert.match(sp, /return \(\) => \{ sub\.remove\(\); void clearWorkoutNotice\(\); \};/);
  assert.match(sp, /useEffect\(\(\) => \(\) => \{ void cancelRestAlert\(\); \}, \[\]\);/);
});

test('운동이 없는데 남은 운동 알림: 저장된 운동을 다 읽은 뒤, 운동이 없을 때만 치운다', () => {
  const stale = cut('export async function clearStaleWorkoutNotices(', 'export function onWorkoutAction(');
  assert.match(stale, /await clearWorkoutNotice\(\);\s+await cancelRestAlert\(\);/);
  const tabs = read('app/tabs/_layout.tsx');
  assert.match(tabs, /const sweep = \(\) => \{ if \(!useAppStore\.getState\(\)\.session\) void clearStaleWorkoutNotices\(\); \};/);
  assert.match(tabs, /if \(useAppStore\.persist\.hasHydrated\(\)\) \{ sweep\(\); return; \}\s+return useAppStore\.persist\.onFinishHydration\(sweep\);/);
});

test('바꿔 끼우는 한 줄의 글은 사전에 이미 있다(새 글 없음)', () => {
  for (const lang of ['en', 'ja', 'zh']) {
    const dict = JSON.parse(read(`src/i18n/${lang}/ui.json`)) as Record<string, string>;
    assert.ok(dict['운동 중 · 다음 세트 차례'], lang);
    assert.ok(dict['운동 중'], lang);
  }
});
