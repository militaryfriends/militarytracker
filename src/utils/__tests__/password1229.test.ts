/**
 * 이메일 가입의 비밀번호 · 이메일 검사(2026-12-29 대표 "까다롭게 · 연속된 숫자 등 · 안 되는 이유를 빨간 작은 글씨로").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PW_HINT, PW_OK, emailIssue, passwordAgainIssue, passwordIssue } from '../password';

const read = (p: string) => readFileSync(p, 'utf8');
const who = { email: 'Runner77@naver.com', name: 'Minsu' };
const why = (pw: string, w = who) => passwordIssue(pw, w)?.msg ?? 'ok';

test('쓸 수 있는 비밀번호: 세 종류를 넣은 8자 이상. 사람이 흔히 만드는 것과 폰이 만들어 주는 것', () => {
  for (const pw of ['blue7sky!', 'Hx9#kelp', 'student2!', 'first_run82', 'wovfap-Tyrgu5-kahxoc', 'q8!Zr2@Lm5', 'coffee-90-lamp', '7~Kd92.xw']) assert.equal(why(pw), 'ok', pw);
});

test('연속 · 반복은 치는 중에도 바로 막는다', () => {
  for (const pw of ['blue123!', 'x987sky!!', 'abcd', 'zyxw77!k', 'Run!789x', '012']) { assert.match(why(pw), /차례로 이어지는/, pw); assert.equal(passwordIssue(pw)?.now, true); }
  for (const pw of ['blue777!', 'kkk', 'sky!!!92', 'AaA9!xyw']) assert.match(why(pw), /세 번 이어/, pw);
  // 이어지지 않는 것까지 잡지 않는다: 12, 89, 13579, 121, 9와 a 사이
  for (const pw of ['blue12!sky', 'run89!sky', 'x13579!k', 'k121!moon', 'sky89ab!']) assert.equal(why(pw), 'ok', pw);
});

test('이메일 아이디 · 닉네임 · 흔한 낱말은 대소문자나 글자 바꿔치기로도 못 피한다', () => {
  assert.match(why('RUNNER77!x'), /이메일 아이디/);
  assert.match(why('minsu!829'), /닉네임/);
  for (const pw of ['Password!8', 'p@ssw0rd!8', 'Qwer!829k', '1q2w!829k', 'iloveyou!8', 'Military!8', 'adm!n829#']) assert.match(why(pw), /쉽게 뚫리는/, pw);
  // 두 글자 아이디 · 한글 닉네임 · 빈칸은 견줄 것이 없다
  assert.equal(why('blue7sky!', { email: 'bl@naver.com', name: '민수' }), 'ok');
  assert.equal(why('blue7sky!', { email: '', name: ' ' }), 'ok');
});

test('빠진 것을 콕 집어 말하고, 아직 치는 중인 사람에게는 서두르지 않는다', () => {
  const cases: [string, string][] = [['', '비밀번호를 적어 주세요.'], ['bluesky', '숫자와 특수문자를 넣어 주세요. (예: ! @ # ?)'], ['bluesky7', '특수문자를 넣어 주세요. (예: ! @ # ?)'], ['bluesky!', '숫자를 넣어 주세요.'],
    ['8273!', '영문을 넣어 주세요.'], ['8273', '영문과 특수문자를 넣어 주세요. (예: ! @ # ?)'], ['!@#', '영문과 숫자를 넣어 주세요.'], ['sky7!', '비밀번호는 8자 이상이어야 해요.']];
  for (const [pw, msg] of cases) { assert.equal(why(pw), msg, pw); assert.equal(passwordIssue(pw, who)?.now, false, pw); }
  for (const pw of ['비밀번호7!', 'blue 7sky!', 'blue7sky！']) assert.match(why(pw), /한글과 빈칸/, pw);
});

test('이메일: 무엇이 틀렸는지 나눠 말한다', () => {
  for (const e of ['a@b.co', ' Name.x+1@naver.com ']) assert.equal(emailIssue(e), null, e);
  assert.match(emailIssue('')!, /적어 주세요/);
  assert.match(emailIssue('runner')!, /@와 뒤 주소/);
  assert.match(emailIssue('러너@naver.com')!, /한글이나 빈칸/);
  for (const e of ['a@naver', 'a@naver..com', '@naver.com', 'a@b@c.com']) assert.match(emailIssue(e)!, /맞는지 확인/, e);
});

test('화면: 까닭은 칸 아래 빨간 글씨로, 팝업은 쓰지 않는다. 로그인은 이 규칙으로 막지 않는다', () => {
  const s = read('app/auth/signup.tsx');
  assert.doesNotMatch(s, /'비밀번호 오류'|'입력 오류'|6자 이상/);
  assert.match(s, /error=\{!!pwErr\} note=\{pwErr \?\? \(pwIssue \? PW_HINT : PW_OK\)\}/);
  assert.match(s, /auth\/password-does-not-meet-requirements/);
  assert.match(read('src/components/auth/AuthField.tsx'), /error && styles\.noteBad/);
  assert.doesNotMatch(read('app/auth/login.tsx'), /passwordIssue/);
});

test('안내 글은 세 언어에 다 있다', () => {
  const says = [PW_HINT, PW_OK, ...[...read('src/utils/password.ts').matchAll(/(?:msg: |now\(|return |\? null : |: )'([^']*[가-힣][^']*[.)])'/g)].map((m) => m[1])];
  assert.ok(new Set(says).size >= 20, `${new Set(says).size}`);
  for (const l of ['en', 'ja', 'zh']) { const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>; for (const k of says) assert.ok(d[k], `${l}: ${k}`); }
});

test("비밀번호 확인 칸: 다르면 막고, 맞게 치는 중에는 빨간 글을 띄우지 않는다", () => {
  assert.equal(passwordAgainIssue('gym7!run', '')?.now, false);
  assert.equal(passwordAgainIssue('gym7!run', 'gym7')?.now, false);
  assert.equal(passwordAgainIssue('gym7!run', 'gyn')?.now, true);
  assert.equal(passwordAgainIssue('gym7!run', 'gym7!run2')?.now, true);
  assert.equal(passwordAgainIssue('gym7!run', 'Gym7!run')?.now, true);
  assert.equal(passwordAgainIssue('gym7!run', 'gym7!run'), null);
  const s = read('app/auth/signup.tsx');
  assert.match(s, /label="비밀번호 확인"/);
  assert.match(s, /againIssue \? againRef : null/);
});
