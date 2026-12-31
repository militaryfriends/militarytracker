/** 0 을 하나 더 친 무게를 묻는다(12/30 시뮬레이션: 벤치 60 을 600 으로 저장하고 지울 길이 없었다). 보통 운동에는 묻지 않는다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { oddWeight } from '../setPad';

test('0 을 하나 더 쳤거나 소수점을 빠뜨리면 묻는다', () => {
  for (const [w, best] of [[600, 40], [600, 120], [225, 22.5], [225, 40], [50, 5], [600, 0], [999, 0]]) assert.ok(oddWeight(w, best), `${w} / ${best}`);
});
test('몸풀기에서 본 세트로 · 처음 하는 종목 · 원래 무거운 사람에게는 묻지 않는다', () => {
  for (const [w, best] of [[60, 20], [80, 20], [100, 40], [180, 60], [40, 10], [10, 2], [200, 0], [320, 200], [400, 300], [0, 40], [0, 0]]) assert.equal(oddWeight(w, best), false, `${w} / ${best}`);
});
test('기록하기 전에 묻고, 채운 버튼은 고치기다', () => {
  const s = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  const at = s.indexOf('if (oddWeight(');
  assert.ok(at > 0 && at < s.indexOf('    toggleSet(si);\n'.replace('\n', s.includes('\r\n') ? '\r\n' : '\n')));
  assert.match(s.slice(at, at + 900), /text: '고칠게요', main: true/);
});
test('무료가 끝나 간다는 창이 값이 오르는 것도 말한다', () => {
  assert.match(readFileSync('src/components/OnceNote.tsx', 'utf8'), /keep = keepPriceOf\(mine\.productId, got\.value, localDate\(\)\)/);
});
