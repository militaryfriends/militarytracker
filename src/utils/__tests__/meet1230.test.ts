/* 넛지 · 새해 · 케어가 처음 만나는 자리(12/30) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
test("'왜 시작하셨는지'와 '써 보니 어떠세요?'를 같은 날 묻지 않는다", () => {
  // 먼저 뜬 쪽이 이긴다 : 일주일째 물음 · 결제 이야기가 있던 날에는 이유를 묻지 않고, 이유를 물은 날에는 일주일째 물음이 다음 날로 간다
  assert.match(read('src/services/careFollow.ts'), /whyAsk: whyAsks\(.*\) && ledgerNow\('cheer', at\) === null/);
  assert.match(read('src/components/CoachMoment.tsx'), /talk\.last\.whyAsk === careDay\(\) \? null : weekAsk\(uid, saved\)/);
});
test('새해 장면이 뜰 차례면 코치의 물음은 둘 다 기다린다', () => {
  assert.match(read('src/components/CoachMoment.tsx'), /return live && !yearComing\(\)/);
  assert.match(read('src/components/CoachAsk.tsx'), /tab === 'home' && yearComing\(\)/);
});
test("작은 폰 : 닿는 달은 빼고 진행률은 맨 아래 줄로, 쉬는 줄은 '오늘 할 일' 머리 자리로", () => {
  const y = read('src/components/year/MyYear.tsx');
  assert.match(y, /const low = height < 700;/);
  // 체크인할 때면 그 말이 먼저라 진행률을 접지 않는다
  assert.match(y, /const fold = low && !!pct && !link\.due;/);
  assert.match(read('src/components/body/HomeHero.tsx'), /text: t\(linkTxt\), due,/);
  const h = read('app/tabs/home.tsx');
  assert.match(h, /const restTop = low && resting && !going;/);
  assert.match(h, /\{going \|\| restTop \? null : <RestNote \/>\}/);
});
