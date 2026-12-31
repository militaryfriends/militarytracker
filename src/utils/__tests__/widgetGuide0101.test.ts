/** 위젯 넣는 방법 안내(2027-01-01) — 위젯이 든 앱에서만 보이고, 갤럭시에 없는 길을 말하지 않는다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

test('위젯이 없는 앱(1.1.4 · 웹)에는 안내가 보이지 않는다', () => {
  assert.match(read('app/profile/settings.tsx'), /\{hasHomeWidget\(\) \? \(\s+<PressableScale [^\n]*profile\/widget/);
  assert.match(read('src/components/WidgetCard.tsx'), /if \(!worked \|\| !hasHomeWidget\(\)\) return;/);
});

test('안드로이드 안내는 홈 화면만 말한다. 갤럭시 잠금 화면에는 다른 앱의 위젯을 넣을 수 없다', () => {
  const g = read('app/profile/widget.tsx');
  const android = /const ANDROID = \[([\s\S]*?)\];/.exec(g)![1];
  assert.doesNotMatch(android, /잠금/);
  assert.match(g, /\{ios \? \(\s+<LineTabs/);
});

test('폰에 보이는 앱 이름은 모든 언어에서 밀리터리트래커다. 다른 언어 안내는 없는 이름을 찾으라고 하지 않는다', () => {
  assert.equal(JSON.parse(read('app.json')).expo.name, '밀리터리트래커');
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>;
    assert.doesNotMatch(d["'밀리터리트래커'를 찾아 누르세요."], /Military/);
  }
});
