/**
 * 12/24 에뮬레이터(안드로이드 실제 앱)에서만 드러난 것 — 웹 검사로는 못 잡는다. 소스 모양으로 되돌아가지 않게 묶어 둔다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('알림창 — 세로로 쌓는 버튼에는 flex 를 주지 않는다(폰에서 높이 0 으로 눌려 줄만 남았다)', () => {
  const host = readFileSync('src/components/AlertHost.tsx', 'utf8');
  const btn = /\n {2}btn: \{([^}]*)\}/.exec(host)?.[1] ?? '';
  assert.ok(btn.includes('height: 48'), '버튼 높이');
  assert.ok(!/\bflex\w*:/.test(btn), '기본 버튼 모양에 flex 가 있으면 세로로 쌓을 때 폰에서 높이가 0 이 된다');
  const col = /\n {2}btnCol: \{([^}]*)\}/.exec(host)?.[1] ?? '';
  assert.ok(!/\bflex\w*:/.test(col), '세로 버튼에 flexBasis · flexGrow 를 덧쓰지 않는다');
  assert.match(host, /\n {2}btnRow: \{ flex: 1 \}/);
  assert.match(host, /style=\{\[s\.btn, stack \? s\.btnCol : s\.btnRow, main && s\.btnMain, even && s\.btnEven\]\}/);
  // 두 버튼을 같은 모양으로 그리는 것(12/30)도 테두리 색만 바꾼다
  assert.match(host, /\n {2}btnEven: \{ borderColor: colors\.ink \}/);
});

test('운동 중 알림 — 앱을 막 떠난 직후에도 뜨게, 숨기는 건 앱을 보고 있을 때만', () => {
  const src = readFileSync('src/services/reminders.ts', 'utf8');
  assert.match(src, /import \{[^}]*\bAppState\b[^}]*\} from 'react-native';/);
  assert.match(src, /const hide = \(tag === REST_TAG \|\| tag === LIVE_TAG\) && AppState\.currentState === 'active';/);
  assert.match(src, /shouldShowBanner: !hide, shouldShowList: !hide/);
});

test('운동 중 알림 — 뒤에 있을 때의 갱신은 타이머가 아니라 effect 로(안드로이드는 뒤에서 setTimeout 이 안 돈다)', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.ok(!/setTimeout\(\(\) => \{ if \(AppState\.currentState !== 'active'\) liveRef\.current\(\)/.test(src));
  const key = src.indexOf('const liveKey = session');
  const eff = src.indexOf("if (liveKey && AppState.currentState !== 'active') liveRef.current();");
  const early = src.indexOf('if (!session) return null;');
  assert.ok(key > 0 && eff > key, 'liveKey effect');
  // 훅은 일찍 돌아가는 줄보다 앞에 있어야 한다
  assert.ok(eff < early, '훅 순서');
  // 세트 완료 수 · 종목 · 휴식 끝 시각이 바뀔 때마다
  assert.match(src, /sets\.filter\(\(x\) => x\.done\)\.length \?\? 0\}:\$\{restEndsAt \?\? 0\}/);
});

test('운동 화면 — 영상 위 처방 한 줄은 세 줄까지(큰 글자 폰에서 잘리지 않게)', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.match(src, /<Text style=\{s\.exPart\} numberOfLines=\{3\}>/);
});

test('언어 고르기 — 다섯 칸이 한 줄씩(좁은 폰에서 E / nglish · 简体中 / 文 로 끊겼다)', () => {
  const seg = readFileSync('src/ui/Segmented.tsx', 'utf8');
  assert.match(seg, /oneLine \? \{ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0\.7 \} : null/);
  // 칸이 넷 이상이면 따로 말하지 않아도 한 줄(알림 시간 네 칸이 320dp 에서 끊겼다)
  assert.match(seg, /const oneLine = fit \?\? options\.length >= 4;/);
  const pick = readFileSync('src/components/LanguagePicker.tsx', 'utf8');
  assert.match(pick, /\{ value: 'system', label: t\('자동'\) \}/);
  assert.match(pick, /\n\s+fit\n/);
  // 기기 언어는 칸 아래 한 줄로
  assert.match(pick, /pref === 'system' \? \(\s*<Text style=\{s\.hint\}>\{t\('기기 언어\(\{lang\}\)를 따라요\.'/);
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    assert.ok(d['자동'], `${lang} 자동`);
    assert.ok(d['기기 언어({lang})를 따라요.']?.includes('{lang}'), `${lang} 기기 언어`);
  }
});
