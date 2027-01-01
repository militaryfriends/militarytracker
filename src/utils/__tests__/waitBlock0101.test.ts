/** 사전 신청을 이미 다른 계정이 받았을 때(2027-01-01) : 서버는 까닭을 주고, 앱은 말해 주고 더 묻지 않는다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

test('서버: 다른 계정이 받은 신청은 오류로 끝내지 않고 까닭을 얹어 보통 답을 준다', () => {
  const s = read('functions/src/subscription.ts');
  assert.match(s, /claimByEmail\(uid, req\.auth\?\.token\?\.email, acc\.sub, req\.data\.v\)\.catch\(\(e\) => \{\s+if \(\(e as HttpsError\)\.code !== 'already-exists'\) throw e;\s+waitlistBlock = blockOf\(e\);\s+return null;/);
  assert.match(s, /\.\.\.\(waitlistBlock \? \{ waitlistBlock \} : \{\}\)/);
  const w = read('functions/src/waitlist.ts');
  assert.match(w, /reason: `waitlist_\$\{block\}`/);
  assert.match(w, /r === 'waitlist_other' \? 'other' : r === 'waitlist_spent' \? 'spent' : undefined/);
  // 어느 계정인지는 답에 넣지 않는다
  assert.doesNotMatch(s, /waitlistBlock[^;]*claimedBy/);
});

test('앱: 까닭을 들었으면 세 번 더 묻지 않고, 홈과 번호 창이 그 말을 한다. 로그아웃은 설정에서', () => {
  const b = read('src/services/billingService.ts');
  assert.match(b, /if \(opts\?\.claim\) setWaitBlock\(uid, d\?\.waitlistBlock\);/);
  assert.match(b, /const why = opts\?\.claim \? blockInError\(e\) : null;/);
  const s = read('src/services/session.ts');
  assert.ok(s.indexOf('if (waitBlockOf(u.uid)) return;') > 0 && s.indexOf('if (waitBlockOf(u.uid)) return;') < s.indexOf('if (wlAgain < WL_AGAIN_MAX'));
  const n = read('src/components/WaitlistNote.tsx');
  assert.match(n, /return block \? <BlockNote why=\{block\} \/> : <AskNote/);
  assert.match(n, /router\.push\('\/profile\/settings'\)/);
  assert.doesNotMatch(n, /logoutUser/);
  const p = read('src/components/WaitlistPhone.tsx');
  assert.match(p, /setHelp\(why === 'other' \? 'taken' : why\);/);
  assert.match(p, /block === 'other' \? '로그인한 이메일의 사전 신청은 이미 다른 계정에서 확인됐어요\.'/);
});
