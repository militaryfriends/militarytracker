/* 케어 · 새해 · 넛지를 합치며 생긴 틈(12/30) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shakeDue } from '../yearScenes';
import { startRest } from '../restDays';

const read = (p: string) => readFileSync(p, 'utf8');
test('쉬겠다고 한 사람에게는 쉬는 동안 흔들릴 때 장면이 없고, 돌아온 날부터 다시 센다', () => {
  const [rest] = startRest([], 7, '2027-01-08', 0);
  assert.equal(rest.back, '2027-01-15');
  const at = (today: string, lastLog: string) => shakeDue({ today, saved: { vow: { on: '2027-01-02', pick: 'shirt' } }, careful: false, doneToday: false, lastLog, days: 3, offDay: false });
  assert.equal(at('2027-01-12', '2027-01-07'), true, '쉬겠다는 말이 없었으면 뜬다');
  for (const d of ['2027-01-12', '2027-01-14', '2027-01-15', '2027-01-18']) assert.equal(at(d, rest.back), false, d);
  assert.equal(at('2027-01-19', rest.back), true);
  assert.match(read('src/components/year/YearOpen.tsx'), /\.\.\.\(rest \? \[rest\.back\] : \[\]\)/);
  assert.match(read('src/components/CoachMoment.tsx'), /restNow\(normLog\(st\.careLog\)\.rests/);
});
test('1월에도 목표 몸까지 % 와 지난주보다 오른 만큼이 보인다', () => {
  assert.match(read('src/components/body/HomeHero.tsx'), /<MyYear avatar=\{avatar\} pct=\{\{ n: Math\.max\(0, prog\.body\), up: prog\.up \}\}/);
  assert.match(read('src/components/year/MyYear.tsx'), /pct\.up > 0/);
});
