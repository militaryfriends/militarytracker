/**
 * 한 신청자 한 번(2026-12-29 대표 "같은 번호로 두 번 가입 절대 안됌 1인당 하나 계정") — 이메일이나 번호가 겹치는 신청은 한 사람이다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blockedBy, rowsOf, sameApplicant, type Entry } from '../../../functions/src/waitlistPure';
import * as app from '../waitlistOffer';

const read = (p: string) => readFileSync(p, 'utf8');
/** 서버가 던지는 두 물음(row in · rows array-contains-any)과 같은 찾기 */
const finder = (list: Entry[], asked: string[][] = []) => async (rows: string[]) => {
  asked.push(rows);
  return list.filter((e) => rowsOf(e).some((r) => rows.includes(r)));
};
const ids = (l: Entry[]) => l.map((e) => e.id).sort().join(' ');

test('같은 번호로 이메일만 바꿔 여러 번 신청해도 어느 항목에서 시작하든 한 묶음이다. 남남은 안 묶인다', async () => {
  const list: Entry[] = [
    { id: 'e1', row: 'A', rows: ['A'] }, { id: 'p1', row: 'B', rows: ['A', 'B'] }, { id: 'e2', row: 'C', rows: ['B', 'C'] }, { id: 'p2', row: 'C', rows: ['C'] },
    { id: 'x1', row: 'X', rows: ['X'] }, { id: 'x2', row: 'X', rows: ['X'] },
  ];
  for (const e of list.slice(0, 4)) assert.equal(ids(await sameApplicant(e, finder(list))), 'e1 e2 p1 p2', e.id);
  assert.equal(ids(await sameApplicant(list[4], finder(list))), 'x1 x2');
});

test('예전에 넣은 명단(rows 없음 · row 도 없음)도 멈추지 않는다', async () => {
  const old: Entry[] = [{ id: 'e', row: 'A' }, { id: 'p', row: 'A' }, { id: 'n' }];
  assert.equal(ids(await sameApplicant(old[0], finder(old))), 'e p');
  assert.equal(ids(await sameApplicant(old[2], finder(old))), 'n');
});

test('줄이 많아도 다 모으고, 한 번에 묻는 값은 30개를 넘지 않는다(Firestore 한도)', async () => {
  const many = Array.from({ length: 95 }, (_, i) => `r${i}`);
  const list: Entry[] = [{ id: 'p', row: 'r94', rows: many }, ...many.map((r) => ({ id: `e-${r}`, row: r, rows: [r] }))];
  const asked: string[][] = [];
  assert.equal((await sameApplicant(list[5], finder(list, asked))).length, 96);
  assert.ok(asked.every((a) => a.length > 0 && a.length <= 30));
  assert.equal(new Set(asked.flat()).size, asked.flat().length, '같은 줄을 두 번 묻지 않는다');
});

test('막는 까닭: 묶음 가운데 하나라도 다른 계정이 받았으면 other, 무료를 시작했던 신청이면 같은 계정이어도 spent', () => {
  const free = { id: 'e' };
  assert.equal(blockedBy([free, { id: 'p' }], 'me'), null);
  assert.equal(blockedBy([free, { id: 'p', claimedBy: 'me' }], 'me'), null);
  assert.equal(blockedBy([free, { id: 'p', claimedBy: 'you' }], 'me'), 'other');
  assert.equal(blockedBy([free, { id: 'p', claimedBy: 'spent', spent: true }], 'kakao:1'), 'spent');
});

test('서버: 줄을 쌓고, 묶음은 밖에서 찾아 트랜잭션 안에서 문서로 다시 읽고, 막는 판정이 미루기 · 자격 적기보다 먼저다', () => {
  const w = read('functions/src/waitlist.ts');
  const at = (s: string) => { const i = w.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.match(w, /rows: FieldValue\.arrayUnion\(row\)/);
  assert.match(w, /col\.where\('row', 'in', rows\)\.get\(\)/);
  assert.match(w, /col\.where\('rows', 'array-contains-any', rows\)\.get\(\)/);
  // 1/1: 찾기를 트랜잭션 안에서 하면 범위까지 잠겨 여러 명이 동시에 확인할 때 서로 막힌다. 누가 받았는지는 안에서 다시 읽은 문서로 본다
  assert.doesNotMatch(w, /tx\.get\([^;]*\.where\(/);
  assert.match(w, /tx\.getAll\(userRef, cfgRef\(\), checkRef\(uid\), \.\.\.refs\);\s+const all = docs\.filter\(\(x\) => x\.exists\)\.map\(entryOf\);/);
  assert.ok(at('blockedBy(all, uid)') < at('if (holdOffer(v, heldAt)) {'));
  assert.match(w, /for \(const s of all\) tx\.set\(s\.ref, \{ claimedBy: uid/);
  // 탈퇴: 시작한 신청은 남기고, 시작 전이면 자리와 계정의 자격을 한 번에 비운다
  assert.match(w, /waitlist === 'claimed'\) \{\s+mine\.forEach\(\(d\) => tx\.update\(d\.ref, \{ spent: true/);
  assert.match(read('functions/src/subscription.ts'), /if \(acc\.sub\.waitlist === 'eligible'\) await syncStore\(uid\);\s+await leaveWaitlist\(uid\);/);
});

test('약관: 한 사람에 한 번, 이메일이나 번호가 같으면 한 신청이라고 본문과 바뀐 내용에 다 적혀 있다. 지난 약관(1.1)은 그대로 둔다', () => {
  const [law, changes] = read('public/terms.html').split('버전 1.2에서 바뀌는 내용');
  assert.match(law, /사전 신청 혜택은 한 사람에 한 번만,[^<]*이메일이나 휴대폰 번호가 같은 사전 신청은 여러 번 했어도 한 신청으로 봅니다\./);
  assert.doesNotMatch(law, /신청 1건당/);
  assert.match(changes, /사전 신청 혜택은 한 사람에 한 번만 제공되고, 이메일이나 휴대폰 번호가 같은 신청은 한 신청으로 봅니다\./);
  assert.match(read('public/terms-2026.html'), /사전 신청 혜택은 신청 1건당 한 계정에만 제공됩니다/);
});

test('앱: 무료를 시작했던 신청이면 다음 할 일을 알려 준다. 글자는 서버와 같고 세 언어에 다 있다', () => {
  assert.ok(read('functions/src/waitlist.ts').includes(`'${app.PHONE_SPENT}'`));
  assert.equal(app.phoneFail(app.PHONE_SPENT), 'spent');
  const c = read('src/components/WaitlistPhone.tsx');
  assert.match(c, /help === 'spent'\s+\? '[^']*\[구매 복원\][^']*'/);
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>;
    for (const k of [app.PHONE_SPENT, '이미 무료 혜택을 시작한 사전 신청이에요.']) assert.ok(d[k], `${l}: ${k}`);
    assert.ok(d[app.PHONE_SPENT].includes(d['구매 복원']), `${l}: 버튼 이름이 같아야 찾는다`);
  }
});
