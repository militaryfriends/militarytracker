/** 관리자 탭 개선(2027-01-01) — 명단 CSV 읽기, 화면이 지켜야 할 것 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeCsv, toRows } from '../csvText';

const read = (p: string) => readFileSync(p, 'utf8');

test('명단 CSV: 기준일 끝까지는 3개월, 그 뒤는 1개월. 연락처가 없는 줄은 세지 않는다', () => {
  const r = toRows('\ufeff이메일,휴대폰 번호,신청일\na@x.kr,010-1111-2222,2026-10-31 23:59:00+09:00\n,01033334444,2026-11-01 00:00:01+09:00\n,,2026-11-02 10:00:00+09:00\n"b@x.kr","010 5555 6666",\n', '2026-10-31');
  assert.deepEqual([r.rows.length, r.long, r.short], [3, 2, 1]);
  assert.deepEqual(r.rows.map((x) => x.days), [90, 30, 90]);
  assert.deepEqual(toRows('아무 글', '2026-10-31').rows, []);
  assert.deepEqual(toRows('이름,나이\n가,3', '2026-10-31').rows, []);
});

test('엑셀이 저장한 한국어 CSV(CP949)도 읽는다', () => {
  assert.equal(decodeCsv(new TextEncoder().encode('이메일,신청일').buffer as ArrayBuffer), '이메일,신청일');
  // '이메일' 의 CP949
  assert.equal(decodeCsv(new Uint8Array([0xC0, 0xCC, 0xB8, 0xDE, 0xC0, 0xCF]).buffer), '이메일');
});

test('관리자 첫 화면: 되돌릴 수 없는 코드푸시 적용은 맨 아래, 확인을 거친다. 숫자는 문서를 받지 않고 센다', () => {
  const a = read('app/tabs/admin.tsx');
  const at = (x: string) => a.indexOf(x);
  assert.ok(at("title: '회원 현황'") < at("title: '스토어 최신 버전 알림'") && at("title: '스토어 최신 버전 알림'") < at("title: '방금 올린 코드푸시 모두 적용'"));
  assert.match(a, /danger: true,\n\s+onPress: confirmOtaNow,/);
  const h = read('src/services/adminHome.ts');
  assert.match(h, /getCountFromServer/);
  assert.doesNotMatch(h, /getDocs/);
});

test('관리자 화면은 모두 관리자가 아니면 돌려보내고, 알약 칩을 쓰지 않는다. 회원 현황은 몸 정보를 넘기지 않는다', () => {
  for (const f of ['app/tabs/admin.tsx', 'app/profile/members.tsx', 'app/profile/feedback-admin.tsx', 'app/profile/app-version.tsx']) {
    assert.match(read(f), /<Redirect href="\/tabs\/home" \/>/, f);
    assert.doesNotMatch(read(f), /chipOn/, f);
  }
  assert.match(read('app/profile/waitlist.tsx'), /!isAdmin \?/);
  assert.doesNotMatch(read('app/profile/waitlist.tsx'), /chipOn/);
  const srv = read('functions/src/waitlist.ts');
  const pick = /collection\('users'\)\.select\(([^)]+)\)/.exec(srv)![1];
  assert.doesNotMatch(pick, /profile|stats|phone/);
  assert.match(read('app/profile/members.tsx'), /user && !isAdmin\) return <Redirect/);
});
