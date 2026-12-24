/**
 * 가입 → 질문 → 결과 → 목표 → 오늘 → 첫 세트를 360×800 화면으로 걸어 보며 고친 것(12/25).
 * 화면 부품은 RN 을 가져와 직접 못 돌린다 — 소스가 그 약속을 지키는지만 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tieWords, WJ } from '../keepWords';

const read = (p: string) => readFileSync(p, 'utf8');

test('숫자판: 빨간 키가 [다음]일 때 회색 [다음]은 없다 — 같은 일을 하는 버튼이 위아래로 둘이었다', () => {
  const src = read('src/components/session/SetPad.tsx');
  const [first, second] = src.split('{nextFirst && !lastCell && !setDone ? (')[1].split(') : (');
  // 빨간 [다음] 하나만, 없앤 자리까지 높게
  assert.equal((first.match(/>다음<\/Text>/g) ?? []).length, 1);
  assert.match(first, /style=\{\[p\.sideKey, p\.keyDone, p\.keyTall\]\} onPress=\{onNext\}/);
  // 횟수가 차 있으면 회색 [다음] + 빨간 [세트 완료]
  assert.match(second, /p\.keySoft\]\} onPress=\{onNext\} disabled=\{lastCell\}/);
  assert.match(second, /p\.keyDone\]\} onPress=\{onDone\}/);
  // 높이 = 두 키 + 사이 간격 하나씩 더 — 오른쪽 줄 전체 높이가 그대로다
  assert.match(src, /keyDone: \{ height: KEY_H \* 2 \+ GAP,/);
  assert.match(src, /keyTall: \{ height: KEY_H \* 3 \+ GAP \* 2 \}/);
});

test('화면 둘러보기: 건너뛰면 처음 보던 오늘로 돌아온다', () => {
  const src = read('src/components/AppTour.tsx');
  assert.match(src, /const skip = useCallback\(\(\) => \{\s*finish\(false\);\s*if \(pathRef\.current !== '\/tabs\/home'\) router\.navigate\('\/tabs\/home'\);/);
  assert.match(src, /onPress=\{skip\}[^\n]*\n\s*<Text style=\{s\.skipTxt\}/);
});

test('오늘 탭 유산소 줄: 다른 줄처럼 제목은 한 낱말, 설명은 잘리지 않는다', () => {
  const src = read('app/tabs/home.tsx');
  assert.match(src, /title="유산소"/);
  assert.match(src, /t\('\{name\} · \{perWeek\}', \{ name: cRec\.routine\.name, perWeek: cRec\.perWeek \}\)/);
  assert.match(src, /<Text style=\{s\.todaySub\} numberOfLines=\{2\}>/);
});

test('지금 몸 고르기: 세 카드 제목이 모두 한 줄 길이(16자 안)', () => {
  const src = read('src/components/onboard/StepBody.tsx');
  const titles = [...src.matchAll(/\{ key: '(?:inbody|waist|none)', title: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(titles.length, 3);
  for (const s of titles) assert.ok(s.length <= 16, s);
});

test('가운뎃점으로 붙여 쓴 짧은 말은 갈라지지 않는다 — 가입 화면 "수집· / 이용 동의"', () => {
  const show = (s: string) => tieWords(s, false).split(WJ).join('|');
  assert.equal(show('[필수] 개인정보 수집·이용 동의'), '[필수] 개인정보 수집|·|이용 동의');
  assert.equal(show('수집·이용'), '수집|·|이용');
  // 긴 묶음은 그대로 — 한 덩어리로 만들면 좁은 칸에서 밖으로 나간다
  assert.equal(show('이용약관·개인정보·건강정보 동의'), '이용약관·개인정보·건강정보 동의');
  // 띄어 쓴 가운뎃점은 전과 같다(앞에만 붙는다)
  assert.equal(show('키 · 체중'), '키\u00A0· 체중');
});
