// 바코드 표(functions/data/barcode.tsv.gz)와 찾기 함수(functions/lib/barcode) 점검.
//   cd functions && npm run build && cd .. && node scripts/food-db/barcode/test_barcode.js .
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const assert = require('assert');
const root = path.resolve(process.argv[2] || '.');
const b = require(path.join(root, 'functions', 'lib', 'barcode'));

// 검증 숫자
assert.strictEqual(b.gtin13('8801043015653'), '8801043015653');
assert.strictEqual(b.gtin13('8801043015654'), null);
assert.strictEqual(b.gtin13('88001050'), '0000088001050'); // 8자리
assert.strictEqual(b.gtin13('08801043015653'), '8801043015653'); // 0으로 시작하는 14자리
assert.strictEqual(b.gtin13('18801043015650'), null); // 묶음 단위
assert.strictEqual(b.gtin13('abc'), null);

const lines = zlib.gunzipSync(fs.readFileSync(path.join(root, 'functions', 'data', 'barcode.tsv.gz'))).toString('utf8').split('\n').filter(Boolean);
assert.strictEqual(b.barcodeTableSize(), lines.length);
let prev = '';
let found = 0, withItem = 0, piece = 0;
for (let i = 0; i < lines.length; i++) {
  const f = lines[i].split('\t');
  assert.strictEqual(f.length, 5, `칸 수 ${i}`);
  assert.ok(/^\d{13}$/.test(f[0]) && f[0] > prev, `바코드 순서 ${f[0]}`);
  assert.strictEqual(b.gtin13(f[0]), f[0], `검증 숫자 ${f[0]}`);
  assert.ok(f[1].trim(), '이름');
  prev = f[0];
  if (i % 5) continue;
  const a = b.answerCode(f[0]);
  assert.strictEqual(a.found, true);
  found++;
  if (!a.item) continue;
  withItem++;
  const it = a.item;
  assert.ok(it.k1 >= 0 && it.p1 >= 0 && it.q > 0 && it.u, `값 ${f[0]}`);
  const kcal = it.k1 * it.q;
  assert.ok(kcal < 5000, `한 단위 열량이 너무 큼 ${f[0]} ${f[1]} ${kcal}`);
  if (it.g1) piece++;
  if (it.x && it.x.c != null && it.x.su != null) assert.ok(it.x.su <= it.x.c * 1.001 + 1e-6, `당류 > 탄수화물 ${f[0]}`);
}
assert.deepStrictEqual(b.answerCode('8801043015654'), {}); // 검증 숫자 틀림 — 묻지 않은 것과 같다
assert.strictEqual(b.answerCode('2000000000008').found, false); // 표에 없는 바코드
const n = b.answerName('신라면');
assert.ok(n.found && n.exact && n.item.k1 > 300, '이름으로 찾기');
assert.strictEqual(b.answerName('없는음식이름xyz').found, false);
console.log(`바코드 표 점검 통과 — ${lines.length}줄 · 5줄에 1줄 찾기 ${found} · 값 있음 ${withItem}(${(withItem * 100 / found).toFixed(1)}%) · 그중 1개 무게 앎 ${piece}`);
