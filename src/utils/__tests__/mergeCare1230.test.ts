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
test('오늘 탭 맨 위는 1월에도 목표 몸까지 % 다(1/1 대표) : 나의 2027 은 내 몸 탭에만', () => {
  const hero = read('src/components/body/HomeHero.tsx');
  assert.doesNotMatch(hero, /january|MyYear|monthIn/);
  assert.match(hero, /prog\.up > 0 && !stopped/);
  assert.match(read('app/tabs/my.tsx'), /<YearStrip \/>/);
  // 1월에도 나오고, 아직 안 적은 사람이 다짐을 적을 자리는 여기뿐이다. 건너뛴 사람에게는 적으라고 하지 않는다
  const y = read('src/components/year/MyYear.tsx');
  assert.match(y, /if \(!saved \|\| !now\) return null;/);
  assert.match(y, /const canWrite = now === 1 && !saved\.vow && !saved\.skip && !carefulNow\(\);/);
});
