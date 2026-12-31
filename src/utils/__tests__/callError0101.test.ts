/** 서버가 붐빌 때 앱이 하는 말과 다시 부르기(2027-01-01) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CALL_BUSY, CALL_OFFLINE, askAgain, callText, callWhy, serverSaid } from '../callError';
import { socialWhy } from '../socialLogin';

const err = (code: string, message: string, details?: unknown) => Object.assign(new Error(message), { code: `functions/${code}`, details });

test('SDK 가 넣은 영어 낱말은 회원에게 보이지 않는다', () => {
  for (const e of [err('internal', 'internal'), err('internal', 'INTERNAL'), err('resource-exhausted', 'resource-exhausted'), err('unavailable', 'unavailable'), err('deadline-exceeded', 'deadline-exceeded'), null, 'x']) {
    assert.equal(serverSaid(e), null);
    assert.match(callText(e, '확인하지 못했어요.'), /[가-힣]/);
  }
  assert.equal(callText(err('failed-precondition', '대기자 명단에서 이 번호를 찾지 못했습니다.'), 'x'), '대기자 명단에서 이 번호를 찾지 못했습니다.');
});

test('붐빔 · 인터넷 끊김 · 하루 한도를 가른다', () => {
  assert.equal(callWhy(err('resource-exhausted', 'resource-exhausted')), 'busy');
  assert.equal(callWhy(err('unavailable', 'unavailable')), 'busy');
  assert.equal(callWhy(err('resource-exhausted', '오늘은 더 이상 코드를 입력할 수 없습니다.')), 'server');
  assert.equal(callWhy(err('resource-exhausted', 'x', { reason: 'photo_quota_exceeded' })), 'server');
  assert.equal(callWhy(err('internal', 'internal')), 'offline');
  assert.equal(callWhy(err('internal', 'INTERNAL')), 'server');
  assert.equal(callText(err('unavailable', 'unavailable'), 'x'), CALL_BUSY);
  assert.equal(callText(err('internal', 'internal'), 'x'), CALL_OFFLINE);
});

test('붐빔만 다시 부르고, 함수가 던진 것 · 끊김은 한 번에 끝낸다', async () => {
  const run = async (e: unknown, okAt = 99) => {
    let n = 0;
    const out = await askAgain(async () => { n++; if (n >= okAt) return 'ok'; throw e; }, [1, 1]).catch(() => 'fail');
    return [out, n];
  };
  assert.deepEqual(await run(err('resource-exhausted', 'resource-exhausted'), 3), ['ok', 3]);
  assert.deepEqual(await run(err('resource-exhausted', 'resource-exhausted')), ['fail', 3]);
  assert.deepEqual(await run(err('internal', 'internal')), ['fail', 1], '이미 처리됐을 수 있어 다시 부르지 않는다');
  assert.deepEqual(await run(err('failed-precondition', '대기자 명단에서 이 번호를 찾지 못했습니다.')), ['fail', 1]);
});

test('사진 기록: 사람이 몰린 것을 오늘 다 썼다고 말하지 않는다 · 가입이 몰린 것도 따로 말한다', () => {
  const s = readFileSync('src/services/mealService.ts', 'utf8');
  assert.match(s, /'functions\/resource-exhausted' && d\?\.reason/);
  assert.equal(socialWhy('auth/quota-exceeded'), 'crowded');
  assert.equal(socialWhy('auth/too-many-requests'), 'crowded');
});
