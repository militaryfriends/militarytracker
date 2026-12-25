#!/usr/bin/env node
/**
 * 글자 규칙 검사 — 한국어 단어 중간 줄바꿈("차례예 / 요")을 막으려고 앱 글자는 src/components/Text 만 쓴다.
 *   npm run check:text   (npm test 에도 들어 있어 CI 에서 막힌다)
 * 걸리는 것:
 *   1. react-native 에서 Text 를 직접 import
 *   2. Animated.Text 안에 keepWords() 없이 한글 글자를 넣은 줄
 *   3. 웹 셸(app/+html.tsx)에서 word-break: keep-all 이 빠짐
 *   4. 화면 글의 줄표(12/25 대표 "AI 티 난다"): 문자열 · 템플릿 · JSX 글자 · 번역 사전(열쇠와 값) · 웹 정적 화면(public/*.html, 옛 판 보관본 제외).
 *      주석은 보지 않는다. 숫자 · 글자 범위의 짧은 줄표(30–60, A–Z, {lo}–{hi})만 둔다.
 *      고칠 때는 선만 지우지 말고 조사나 쉼표로 한 문장으로 잇거나 두 문장으로 나눈다. 이름표처럼 둘을 나란히 둔 곳은 ' · '.
 * 걸리면 종료 코드 1.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = join(ROOT, 'src', 'components', 'Text.tsx');
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== '__tests__') walk(p); }
    else if (/\.tsx?$/.test(n)) files.push(p);
  }
};
walk(join(ROOT, 'app'));
walk(join(ROOT, 'src'));

const bad = [];
for (const f of files) {
  if (f === SELF) continue;
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]react-native['"]/g)) {
    if (m[1].split(',').map((s) => s.trim()).includes('Text')) {
      bad.push(`${relative(ROOT, f)}: react-native 의 Text 대신 src/components/Text 를 쓰세요`);
    }
  }
  src.split('\n').forEach((line, i) => {
    if (/<Animated\.Text[\s>]/.test(line) && /[가-힣]/.test(line) && !line.includes('keepWords(')) {
      bad.push(`${relative(ROOT, f)}:${i + 1}: Animated.Text 의 한글은 keepWords() 로 감싸세요`);
    }
  });
}
if (!/word-break:\s*keep-all/.test(readFileSync(join(ROOT, 'app', '+html.tsx'), 'utf8'))) {
  bad.push('app/+html.tsx: body 에 word-break: keep-all 이 없습니다');
}

// 4. 줄표. 긴 줄표는 어디서도, 짧은 줄표는 범위(양옆이 숫자 · 영문 · 자리표)가 아닐 때 걸린다
const DASH = /\u2014|(?<![0-9A-Za-z}])\u2013|\u2013(?![0-9A-Za-z{])/;
const dashMsg = (where, text) => `${where}: 화면 글에 줄표를 쓰지 않아요(조사 · 쉼표로 잇거나 두 문장으로): ${String(text).trim().replace(/\s+/g, ' ').slice(0, 44)}`;
const ts = createRequire(import.meta.url)('typescript');
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  if (!DASH.test(src)) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    const isText = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)
      || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail;
    if (isText && DASH.test(n.text)) bad.push(dashMsg(`${relative(ROOT, f)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`, n.text));
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
for (const lang of readdirSync(join(ROOT, 'src', 'i18n'))) {
  const dir = join(ROOT, 'src', 'i18n', lang);
  if (!statSync(dir).isDirectory()) continue;
  for (const n of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(dir, n), 'utf8')))) {
      if (DASH.test(k) || DASH.test(String(v))) bad.push(dashMsg(`src/i18n/${lang}/${n}`, DASH.test(k) ? k : v));
    }
  }
}
for (const n of readdirSync(join(ROOT, 'public')).filter((x) => x.endsWith('.html') && !/-\d{4}\.html$/.test(x))) {
  const body = readFileSync(join(ROOT, 'public', n), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n');
  for (const line of body.split('\n')) if (DASH.test(line)) bad.push(dashMsg(`public/${n}`, line));
}

if (bad.length) {
  console.error(`글자 규칙 위반 ${bad.length}건\n` + bad.map((b) => `  · ${b}`).join('\n'));
  process.exit(1);
}
console.log(`글자 규칙 통과 — 파일 ${files.length}개`);
