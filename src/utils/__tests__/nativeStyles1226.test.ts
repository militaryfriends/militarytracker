/**
 * 지금 React Native 에 없는 스타일 이름을 쓰면 폰에서만 조용히 빠진다(12/26 앱 잠금 가림막).
 * RN 0.88 에서 사라진 이름 하나 때문에 가림막이 화면을 덮지 못했다. 웹에는 그 이름이 남아 있고
 * *.native.tsx 는 타입 검사에 안 들어가서 아무도 몰랐다. 그래서 설치된 부품이 실제로 내보내는 이름과 맞춰 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const files = ['src', 'app'].flatMap((d) => (readdirSync(d, { recursive: true }) as string[])
  .map((f) => `${d}/${f.replace(/\\/g, '/')}`).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__')));

test('StyleSheet 에서 쓰는 이름은 설치된 React Native 에 다 있다', () => {
  const rn = readFileSync('node_modules/react-native/Libraries/StyleSheet/StyleSheetExports.js', 'utf8');
  const body = rn.slice(rn.indexOf('export default {'));
  const has = new Set([...body.matchAll(/^ {2}(?:get )?(\w+)(?:,|:|\(|<)/gm)].map((m) => m[1]));
  for (const k of ['create', 'flatten', 'absoluteFill', 'hairlineWidth']) assert.ok(has.has(k), `부품 읽기가 틀렸다: ${k}`);
  const bad = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bStyleSheet\.(\w+)/g)].filter((m) => !has.has(m[1])).map((m) => `${f} ${m[1]}`));
  assert.deepEqual(bad, []);
});

test('앱 잠금 가림막은 화면을 통째로 덮는다', () => {
  const src = readFileSync('src/components/BioGate.native.tsx', 'utf8');
  assert.match(src, /cover: \{ \.\.\.StyleSheet\.absoluteFill, backgroundColor: D\.bg,[^\n]*zIndex: 999 \}/);
  assert.match(src, /<View style=\{styles\.cover\} accessibilityViewIsModal/);
});
