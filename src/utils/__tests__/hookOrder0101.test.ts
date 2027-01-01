// 훅은 이른 return 앞에서만 부른다(1/1: 오늘 탭에서 플랜을 기다리는 화면 뒤에 훅을 하나 더해, 플랜이 도착하거나 로그아웃하는 순간 화면이 멈췄다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const files = (d: string): string[] => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? (n === '__tests__' || n === 'node_modules' ? [] : files(p)) : /\.tsx?$/.test(n) ? [p] : [];
});
const isFn = (n: ts.Node): boolean => ts.isFunctionLike(n);
const leaves = (n: ts.Node): boolean => ts.isReturnStatement(n) || (!isFn(n) && !!ts.forEachChild(n, (c) => leaves(c) || undefined));
const hookIn = (n: ts.Node): string | undefined => {
  if (isFn(n)) return undefined;
  if (ts.isCallExpression(n)) {
    const name = ts.isIdentifier(n.expression) ? n.expression.text : ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : '';
    if (/^use[A-Z]/.test(name)) return name;
  }
  return ts.forEachChild(n, hookIn);
};

test('어느 화면도 이른 return 뒤에서 훅을 부르지 않는다', () => {
  const bad: string[] = [];
  for (const f of [...files('app'), ...files('src')]) {
    const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const walk = (n: ts.Node): void => {
      if (isFn(n) && (n as ts.FunctionLikeDeclaration).body && ts.isBlock((n as ts.FunctionLikeDeclaration).body!)) {
        let out = false;
        for (const st of ((n as ts.FunctionLikeDeclaration).body as ts.Block).statements) {
          const h = out ? hookIn(st) : undefined;
          if (h) bad.push(`${f}:${sf.getLineAndCharacterOfPosition(st.getStart()).line + 1} ${h}`);
          if (!ts.isReturnStatement(st) && !ts.isFunctionDeclaration(st) && leaves(st)) out = true;
        }
      }
      ts.forEachChild(n, walk);
    };
    walk(sf);
  }
  assert.deepEqual(bad, []);
});
