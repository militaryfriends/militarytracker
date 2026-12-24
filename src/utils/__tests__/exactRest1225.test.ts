import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exactWay, offerExactNow } from '../exactRest';

test('제시간 알림 안내는 아직 늦게 울리는 안드로이드에서만 나온다', () => {
  const off = { granted: false, canAskAgain: true };
  assert.equal(exactWay('android', true, off), 'switch', '권한을 넣은 빌드 — 스위치 하나');
  assert.equal(exactWay('android', true, { granted: false, canAskAgain: false }), 'battery', '권한이 없는 지금 빌드 — 배터리 › 제한 없음');
  assert.equal(exactWay('ios', true, off), null, '아이폰은 원래 제시간에 울린다');
  assert.equal(exactWay('android', false, off), null, '알림 자체가 꺼져 있으면 그 안내가 먼저');
  assert.equal(exactWay('android', true, { granted: true, canAskAgain: true }), null, '이미 켰다');
  assert.equal(exactWay('android', true, null), null);
});

test('배터리 길은 설정 화면을 열기 전에 돌아오는 것부터 듣는다', () => {
  const src = readFileSync('src/services/reminders.ts', 'utf8');
  const body = src.slice(src.indexOf('export async function turnOnExactRest'), src.indexOf('export async function offerExactRest'));
  const listen = body.indexOf("addEventListener('change'");
  const open = body.indexOf('Linking.openSettings()');
  assert.ok(listen > 0 && listen < open && open < body.indexOf('getExactAlarmPermissionsAsync'), '먼저 듣고 → 열고 → 돌아온 뒤에 확인');
  assert.ok(body.includes('sub.remove()'), '한 번 듣고 끊는다');
});

test('묻는 때는 쉬는 동안 나가 본 사람의 다음 휴식이 시작될 때뿐', () => {
  const all = { leftInRest: true, newRest: true, appActive: true };
  assert.equal(offerExactNow(all), true);
  assert.equal(offerExactNow({ ...all, leftInRest: false }), false, '나가 본 적이 없으면 필요 없는 말');
  assert.equal(offerExactNow({ ...all, newRest: false }), false, '±15초를 눌렀을 뿐인데 묻지 않는다');
  assert.equal(offerExactNow({ ...all, appActive: false }), false, '알림의 [세트 완료]로 시작된 휴식 — 화면을 안 보고 있다');
});

test('한 번 물었으면 다시 묻지 않고, 켜고 돌아오면 지금 휴식부터 다시 예약한다', () => {
  const src = readFileSync('src/services/reminders.ts', 'utf8');
  const body = src.slice(src.indexOf('export async function offerExactRest'), src.indexOf('// ─── 상단바에서 운동 이어 가기'));
  const get = body.indexOf('getItem(`${EXACT_ASKED}-${way}`)');
  const set = body.indexOf('setItem(`${EXACT_ASKED}-${way}`');
  assert.ok(get > 0 && get < set && set < body.indexOf('showAlert('), '창을 띄우기 전에 적어 둔다');
  assert.ok(/if \(on\) rebook\(\)/.test(body));
  const player = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.ok(player.includes('if (prevRestEnd.current === restEndsAt) book();'), '그 사이 휴식이 바뀌었으면 옛 시각으로 되돌리지 않는다');
});
