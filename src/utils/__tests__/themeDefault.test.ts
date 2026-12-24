import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modeFor, prefFromSaved } from '../../theme/pref';

const DEVICES = ['light', 'dark', null, undefined];

test('처음 설치 — 기기가 밝은 모드여도 블랙으로 시작', () => {
  for (const saved of [null, undefined, '', 'blue']) {
    for (const d of DEVICES) assert.equal(modeFor(prefFromSaved(saved), d), 'dark', `${saved} · ${d}`);
  }
});

test('직접 고른 값은 그대로 — 시스템은 기기를 따라간다', () => {
  for (const d of DEVICES) {
    assert.equal(modeFor(prefFromSaved('light'), d), 'light');
    assert.equal(modeFor(prefFromSaved('dark'), d), 'dark');
  }
  assert.equal(modeFor(prefFromSaved('system'), 'light'), 'light');
  assert.equal(modeFor(prefFromSaved('system'), 'dark'), 'dark');
});

test('웹 첫 바탕(+html 스크립트)도 앱과 같은 규칙', () => {
  const src = readFileSync('app/+html.tsx', 'utf8');
  const line = src.match(/var m=.*;/)?.[0];
  assert.ok(line, '+html.tsx 에서 모드 정하는 줄을 못 찾음');
  const pick = new Function('p', 'window', 'matchMedia', `${line} return m;`);
  for (const saved of [null, 'system', 'light', 'dark']) {
    for (const d of ['light', 'dark']) {
      const mm = (q: string) => ({ matches: q.includes(d) });
      assert.equal(pick(saved, { matchMedia: mm }, mm), modeFor(prefFromSaved(saved), d), `${saved} · ${d}`);
    }
  }
});
