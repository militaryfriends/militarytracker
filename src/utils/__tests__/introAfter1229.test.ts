// 성별을 고른 뒤 하는 말(12/29 대표) — 새해 인사는 1월 내내, 약속과 단추는 늘. 해는 지금 시작해 만들 해.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COPY, T, introAfter, introVersion } from '../../components/intro/timeline';

const at = (y: number, m: number, d: number, lang: keyof typeof COPY = 'ko') => {
  const now = new Date(y, m - 1, d, 12);
  return introAfter(COPY[lang], introVersion(now), now);
};

test('1월 내내 새해 판 · 새해 인사, 2월 1일부터 저절로 평소 판', () => {
  for (const d of [1, 7, 8, 31]) {
    assert.equal(at(2027, 1, d).hi, '새해 복 많이 만드세요.', `1/${d}`);
    assert.equal(introVersion(new Date(2027, 0, d, 23, 59)), 'ny', `1/${d}`);
  }
  assert.equal(introVersion(new Date(2027, 1, 1, 0, 0)), 'base');
  assert.equal(introVersion(new Date(2026, 11, 31)), 'ny');
  for (const [y, m, d] of [[2026, 12, 31], [2027, 2, 1], [2027, 6, 1], [2028, 1, 1]]) assert.equal(at(y, m, d).hi, '환영합니다.', `${y}-${m}-${d}`);
});

test('약속은 만들 해를 말한다 — 12월이면 다음 해, 해를 모르면 해 없이', () => {
  assert.deepEqual(at(2026, 12, 30).say, ['회원님의 2027년 몸은', '제가 전부 책임질게요.']);
  assert.deepEqual(at(2027, 1, 1).say, ['회원님의 2027년 몸은', '제가 전부 책임질게요.']);
  assert.deepEqual(at(2027, 11, 30).say[0], '회원님의 2027년 몸은');
  assert.deepEqual(at(2027, 12, 1).say[0], '회원님의 2028년 몸은');
  const bad = new Date(NaN);
  assert.equal(introAfter(COPY.ko, introVersion(bad), bad).say[0], '회원님의 몸은');
});

test('네 언어 다 세 문장이 있고, 줄표 · 결과를 보장하는 숫자가 없다', () => {
  for (const l of Object.keys(COPY) as (keyof typeof COPY)[]) {
    const a = at(2027, 1, 1, l);
    const all = [a.hi, ...a.say, a.go, a.goRead];
    assert.ok(all.every((x) => x.trim()), l);
    assert.ok(!/[—–]/.test(all.join('')), l);
    assert.deepEqual(all.join(' ').match(/\d+/g), ['2027'], l);
  }
});

test('단추는 말을 다 한 뒤에 나온다', () => {
  assert.ok(T.hi < T.say[0] && T.say[0] < T.say[1] && T.say[1] < T.go && T.go + T.lineDur <= T.picked);
});
