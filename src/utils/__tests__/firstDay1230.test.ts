/** 첫날 화면이 너무 많이 이어지지 않게(12/30 전 구간 다시 걷기) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keepWords, tieWords } from '../keepWords';
import { SOON_MS, soonAfter } from '../nudgeLedger';
import { weightLine } from '../weightLine';
import { shakeDue } from '../yearScenes';

const D = '2027-01-02';

test('처음 온 날 다짐을 적거나 건너뛰어도 가이드는 그날 바로 뜬다 : 무료로 시작 · 프로젝트 시작 둘 다(12/31 대표)', () => {
  assert.doesNotMatch(readFileSync('src/components/AppTour.tsx', 'utf8'), /tourLater|useYear/);
  for (const f of ['src/services/freeStart.ts', 'app/project/start.tsx']) {
    assert.match(readFileSync(f, 'utf8'), /if \(!user\.onboardingDone\) guideForNew\(\);\n\s*patchUser\(\{ onboardingDone: true/, f);
  }
});

test('막 가입한 사람은 이 폰에서 예전에 가이드를 봤어도 다시 안내한다', () => {
  assert.match(readFileSync('src/stores/guideStore.ts', 'utf8'), /export function guideForNew\(\): void \{\n {2}useGuideStore\.setState\(\{ seen: \[\], skipDay: null \}\);\n {2}save\(\);/);
});

test('저절로 시작한 둘러보기는 하루 셋에 센다', () => {
  const tour = readFileSync('src/components/AppTour.tsx', 'utf8');
  assert.match(tour, /const go = mine && due && ready && !busy /);
  assert.match(tour, /startTour\(\); wroteNow\('talk'\);/);
});

test("키가 작은 폰에서도 '시작'이 첫 화면에 있게 : 사전 신청 물음은 '오늘 할 일' 아래, 열두 칸은 뺀다", () => {
  const home = readFileSync('app/tabs/home.tsx', 'utf8');
  assert.match(home, /const \[low\] = useState\(height < 700\);/);
  const [up, sheet, down] = ['{low ? null : <WaitlistNote />}', '오늘 할 일</Text>', '{low ? <WaitlistNote /> : null}'].map((x) => home.indexOf(x));
  assert.ok(up > 0 && sheet > up && down > sheet);
  assert.match(readFileSync('src/components/year/MyYear.tsx', 'utf8'), /\{height < 660 \? null : <YearCells /);
});

test("깐 지 한 주가 안 된 사람에게 '2주 연속'이라고 하지 않는다", () => {
  const talk = readFileSync('src/data/coachTalk.ts', 'utf8');
  assert.match(talk, /id: 'doneRun'[^\n]*f\.joined >= 7 && RUN_WEEKS\.includes/);
});

test('% 뒤 토씨는 떨어지지 않는다', () => {
  assert.equal(tieWords('목표까지 가는 길의 96%예요').replace(/\u00a0/g, ' '), '목표까지 가는 길의 96%\u2060예요');
  assert.equal(keepWords(tieWords('96%예요')), '96%\u2060예\u2060요', '네이티브에서 두 번 넣지 않는다');
});

test('3주째 : 지난 7일에 계획만큼 한 사람은 흔들리는 것이 아니다', () => {
  const at = { today: '2027-01-23', saved: { vow: { on: D, pick: 'summer' as const } }, careful: false, doneToday: false, lastLog: '2027-01-21', days: 3, offDay: false };
  assert.equal(shakeDue({ ...at, lately: 3 }), false, '화 · 목 · 토로 한 번도 안 거른 사람의 토요일 아침');
  assert.equal(shakeDue({ ...at, lately: 2 }), true);
  assert.equal(shakeDue({ ...at, lastLog: '2027-01-18', lately: 3 }), true, '나흘 넘게 쉬었으면 그대로 띄운다');
});

test('저절로 뜬 것 바로 뒤 10분은 코치가 또 말을 걸지 않는다', () => {
  const now = Date.parse('2027-01-16T00:00:00Z');
  assert.equal(soonAfter(now - 5000, now), true);
  assert.equal(soonAfter(now - SOON_MS, now), false);
  assert.equal(soonAfter(0, now), false);
  assert.equal(soonAfter(now + 60_000, now), false, '시계를 뒤로 돌렸으면 기다리지 않는다');
  const talk = readFileSync('src/services/coachTalkNow.ts', 'utf8');
  assert.match(talk, /if \(!f\.done && \(tooSoon\(at\) \|\| \(tab === 'home' && \(tourWaits\(\) \|\| weekFirst\(at\)\)\)\)\) return null;/);
  assert.match(talk, /wroteNow\(talk\.cheer \? 'cheer' : 'talk', true, at\);/);
  assert.match(readFileSync('src/components/CoachMoment.tsx', 'utf8'), /tooSoon\(\) \|\| .* \? null : weekAsk\(uid, saved\)/);
});

test('유지하기로 한 사람에게 내 변화 화면이 다음 몸을 떠밀지 않는다', () => {
  const s = readFileSync('app/project/checkin.tsx', 'utf8');
  assert.match(s, /bare=\{!keeping\}/);
  assert.match(s, /now\.reached && keeping \? null : \(<>/);
  assert.ok(s.indexOf('목표 몸 4가지를 새로 계산해요') < s.indexOf('이 몸 유지하기</Text>'), '다시 계산 설명은 그 단추 바로 아래');
});

test('체중 기록이 최근 것만 있어도 그래프 선은 체크인을 지난다', () => {
  const line = weightLine(78, [{ m: 7, kg: 69 }, { m: 6, kg: 68.7 }], [{ m: 1, kg: 74.9 }, { m: 2, kg: 71.9 }, { m: 6.01, kg: 68.8 }]);
  assert.deepEqual(line, [{ m: 0, kg: 78 }, { m: 1, kg: 74.9 }, { m: 2, kg: 71.9 }, { m: 6, kg: 68.7 }, { m: 7, kg: 69 }]);
});
