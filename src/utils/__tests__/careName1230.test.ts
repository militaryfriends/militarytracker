/* i18n-skip-file (시험) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { callName, callsNow, cleanName } from '../callName';
import { TALKS } from '../../data/coachTalk';

test('부를 수 있는 이름만 — 글자로 12자까지', () => {
  for (const ok of ['민규', '규케터', '김 민규', 'Kim', "O'Neil", 'José', '佐藤', '田中さくら']) assert.equal(cleanName(ok), ok);
  for (const no of ['', '  ', 'ㅇㅇ', 'ㅋ규', '010', 'kim99', 'a@b.c', '😀', '민규😀', '**', 'user_1', '가나다라마바사아자차카타파', null, undefined]) assert.equal(cleanName(no), '', String(no));
  assert.equal(cleanName(' 규케터님 '), '규케터', "'규케터님님' 이 되지 않게");
  assert.equal(cleanName('님'), '님');
});
test('정한 것이 먼저, 비우면 부르지 않는다', () => {
  assert.equal(callName(null, '민규'), '민규');
  assert.equal(callName('규', '민규'), '규');
  assert.equal(callName('', '민규'), '');
});
test('첫 인사는 사흘에 한 번 · 축하 · 오랜만에 온 날, 하루 한 번까지', () => {
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.parse('2027-01-01') + i * 86_400_000).toISOString().slice(0, 10));
  const hello = (today: string, more = {}) => callsNow({ id: 'amGo', first: true, today, called: null, ...more });
  assert.equal(days.filter((d) => hello(d)).length, 10);
  assert.equal(days.filter((d) => hello(d, { first: false })).length, 0);
  for (const d of days) {
    assert.equal(callsNow({ id: 'doneRun', cheer: true, first: false, today: d, called: null }), true);
    assert.equal(callsNow({ id: 'gap21', first: true, today: d, called: null }), true);
    assert.equal(callsNow({ id: 'doneRun', cheer: true, first: false, today: d, called: d }), false);
    assert.equal(callsNow({ id: 'yHurt', first: true, today: d, called: null }), false, '아픈 이야기에는 부르지 않는다');
    assert.equal(callsNow({ id: 'feel', first: true, today: d, called: null }), false);
  }
  const src = readFileSync('src/utils/callName.ts', 'utf8');
  const ids = new Set(TALKS.map((x) => x.id));
  for (const m of src.matchAll(/new Set\(\[([^\]]+)\]\)/g)) for (const id of m[1].match(/\w+/g) ?? []) assert.ok(ids.has(id), `${id} 라는 말이 없다`);
});
