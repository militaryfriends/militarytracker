/**
 * 12/24 테스터 제보 두 가지 — (1) 벌크업을 골랐는데 진행 그래프에 '린매스업' (2) 홈에서 오늘 할 날을 못 바꿨다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phaseLabel } from '../phaseLabel';

test('증량 단계 이름은 고른 방식대로', () => {
  assert.equal(phaseLabel('gain', 'bulk'), '벌크업');
  assert.equal(phaseLabel('gain', 'leanmass'), '린매스업');
  assert.equal(phaseLabel('gain'), '린매스업');          // 방식이 없는 옛 프로젝트
  assert.equal(phaseLabel('gain', null), '린매스업');
  assert.equal(phaseLabel('cut', 'cut_fast'), '감량');
  assert.equal(phaseLabel('keep', 'bulk'), '고정');
  assert.equal(phaseLabel('keep', 'bulk', '유지'), '유지');
  // 그래프와 코치에 넘기는 줄이 둘 다 이 함수를 쓴다 — 이름이 박힌 표가 다시 생기지 않게
  const chart = readFileSync('src/components/body/ProgressChart.tsx', 'utf8');
  assert.match(chart, /tr\(phaseLabel\(ph\.phase, project\.strategy\)\)/);
  const coach = readFileSync('app/tabs/coach.tsx', 'utf8');
  assert.match(coach, /phaseLabel\(x\.phase, bodyProject\.strategy, '유지'\)/);
  assert.doesNotMatch(coach, /x\.phase === 'gain' \? '린매스업'/);
  assert.doesNotMatch(readFileSync('src/components/body/format.ts', 'utf8'), /PHASE_LABEL/);
});

test('홈 — 오늘 할 날을 그 자리에서 고른다', () => {
  const home = readFileSync('app/tabs/home.tsx', 'utf8');
  // 글자로 쓴 버튼이 카드 안에 있고, 날이 하나뿐이면 안 보인다
  assert.match(home, /plan\.days\.length > 1 \? \([\s\S]{0,400}다른 날 하기/);
  // 고른 날이 카드(이름 · 종목 수)와 시작 버튼에 그대로 쓰인다
  assert.match(home, /const \{ idx: dayIdx, other: dayPicked \} = useTodayDay\(\);/);
  // 세트를 남기고 끝낸 날은 그 운동으로 먼저 돌아간다(2027-01-01 utils/resumeDone.ts). 못 열면 하던 대로 시작한다
  assert.match(home, /onPress=\{\(\) => \{ if \(going\) undockSession\(\); else if \(!resume \|\| !useAppStore\.getState\(\)\.resumeDone\(\)\) startSession\(dayIdx\); \}\}/);
  // 빈 날은 고를 수 없고, 운동을 끝내거나 플랜이 바뀌면 날 고르기를 접는다(고른 날이 풀리는 것은 tabsOne1228.test.ts)
  assert.match(home, /const dayChip = \(d: \{ name: string; ids: string\[\] \}, i: number, fill: boolean\) => \(d\.ids\.length \? \(/);
  // 4일 이하는 한 줄에 나눠 담는다 — 가로로 넘기는 줄이면 오른쪽 칩이 잘려 보였다
  assert.match(home, /plan\.days\.length <= 4 \? \(\s*<View style=\{s\.dayChipsRow\}>/);
  assert.match(home, /useEffect\(\(\) => \{ setChoosing\(false\); \}, \[logCount, planDays, going\]\);/);
});
