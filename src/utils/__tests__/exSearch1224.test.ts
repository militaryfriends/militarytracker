/**
 * 종목 찾기(12/24 실제 유저 점검) — 도감과 운동 중 교체 · 추가 시트가 같은 찾기를 쓴다.
 * 전에는 시트에서 별명('사레레')이 안 나왔고, 다른 부위 이름을 치면 이유 없이 '없습니다'였고, 외국어 이름으로는 못 찾았다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EX } from '../../data/exercises';
import { exFind } from '../exSearch';

const EN = JSON.parse(readFileSync('src/i18n/en/data.json', 'utf8')) as Record<string, string>;
const en = (s: string) => EN[s] ?? s;
const same = (s: string) => s;
const found = (q: string, show = same) => exFind(q, EX, show).map((e) => e.n);

test('빈 말이면 전부, 띄어쓰기는 상관없다', () => {
  assert.equal(found('').length, EX.length);
  assert.equal(found('  ').length, EX.length);
  assert.ok(found('벤치 프레스').length > 0);
  assert.deepEqual(found('벤치 프레스'), found('벤치프레스'));
});

test('헬스장 줄임말 · 낱말 순서가 바뀐 이름으로도 찾는다', () => {
  assert.ok(found('사레레').some((n) => n.replace(/\s+/g, '').includes('레터럴')), found('사레레').join());
  assert.ok(found('데드').some((n) => n.includes('데드리프트')));
  assert.ok(found('프레스 덤벨').length > 0);
  assert.equal(found('없는종목이름').length, 0);
});

test('화면에 보이는 외국어 이름으로 찾는다 — 대소문자 · 붙임표 무시', () => {
  const shown = EX.filter((e) => EN[e.n]);
  assert.ok(shown.length > EX.length / 2, `번역된 이름 ${shown.length}/${EX.length}`);
  for (const e of shown) assert.ok(found(EN[e.n].toUpperCase(), en).includes(e.n), `${e.n} ← ${EN[e.n]}`);
});

test('시트와 도감이 같은 찾기를 쓰고, 고른 부위에 없으면 전체에서 찾는다고 알려 준다', () => {
  const player = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  const lib = readFileSync('src/components/FormLibrary.tsx', 'utf8');
  for (const src of [player, lib]) {
    assert.match(src, /exSearch\(q, /);
    assert.match(src, /에는 없어서 전체에서 찾았어요/);
    assert.match(src, /같은 이름은 없어서 가까운 종목을 찾았어요/);
  }
});
