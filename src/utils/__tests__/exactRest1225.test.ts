import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exactOff, offerExactNow } from '../exactRest';

test('제시간 알림 안내는 켤 수 있는 안드로이드에서만 나온다', () => {
  const off = { granted: false, canAskAgain: true };
  assert.equal(exactOff('android', true, off), true);
  assert.equal(exactOff('ios', true, off), false, '아이폰은 원래 제시간에 울린다');
  assert.equal(exactOff('android', false, off), false, '알림 자체가 꺼져 있으면 그 안내가 먼저');
  assert.equal(exactOff('android', true, { granted: true, canAskAgain: true }), false, '이미 켰다');
  assert.equal(exactOff('android', true, { granted: false, canAskAgain: false }), false, '권한을 안 넣은 지금 빌드 — 켤 화면이 없다');
  assert.equal(exactOff('android', true, null), false);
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
  assert.ok(body.indexOf('getItem(EXACT_ASKED)') > 0 && body.indexOf('setItem(EXACT_ASKED') < body.indexOf('showAlert('), '창을 띄우기 전에 적어 둔다');
  assert.ok(/if \(on\) rebook\(\)/.test(body));
  const player = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.ok(player.includes('if (prevRestEnd.current === restEndsAt) book();'), '그 사이 휴식이 바뀌었으면 옛 시각으로 되돌리지 않는다');
});
