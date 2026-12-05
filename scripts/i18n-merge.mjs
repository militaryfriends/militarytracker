#!/usr/bin/env node
/**
 * 번역 묶음 합치기 — 번호 목록으로 번역해 사전 JSON 에 넣는다(열쇠를 다시 타이핑하다 틀리지 않게).
 *   node scripts/i18n-merge.mjs pick <이름> <파일 접두어…>     빠진 글자를 골라 scripts/i18n/<이름>.ko.json + 번호 목록 출력
 *   node scripts/i18n-merge.mjs merge <이름> <사전 이름>        scripts/i18n/<이름>.en.txt("번호<TAB>영어" 줄)를 src/i18n/en/<사전>.json 에 합침
 */
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const D = path.join(ROOT, 'scripts/i18n');
const [cmd, name, ...rest] = process.argv.slice(2);
if (cmd === 'pick') {
  const r = JSON.parse(fs.readFileSync(path.join(D, 'report.json'), 'utf8'));
  const seen = new Set();
  const list = [];
  for (const i of r.missing) {
    if (!rest.some((p) => i.file.startsWith(p))) continue;
    const k = i.text.trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    list.push(k);
  }
  fs.writeFileSync(path.join(D, `${name}.ko.json`), JSON.stringify(list, null, 1));
  list.forEach((k, n) => console.log(`${n}\t${k.replace(/\n/g, '\\n')}`));
  console.error(`${list.length}개 → scripts/i18n/${name}.ko.json`);
} else if (cmd === 'merge') {
  const dictName = rest[0];
  const ko = JSON.parse(fs.readFileSync(path.join(D, `${name}.ko.json`), 'utf8'));
  const lines = fs.readFileSync(path.join(D, `${name}.en.txt`), 'utf8').split('\n').filter((l) => /^\d+\t/.test(l));
  const p = path.join(ROOT, 'src/i18n/en', `${dictName}.json`);
  const dict = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  let n = 0;
  const seen = new Set();
  const skipPath = path.join(ROOT, 'scripts/i18n-skip.json');
  const skip = new Set(fs.existsSync(skipPath) ? JSON.parse(fs.readFileSync(skipPath, 'utf8')) : []);
  for (const l of lines) {
    const tab = l.indexOf('\t');
    const idx = Number(l.slice(0, tab));
    const en = l.slice(tab + 1).replace(/\\n/g, '\n');
    if (!(idx in ko)) { console.error(`번호 ${idx} 없음`); process.exit(1); }
    if (seen.has(idx)) { console.error(`번호 ${idx} 두 번`); process.exit(1); }
    seen.add(idx);
    if (en === '=') { skip.add(ko[idx]); continue; } // '=' 는 번역하지 않음(한국어 그대로) — 건너뛰기 목록에
    dict[ko[idx]] = en;
    n++;
  }
  const miss = ko.map((_, i) => i).filter((i) => !seen.has(i));
  fs.writeFileSync(p, JSON.stringify(dict, null, 1) + '\n');
  fs.writeFileSync(skipPath, JSON.stringify([...skip].sort(), null, 1) + '\n');
  console.log(`${n}개 합침 → ${path.relative(ROOT, p)} (사전 ${Object.keys(dict).length})${miss.length ? ` · 빠진 번호 ${miss.join(',')}` : ''}`);
}
