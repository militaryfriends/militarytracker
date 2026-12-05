#!/usr/bin/env node
/**
 * 다국어 코드 변환(한 번 쓰는 도구) — 값이 끼는 한국어 글자를 t('…{x}…', { x }) 로 바꾼다.
 *   node scripts/i18n-codemod.mjs [--dry] [파일 접두어…]
 *
 *  · `…${x}…`(한국어가 든 템플릿)                → t('…{x}…', { x })
 *  · '한국어' + x + '…'                           → t('한국어{x}…', { x })
 *  · <Text>하루 {kcal}kcal</Text>(글자 · 값만 섞임) → <Text>{t('하루 {kcal}kcal', { kcal })}</Text>
 *  · placeholder="한국어" 같은 Text 를 안 지나는 속성 → placeholder={t('한국어')}
 * 줄 끝 `// i18n-skip` 은 건드리지 않는다. 겹친 템플릿은 바깥부터, 여러 번 돌려 안쪽까지 바꾼다.
 * 파일에 `t` 라는 이름이 이미 있으면 `tx` 로 가져온다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const argv = process.argv.slice(2);
const DRY = argv.includes('--dry');
const PREFIX = argv.filter((a) => !a.startsWith('--'));
const KO = /[가-힣]/;
const ATTRS = new Set(['placeholder', 'accessibilityLabel', 'accessibilityHint', 'aria-label', 'alt']);
const SKIP_DIR = /(__tests__|node_modules|src\/i18n)/;
// 엔진(서버와 두 벌) — 여기에 t() 를 넣으면 서버 복사본이 깨진다. 글자는 화면 쪽에서 바꾼다
const ENGINE = /src\/utils\/(bodyComp|projection|bodyAnalysis|allergy)\.ts$|src\/data\/archetypes\.ts$/;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP_DIR.test(p) || ENGINE.test(p)) continue;
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');

function nameFor(expr, used) {
  let base = 'v';
  let e = expr;
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) e = e.expression;
  if (ts.isIdentifier(e)) base = e.text;
  else if (ts.isPropertyAccessExpression(e)) base = e.name.text;
  else if (ts.isCallExpression(e)) {
    const c = e.expression;
    if (ts.isIdentifier(c)) base = c.text;
    else if (ts.isPropertyAccessExpression(c)) base = ts.isIdentifier(c.expression) && /^(Math|String|Number)$/.test(c.expression.text) && e.arguments[0] ? nameFor(e.arguments[0], new Set()) : c.name.text;
  } else if (ts.isElementAccessExpression(e) && ts.isIdentifier(e.expression)) base = e.expression.text;
  base = base.replace(/[^A-Za-z0-9_]/g, '') || 'v';
  if (/^(toLocaleString|toFixed|round|abs|String|Number|fmtNum|kcal)$/.test(base)) base = 'n';
  let n = base;
  let i = 2;
  while (used.has(n)) n = `${base}${i++}`;
  used.add(n);
  return n;
}

function isSkipLine(sf, node) {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
  return /i18n-skip/.test(sf.text.split('\n')[line] ?? '');
}

/** 글자 조각 · 값 조각 목록 → t(...) 호출 글 */
function buildCall(fn, parts, sf) {
  const used = new Set();
  let key = '';
  const vars = [];
  for (const p of parts) {
    if (typeof p === 'string') key += p.replace(/[{}]/g, (m) => (m === '{' ? '｛' : '｝'));
    else {
      const name = nameFor(p, used);
      key += `{${name}}`;
      const txt = p.getText(sf);
      vars.push(txt === name ? name : `${name}: ${txt}`);
    }
  }
  return vars.length ? `${fn}('${esc(key)}', { ${vars.join(', ')} })` : `${fn}('${esc(key)}')`;
}

/** a + b + c 를 왼쪽부터 펼친다 — 글자(문자열)가 하나라도 있어야 문자열 더하기다 */
function flattenPlus(n, out) {
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    flattenPlus(n.left, out);
    flattenPlus(n.right, out);
  } else if (ts.isParenthesizedExpression(n) && ts.isBinaryExpression(n.expression) && n.expression.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    flattenPlus(n.expression, out);
  } else out.push(n);
  return out;
}

let changedFiles = 0;
let changes = 0;
const manual = [];

function processFile(file) {
  let src = fs.readFileSync(file, 'utf8');
  if (!KO.test(src) || /i18n-skip-file/.test(src.slice(0, 400))) return;
  let fileChanged = false;
  let fn = 't';
  for (let pass = 0; pass < 6; pass++) {
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    // 파일 안에 t 라는 이름이 이미 있으면(매개변수 · 변수) tx 를 쓴다
    if (pass === 0) {
      let clash = false;
      const look = (n) => {
        if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === 't') clash = true;
        if (ts.isImportSpecifier(n) && n.name.text === 't' && !/i18n/.test(n.parent.parent.parent.moduleSpecifier.getText(sf))) clash = true;
        ts.forEachChild(n, look);
      };
      look(sf);
      fn = clash ? 'tx' : 't';
    }
    const edits = [];
    const claimed = [];
    const inside = (n) => claimed.some(([a, b]) => n.getStart() >= a && n.getEnd() <= b);
    const claim = (n, text) => {
      if (inside(n)) return;
      claimed.push([n.getStart(), n.getEnd()]);
      edits.push([n.getStart(), n.getEnd(), text]);
    };
    const visit = (n) => {
      // 이미 t(...) 안이면 그대로
      // 이미 t(...) 면 첫 인자(열쇠)는 그대로 두고 값 쪽만 본다
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === fn || n.expression.text === 'plural' || n.expression.text === 'tr')) {
        n.arguments.slice(1).forEach(visit);
        return;
      }
      if (ts.isImportDeclaration(n)) return;
      if (ts.isCallExpression(n) && /^console\./.test(n.expression.getText(sf))) return;
      if (ts.isTemplateExpression(n) && KO.test(n.getText(sf)) && !isSkipLine(sf, n)) {
        const parts = [n.head.text];
        for (const sp of n.templateSpans) parts.push(sp.expression, sp.literal.text);
        claim(n, buildCall(fn, parts.filter((p) => p !== ''), sf));
        return;
      }
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && !isSkipLine(sf, n)) {
        const flat = flattenPlus(n, []);
        const isStr = (x) => ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) || ts.isTemplateExpression(x);
        if (flat.some((x) => (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) && KO.test(x.text))) {
          // a + b + '글자' 는 앞 둘을 숫자로 더한다 — 펼치면 뜻이 바뀌니 손으로
          if (!isStr(flat[0]) && !isStr(flat[1])) {
            const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
            manual.push(`${path.relative(ROOT, file)}:${line + 1} (숫자 더하기)`);
            return;
          }
          const parts = flat.map((x) => (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) ? x.text : x));
          claim(n, buildCall(fn, parts, sf));
          return;
        }
      }
      if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText(sf)) && n.initializer && !isSkipLine(sf, n)) {
        const init = n.initializer;
        if (ts.isStringLiteral(init) && KO.test(init.text)) {
          claim(init, `{${fn}('${esc(init.text)}')}`);
          return;
        }
        if (ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression)) && KO.test(init.expression.text)) {
          claim(init.expression, `${fn}('${esc(init.expression.text)}')`);
          return;
        }
      }
      if (ts.isJsxElement(n) && !isSkipLine(sf, n)) {
        const kids = n.children.filter((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
        const hasKo = kids.some((c) => ts.isJsxText(c) && KO.test(c.text));
        const hasExpr = kids.some((c) => ts.isJsxExpression(c) && c.expression);
        const hasJsx = (x) => { let f = false; const look = (y) => { if (ts.isJsxElement(y) || ts.isJsxSelfClosingElement(y) || ts.isJsxFragment(y)) f = true; else ts.forEachChild(y, look); }; look(x); return f; };
        const onlyTextExpr = kids.every((c) => ts.isJsxText(c) || (ts.isJsxExpression(c) && (!c.expression || !hasJsx(c.expression))));
        if (hasKo && hasExpr) {
          if (!onlyTextExpr) {
            const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
            manual.push(`${path.relative(ROOT, file)}:${line + 1}`);
          } else {
            // 조각 잇기 — JSX 의 공백 규칙(줄바꿈 + 들여쓰기는 없어짐, 줄 안 공백은 남음)
            const parts = [];
            for (const c of n.children) {
              if (ts.isJsxText(c)) {
                let txt = c.text.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
                if (/\n/.test(txt)) txt = txt.split('\n').map((l, i, a) => (i === 0 ? l.replace(/\s+$/, '') : i === a.length - 1 ? l.replace(/^\s+/, '') : l.trim())).filter((l, i, a) => l !== '' || i === 0 || i === a.length - 1).join(' ').replace(/^ +| +$/g, (m) => (m.length ? ' ' : ''));
                if (txt) parts.push(txt);
              } else if (c.expression) {
                const e = c.expression;
                if (ts.isStringLiteral(e)) parts.push(e.text);
                else parts.push(e);
              }
            }
            // 앞뒤 공백 정리
            // 줄바꿈이 낀 앞뒤 공백만 없앤다(한 줄 안의 공백은 JSX 에서도 남는다)
            const firstTxt = n.children[0];
            const lastTxt = n.children[n.children.length - 1];
            if (typeof parts[0] === 'string' && ts.isJsxText(firstTxt) && /^\s*\n/.test(firstTxt.text)) parts[0] = parts[0].replace(/^\s+/, '');
            const last = parts.length - 1;
            if (typeof parts[last] === 'string' && ts.isJsxText(lastTxt) && /\n\s*$/.test(lastTxt.text)) parts[last] = parts[last].replace(/\s+$/, '');
            const first = n.children[0];
            const lastChild = n.children[n.children.length - 1];
            claim({ getStart: () => first.getStart(sf, false) === first.pos ? first.pos : first.pos, getEnd: () => lastChild.end }, `{${buildCall(fn, parts.filter((p) => p !== ''), sf)}}`);
            return;
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    if (!edits.length) break;
    edits.sort((a, b) => b[0] - a[0]);
    for (const [a, b, text] of edits) src = src.slice(0, a) + text + src.slice(b);
    changes += edits.length;
    fileChanged = true;
  }
  if (!fileChanged) return;
  // import 넣기
  const rel = path.relative(path.dirname(file), path.join(ROOT, 'src/i18n')).replace(/\\/g, '/');
  const spec = rel.startsWith('.') ? rel : `./${rel}`;
  const want = fn === 't' ? 't' : 't as tx';
  const importRe = new RegExp(`import \\{([^}]*)\\} from '${spec.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}';`);
  const m = importRe.exec(src);
  if (m) {
    const names = m[1].split(',').map((x) => x.trim()).filter(Boolean);
    if (!names.includes(want)) src = src.replace(importRe, `import { ${[...names, want].join(', ')} } from '${spec}';`);
  } else {
    // 마지막 import 다음 줄에
    const lines = src.split('\n');
    let lastImport = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^import\s/.test(lines[i])) {
        let j = i;
        while (!/;\s*$/.test(lines[j]) && j < lines.length - 1) j++;
        lastImport = j;
        i = j;
      }
    }
    lines.splice(lastImport + 1, 0, `import { ${want} } from '${spec}';`);
    src = lines.join('\n');
  }
  changedFiles++;
  if (!DRY) fs.writeFileSync(file, src);
}

const files = ['app', 'src'].flatMap((d) => walk(path.join(ROOT, d), [])).filter((f) => !PREFIX.length || PREFIX.some((p) => path.relative(ROOT, f).startsWith(p)));
for (const f of files) processFile(f);
console.log(`${DRY ? '(dry) ' : ''}파일 ${changedFiles}개 · 바꾼 곳 ${changes}`);
if (manual.length) console.log(`손으로 볼 곳(JSX 안에 다른 태그가 섞임) ${manual.length}:\n  ${manual.join('\n  ')}`);
