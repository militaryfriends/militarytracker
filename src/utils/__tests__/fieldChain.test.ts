/** 숫자 칸 여러 개(12/25) — 키보드의 [다음]으로 옆 칸에 간다. 새 칸을 끼워 넣고 잇는 것을 잊으면 여기서 걸린다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
/** 한 화면에 이어지는 숫자 칸 — 파일 · 칸 수 */
const FORMS: [string, number][] = [
  ['src/components/onboard/basicSteps.tsx', 3],
  ['src/components/onboard/StepBody.tsx', 3],
  ['app/profile/edit.tsx', 3],
  ['app/project/checkin.tsx', 5],
  ['app/barcode.tsx', 2],
  ['app/eat.tsx', 3], // 직접 적기 — 이름 · 칼로리 · 단백질
];

test('숫자 칸: 차례가 0부터 빠짐없이 이어지고 마지막 칸은 하나뿐', () => {
  for (const [file, n] of FORMS) {
    const at = [...read(file).matchAll(/chain\((\d+)(, true|, !ib\.on)?\)/g)];
    assert.deepEqual(at.map((m) => Number(m[1])), Array.from({ length: n }, (_, i) => i), file);
    assert.deepEqual(at.map((m) => m[2] === ', true'), at.map((_, i) => i === n - 1), file);
  }
  const mine = read('app/my-food.tsx');
  assert.match(mine, /chain\(at\+\+, last\)/);
  assert.equal([...mine.matchAll(/check\.includes\('p'\), true\)/g)].length, 1);
});

test('숫자 칸: 다음 칸으로 갈 때는 키보드를 닫지 않고, 마지막 칸은 저장하지 않고 키보드만 내린다', () => {
  const src = read('src/hooks/useFieldChain.ts');
  assert.match(src, /submitBehavior: last \? \('blurAndSubmit' as const\) : \('submit' as const\)/);
  assert.match(src, /onSubmitEditing: last \? undefined/);
});

test('온보딩: 못 넘어가는 까닭을 버튼이 말한다(나이 → 키 → 몸무게 순서)', () => {
  const src = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(src, /age\.trim\(\) \? '나이를 적어 주세요' : !d\.profile\.height\.trim\(\) \? '키를 적어 주세요' : '몸무게를 적어 주세요'/);
  assert.match(src, /\{need && !typing \? need/);
});

test('가입: 동의를 빼먹고 눌러도 버튼이 받아서 까닭을 말한다', () => {
  const src = read('app/auth/signup.tsx');
  assert.match(src, /disabled=\{loading\}/);
  const wrong = src.indexOf('const wrong = nameErr ? nameRef : emailErr ? emailRef : pwIssue ? pwRef : againIssue ? againRef : null;');
  assert.ok(wrong > 0 && wrong < src.indexOf("'동의 필요'"));
});

test('아이폰: 숫자 키보드가 뜨는 칸은 모두 키보드 위에 [완료] · [다음]이 붙고, 글자는 앱 언어로 나온다', () => {
  const files = ['app', 'src'].flatMap((d) => (readdirSync(d, { recursive: true }) as string[]).map((f) => `${d}/${f.replace(/\\/g, '/')}`))
    .filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
  const bare: string[] = []; let seen = 0;
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/keyboardType=(?:"(?:number-pad|decimal-pad|numeric|phone-pad)"|\{[^}]*(?:number|decimal)-pad[^}]*\}|\{kb\})/g)) {
      const from = Math.max(src.lastIndexOf('<TextInput', m.index), src.lastIndexOf('<Cell', m.index));
      const to = src.indexOf('/>', m.index); const tag = src.slice(from, to); seen += 1;
      // chain · doneKey 가 returnKeyType 과 글자를 같이 준다. 관리자 화면(app/profile/waitlist.tsx)은 뺀다
      if (!/\{\.\.\.(?:chain\(|doneKey\(\)|next\b)|inputAccessoryViewButtonLabel=/.test(tag) && f !== 'app/profile/waitlist.tsx') bare.push(`${f}: ${tag.slice(0, 70).replace(/\s+/g, ' ')}`);
    }
  }
  assert.ok(seen >= 25, `숫자 칸을 ${seen}개만 찾았다`);
  assert.deepEqual(bare, []);
  assert.match(read('src/hooks/useFieldChain.ts'), /inputAccessoryViewButtonLabel: last \? t\('완료'\) : t\('다음'\)/);
});

test('아이폰: 키보드 같은 시스템 화면도 앱이 고른 모드(처음엔 블랙)를 따른다', () => {
  const src = read('src/theme/tokens.ts');
  const set = src.indexOf("if (Platform.OS === 'ios') Appearance.setColorScheme(next === 'system' ? 'auto' : next);");
  assert.ok(set > 0 && set < src.indexOf('applyMode(resolveMode(next));'), '모드를 정하기 전에 창에 알려야 기기 설정을 다시 읽는다');
});
