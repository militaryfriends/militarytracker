/** 가입 화면(2027-01-01) — 안드로이드 11 · 14 · 16 에서 구글 버튼이 안 보이고 칸 사이가 비었던 것, 큰 글자에서 이름표가 겹치던 것 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

test('어떤 로그인 버튼이 뜨는지 알기 전에는 들어오는 움직임이 있는 칸을 그리지 않는다', () => {
  const s = read('app/auth/signup.tsx');
  assert.match(s, /const sup = useSocialSupport\(\);\s+const social = sup \?\? NO_SOCIAL;/);
  const wait = s.indexOf('{sup === null ? null : <>');
  assert.ok(wait > 0 && wait < s.indexOf('entering={enter(1)}') && s.indexOf('</>}') > s.lastIndexOf('entering={enter('));
  assert.match(read('src/components/auth/SocialButtons.tsx'), /useState\(known\)/);
});

test('칸 높이 · 이름표 자리 · 글자 여백이 폰 글자 크기를 같이 따라간다', () => {
  const s = read('src/components/auth/AuthField.tsx');
  assert.match(s, /height: 56 \* k/);
  assert.match(s, /top: 18 \* k/);
  assert.match(s, /translateY: -10 \* k \* up\.value/);
  assert.match(s, /paddingTop: PAD\.top \* k/);
  assert.equal(s.match(/maxFontSizeMultiplier=\{BIG_MAX\}/g)?.length, 2);
});
