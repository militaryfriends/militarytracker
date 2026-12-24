#!/usr/bin/env node
/**
 * 다국어 검사(src/i18n) — 앱 코드의 한국어 글자를 TypeScript 구문 트리로 뽑아 영어 사전과 맞춰 본다.
 *
 *   npm run i18n:check            요약 + 빠진 것 목록(앞 60개)
 *   npm run i18n:check -- --json  scripts/i18n/report.json 으로 전부
 *   npm run i18n:check -- --strict  빠진 것이 하나라도 있으면 실패(배포 전)
 *
 * 종류
 *  · plain   : 글자 하나(문자열 · JSX 글자) — 영어 사전에 같은 열쇠가 있어야 한다(Text 가 통째로 바꾼다)
 *  · t       : t('…') / plural('…') 의 첫 인자 — 사전에 있어야 한다
 *  · compose : 값이 끼는 글자(`…${x}…`, <Text>하루 {kcal}kcal</Text>) — 코드를 t('하루 {kcal}kcal', …) 로 바꿔야 한다
 *  · frozen  : 함수 밖의 t('…') — 앱을 켤 때의 언어로 굳는다(언어를 바꿔도 안 바뀐다)
 *  · attr    : Text 를 안 지나는 자리(placeholder · accessibilityLabel …)의 글자 — t() 로 감싸야 한다
 * 건너뛰는 것: 주석, console.*, import, 줄 끝의 `// i18n-skip`, 파일 맨 위의 `/* i18n-skip-file *\/`, 영어 금지어 검사는 따로(아래).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// fileURLToPath — Windows 에서 URL pathname('/C:/…')을 그대로 쓰면 'C:\\C:\\…' 가 된다
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const slash = (p) => p.split(path.sep).join('/');
const DIRS = ['app', 'src'];
const SKIP_DIR = /(__tests__|node_modules|src\/i18n)/;
const KO = /[가-힣]/;
const ATTRS = new Set(['placeholder', 'accessibilityLabel', 'accessibilityHint', 'aria-label', 'alt']);
const args = new Set(process.argv.slice(2));

// 영어 사전 — src/i18n/en/*.json 을 합친다(열쇠 = 한국어 원문)
function loadEn() {
  const dict = new Map();
  const dups = [];
  const dir = path.join(ROOT, 'src/i18n/en');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const obj = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const [k, v] of Object.entries(obj)) {
      if (dict.has(k) && dict.get(k) !== v) dups.push(`${f}: ${k}`);
      dict.set(k, v);
    }
  }
  return { dict, dups };
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP_DIR.test(slash(p))) continue;
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

const items = [];
function add(kind, file, sf, node, text) {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
  const lineText = sf.text.split('\n')[line] ?? '';
  if (/i18n-skip/.test(lineText)) return;
  items.push({ kind, file: slash(path.relative(ROOT, file)), line: line + 1, text });
}

function inConsoleOrImport(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    if (ts.isCallExpression(p)) {
      const e = p.expression.getText();
      if (/^console\./.test(e)) return true;
    }
  }
  return false;
}

/** 함수 밖인가 — 거기서 부른 t() 는 파일을 읽는 순간의 언어로 굳어, 설정에서 언어를 바꿔도 안 바뀐다 */
function atTop(node) {
  for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return false;
  return true;
}

function calleeName(node) {
  const p = node.parent;
  if (p && ts.isCallExpression(p) && p.arguments[0] === node) {
    const e = p.expression;
    if (ts.isIdentifier(e)) return e.text;
  }
  return null;
}

function attrName(node) {
  let p = node.parent;
  if (p && ts.isJsxExpression(p)) p = p.parent;
  if (p && ts.isJsxAttribute(p)) return p.name.getText();
  return null;
}

for (const file of DIRS.flatMap((d) => walk(path.join(ROOT, d), []))) {
  const src = fs.readFileSync(file, 'utf8');
  if (!KO.test(src) || /i18n-skip-file/.test(src.slice(0, 400))) continue;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && KO.test(n.text) && !inConsoleOrImport(n)) {
      // 객체 열쇠 자리는 글자가 아니다
      if (n.parent && ts.isPropertyAssignment(n.parent) && n.parent.name === n) { /* 열쇠 */ }
      else {
        const fn = calleeName(n);
        const at = attrName(n);
        if (fn === 't' && atTop(n)) add('frozen', file, sf, n, n.text);
        if (fn === 't' || fn === 'plural') add('t', file, sf, n, n.text);
        else if (at && ATTRS.has(at)) add('attr', file, sf, n, n.text);
        else add('plain', file, sf, n, n.text);
      }
    } else if (ts.isTemplateExpression(n) && KO.test(n.getText()) && !inConsoleOrImport(n)) {
      add('compose', file, sf, n, n.getText().slice(1, -1));
    } else if (ts.isJsxText(n) && KO.test(n.text)) {
      const sib = n.parent && 'children' in n.parent ? n.parent.children : [];
      const mixed = sib.some((c) => ts.isJsxExpression(c) && c.expression && !ts.isStringLiteral(c.expression));
      const text = n.text.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/\s+/g, ' ').trim();
      add(mixed ? 'compose' : 'plain', file, sf, n, text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

const { dict, dups } = loadEn();
const norm = (s) => s.trim();
const needs = items.filter((i) => i.kind === 'plain' || i.kind === 't');
// 일부러 번역하지 않는 글자(조사 · 개발용 오류 문구 …) — scripts/i18n-skip.json
const SKIP = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/i18n-skip.json'), 'utf8')));
const missing = needs.filter((i) => !dict.has(i.text) && !dict.has(norm(i.text)) && !SKIP.has(norm(i.text)));
// 섞인 JSX 글자라도 조각 그대로 사전에 있으면(Text 가 조각마다 바꾼다) 통과
// 엔진 파일(서버와 두 벌)의 끼운 문장은 src/i18n/patterns.ts 가 맡는다
const ENGINE = /src\/utils\/(bodyComp|projection|bodyAnalysis|allergy)\.ts$|src\/data\/archetypes\.ts$/;
const compose = items.filter((i) => i.kind === 'compose' && !dict.has(i.text.trim()) && !ENGINE.test(i.file));
const attr = items.filter((i) => i.kind === 'attr');

// 영어 금지어 — 브랜드 규칙('분석 · 스캔 · 측정' 금지, 효과 약속 금지)의 영어판
const BANNED = /\b(analy[sz]\w*|scan\w*|diagnos\w*|guarantee\w*|in just \d+)/i;
const banned = [...dict].filter(([, v]) => BANNED.test(v)).map(([k, v]) => ({ ko: k, en: v }));

const uniq = (arr) => [...new Map(arr.map((i) => [i.text, i])).values()];
const report = {
  total: items.length,
  dict: dict.size,
  missing: uniq(missing),
  compose,
  attr,
  dups,
  banned,
};

const byFile = (arr) => {
  const m = new Map();
  for (const i of arr) m.set(i.file, (m.get(i.file) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};

console.log(`한국어 글자 ${items.length}곳 · 영어 사전 ${dict.size}개`);
console.log(`  사전에 없음 ${report.missing.length}개(서로 다른 글자) · 값이 끼어 t() 로 바꿀 곳 ${compose.length} · t() 로 감쌀 속성 ${attr.length}`);
if (dups.length) console.log(`  사전 겹침 ${dups.length}: ${dups.slice(0, 5).join(' | ')}`);
if (banned.length) console.log(`  영어 금지어 ${banned.length}: ${banned.slice(0, 5).map((b) => b.en).join(' | ')}`);
// 일본어 사전(2026-12-09) — 영어 사전과 같은 열쇠 · 빈 값 없음 · {자리} 같음 · 금지어(分析 · スキャン · 解析)
const jaDir = path.join(ROOT, 'src/i18n/ja');
const ja = new Map();
if (fs.existsSync(jaDir)) {
  for (const f of fs.readdirSync(jaDir).filter((x) => x.endsWith('.json')).sort()) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(jaDir, f), 'utf8')))) ja.set(k, v);
  }
}
const ph = (x) => (x.match(/\{\w+\}/g) || []).sort().join(',');
const jaMissing = [...dict.keys()].filter((k) => !ja.has(k) || !String(ja.get(k)).trim());
// 영어도 한국어 조사 자리({eulReul} · {copula} …)는 뺀다 — 영어 값의 자리와 같으면 된다
const jaPh = [...ja].filter(([k, v]) => dict.has(k) && ph(v) !== ph(dict.get(k)) && ph(v) !== ph(k)).map(([k]) => k);
const jaBanned = [...ja].filter(([, v]) => /分析|スキャン|解析|保証/.test(v)).map(([k, v]) => `${k} → ${v}`);
report.ja = { size: ja.size, missing: jaMissing, placeholder: jaPh, banned: jaBanned };
console.log(`일본어 사전 ${ja.size}개 · 빠짐 ${jaMissing.length} · 자리 불일치 ${jaPh.length} · 금지어 ${jaBanned.length}`);
if (jaMissing.length) console.log(`  일본어 빠짐: ${jaMissing.slice(0, 8).join(' | ')}`);
if (jaPh.length) console.log(`  자리 불일치: ${jaPh.slice(0, 8).join(' | ')}`);
if (jaBanned.length) console.log(`  일본어 금지어: ${jaBanned.slice(0, 5).join(' | ')}`);
// 중국어(간체) 사전(2026-12-23) — 일본어와 같은 검사 + 한글 · 가나가 남지 않았는지. 금지어(扫描 · 分析 · 解析 · 保证 · 诊断)
const zhDir = path.join(ROOT, 'src/i18n/zh');
const zh = new Map();
if (fs.existsSync(zhDir)) {
  for (const f of fs.readdirSync(zhDir).filter((x) => x.endsWith('.json')).sort()) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(zhDir, f), 'utf8')))) zh.set(k, v);
  }
}
const zhMissing = [...dict.keys()].filter((k) => !zh.has(k) || !String(zh.get(k)).trim());
const zhPh = [...zh].filter(([k, v]) => dict.has(k) && ph(v) !== ph(dict.get(k)) && ph(v) !== ph(k)).map(([k]) => k);
const zhBanned = [...zh].filter(([, v]) => /扫描|分析|解析|保证|诊断/.test(v)).map(([k, v]) => `${k} → ${v}`);
const zhLeft = [...zh].filter(([, v]) => /[가-힣ぁ-んァ-ヶ]/.test(v)).map(([k, v]) => `${k} → ${v}`);
report.zh = { size: zh.size, missing: zhMissing, placeholder: zhPh, banned: zhBanned, leftover: zhLeft };
console.log(`중국어 사전 ${zh.size}개 · 빠짐 ${zhMissing.length} · 자리 불일치 ${zhPh.length} · 금지어 ${zhBanned.length} · 한글/가나 남음 ${zhLeft.length}`);
if (zhMissing.length) console.log(`  중국어 빠짐: ${zhMissing.slice(0, 8).join(' | ')}`);
if (zhPh.length) console.log(`  자리 불일치: ${zhPh.slice(0, 8).join(' | ')}`);
if (zhBanned.length) console.log(`  중국어 금지어: ${zhBanned.slice(0, 5).join(' | ')}`);
if (zhLeft.length) console.log(`  한글/가나 남음: ${zhLeft.slice(0, 5).join(' | ')}`);
if (args.has('--json')) {
  fs.mkdirSync(path.join(ROOT, 'scripts/i18n'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'scripts/i18n/report.json'), JSON.stringify(report, null, 1));
  console.log('  → scripts/i18n/report.json');
} else {
  console.log('\n파일별(빠짐 + 바꿀 곳):');
  for (const [f, n] of byFile([...missing, ...compose, ...attr]).slice(0, 25)) console.log(`  ${n}\t${f}`);
}
const frozen = items.filter((i) => i.kind === 'frozen');
if (frozen.length) console.log(`언어가 굳는 자리 ${frozen.length}: 함수 밖의 t() — ${frozen.map((i) => `${i.file}:${i.line}`).join(', ')}`);
if (args.has('--strict') && (frozen.length || report.missing.length || compose.length || attr.length || banned.length || jaMissing.length || jaPh.length || jaBanned.length || zhMissing.length || zhPh.length || zhBanned.length || zhLeft.length)) process.exit(1);
