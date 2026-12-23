/**
 * 곁표(foodNut) 점검 — `cd functions && npm run build` 뒤에:
 *   node scripts/food-db/test_nut.js <저장소 경로>
 * 음식표와 열쇠가 맞는지, 포함 관계(당류 ≤ 탄수화물 · 포화 ≤ 지방)가 깨진 줄이 없는지, 잘 아는 음식 값이 말이 되는지 본다.
 */
const path = require('path');
const assert = require('assert');
const repo = path.resolve(process.argv[2] || '.');
const { findFood, foodDbKeySig } = require(path.join(repo, 'functions/lib/foodDb.js'));
const { foodNut, nutPerUnit } = require(path.join(repo, 'functions/lib/foodNut.js'));
const pm = require(path.join(repo, 'functions/lib/photoMeal.js'));

const sig = foodDbKeySig();
assert(sig && sig.nRep > 10000 && sig.nEx > 200000, '음식표를 읽지 못함');
const first = foodNut({ i: 0 });
assert(first !== undefined || foodNut({ i: 1 }) !== undefined, '곁표를 읽지 못함(열쇠 지문이 안 맞을 수 있다)');

let n = 0, withC = 0, est = 0, bad = 0, micro = 0;
for (let i = 0; i < sig.nRep + sig.nEx; i++) {
  const a = foodNut({ i });
  if (!a) continue;
  n++;
  const { c, f, su, sf } = a.v;
  if (c != null && f != null) withC++;
  if (a.est && (a.est.includes('c') || a.est.includes('f'))) est++;
  if (a.est && a.est.some((k) => a.v[k] == null)) bad++;
  if (a.v.ca != null) micro++;
  if ((su != null && c != null && su > c + 0.011) || (sf != null && f != null && sf > f + 0.011)) bad++;
}
console.log({ keys: sig.nRep + sig.nEx, withAny: n, carbFat: withC, estimated: est, calcium: micro, containBroken: bad });
assert.strictEqual(bad, 0, '당류 > 탄수화물 또는 포화 > 지방인 줄이 있다');
assert(withC / (sig.nRep + sig.nEx) > 0.95);

const near = (a, b, tol) => Math.abs(a - b) <= tol;
const get = (name) => { const d = findFood(name); assert(d, name + ' 없음'); const a = foodNut(d); assert(a, name + ' 성분 없음'); return { d, a }; };
// 잘 아는 음식 — 100g 당. 넉넉한 범위로(자료가 바뀌어도 터무니없는 값만 잡는다)
{ const { a } = get('쌀밥'); assert(near(a.v.c, 35, 6) && a.v.f < 2, '쌀밥'); assert(!a.est || !a.est.includes('c')); }
{ const { a } = get('닭가슴살'); assert(a.v.c < 3 && a.v.f < 6, '닭가슴살'); }
{ const { a } = get('삶은계란'); assert(near(a.v.f, 10, 4) && a.v.ch > 200, '삶은계란'); }
{ const { a } = get('김치찌개'); assert(a.v.na > 150 && a.v.na < 800 && a.v.ca != null, '김치찌개'); assert.strictEqual(a.gen, 'lab'); }
{ const { a } = get('신라면'); assert(a.v.na > 1000 && near(a.v.c, 65, 12), '신라면'); }
{ const { a, d } = get('빅맥'); assert(near(4 * a.v.c + 4 * d.p + 9 * a.v.f, d.kcal, d.kcal * 0.15), '빅맥 열량 맞춤'); }
{ const { a, d } = get('와퍼'); assert(a.est && a.est.includes('c') && a.est.includes('f'), '와퍼 탄 · 지는 어림'); assert(!a.est.includes('na') && !a.est.includes('su'), '표시가 있는 성분은 어림이 아니다'); assert(near(4 * a.v.c + 4 * d.p + 9 * a.v.f, d.kcal, d.kcal * 0.05), '어림은 열량에 맞아야'); assert(a.v.ca === undefined || a.est.includes('ca'), '공식 값이 없는 성분은 없음이거나 어림 표시'); }

// 기록 항목: 단위 1 당 묶음이 양과 같이 움직인다
{ const it = pm.textItem('김치찌개 300g'); assert(it.x && near(it.x.na * it.q, 1062, 30), JSON.stringify(it)); assert(!it.xe, '분석값이 다 있는 음식은 어림이 없다'); }
{ const it = pm.textItem('삶은 계란 2개'); assert(it.x && near(it.x.f * it.q, 8.7, 2)); }
{ const it = pm.normalizePhotoItem({ n: '외계인요리', q: 100, u: 'g', kcal100: 200, p100: 10 }); assert(it && it.approx && it.x === undefined, 'AI 어림 항목에는 붙이지 않는다'); }
{ const it = pm.relookupItem({ n: '외계인요리', q: 1, u: '개', k1: 300, p1: 5 }); assert(it && it.kept && it.x === undefined, '옛 값 그대로인 항목에도 붙이지 않는다'); }
assert.deepStrictEqual(nutPerUnit({ v: { c: 37.33 } }, 210), { c: 78.39 });
assert.strictEqual(nutPerUnit(undefined, 100), undefined);
console.log('곁표 점검 통과');
