/**
 * 대기자 명단에서 지메일 찾기(2026-12-29) — 점 · +별칭 · googlemail 이 달라도 같은 사람이다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gmailBox } from '../../../functions/src/offerPure';

const read = (p: string) => readFileSync(p, 'utf8');

test('지메일은 점 · +별칭 · googlemail 이 달라도 같은 우편함, 다른 곳은 건드리지 않는다', () => {
  for (const e of ['ab.c@gmail.com', 'a.b.c@gmail.com', 'abc+app@gmail.com', 'a.bc+x.y@googlemail.com', 'abc@gmail.com']) assert.equal(gmailBox(e), 'abc@gmail.com', e);
  for (const e of ['a.b@naver.com', 'a@gmail.co', 'a@mail.gmail.com', 'a@gmail.com.kr', '+x@gmail.com', '', 'gmail.com', 'a@b@gmail.com']) assert.equal(gmailBox(e), null, e);
});

test('서버: 적힌 그대로를 먼저 찾고, 전에 넣은 명단(대표 주소 항목이 없다)도 찾는다. 이메일 · 번호 열쇠의 모양은 그대로다', () => {
  const w = read('functions/src/waitlist.ts');
  assert.match(w, /const ids = \[key\('email', e\), \.\.\.\(box \? \[key\('gmail', box\), key\('email', box\)/);
  assert.match(w, /const SALT = 'mt-waitlist-v1:';/);
  assert.match(w, /update\(`\$\{SALT\}\$\{kind\}:\$\{v\}`\)/);
  // 한 신청의 항목은 셋(이메일 · 번호 · 대표 주소). 묶어 읽는 수가 그보다 작으면 두 계정이 받을 수 있다
  assert.ok(Number(/'==', d\.row\)\.limit\((\d+)\)/.exec(w)?.[1]) >= 4);
  assert.match(w, /listed: listed\.data\(\)\.count - boxes\.data\(\)\.count/);
});
