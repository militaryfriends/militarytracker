/** 요금제 고르는 곳(12/25 대표) — 권하는 것은 프리미엄, 맥스는 꼭 필요한 사람만. 1/3 부터 요금제는 프리미엄 하나, 가격은 고정 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { COACH_PER_DAY, MAX_FEATURES, MAX_ON_SALE, PHOTO_PER_DAY, PRODUCTS, YEARLY_PRODUCTS, isMaxProduct } from '../../config/entitlements';

const src = readFileSync('app/subscribe.tsx', 'utf8');
const table = src.slice(src.indexOf('function PlanTable'), src.indexOf('export default function SubscribeScreen'));
const screen = src.slice(src.indexOf('export default function SubscribeScreen'), src.indexOf('const s = themed('));

test("'강력 추천'은 PREMIUM에만 붙는다", () => {
  for (const p of [...PRODUCTS, ...YEARLY_PRODUCTS]) assert.equal(!!p.best, !isMaxProduct(p.id), p.id);
  assert.match(table, /recommend && hasMax \? \(c\.key === 'premium' && !!prem\.best \? '강력 추천' : '\\u00a0'\) : null/);
  // 이미 쓰는 사람 · 사진 때문에 온 사람(프리미엄에는 사진이 없다) · 고를 것이 없는 사람에게는 붙이지 않는다
  assert.match(screen, /recommend=\{choosing && !pro && f !== 'photo_meal'\}/);
  // 눈으로 보는 것은 귀로도 들린다
  assert.match(table, /accessibilityLabel=\{\[bestOf\(c\)\?\.trim\(\) \? t\('강력 추천'\) : ''/);
});

test('요금제는 PREMIUM 하나 — MAX에만 있던 것이 모두 PREMIUM에 있다(2027-01-03 대표)', () => {
  assert.equal(MAX_ON_SALE, false);
  assert.deepEqual([...MAX_FEATURES], []);
  const rows = [...src.slice(src.indexOf('const ROWS'), src.indexOf('function PlanTable')).matchAll(/^ {2}\['([^']+)', \[(.+)\]\],$/gm)];
  assert.equal(rows.length, 8);
  for (const [, name, cells] of rows) {
    const c = cells.split(/, (?=true|false|t\()/);
    assert.equal(c.length, 3, cells);
    assert.equal(c[1].replace('.premium', '.max'), c[2], name);
    assert.notEqual(c[1], 'false', name);
  }
  assert.equal(COACH_PER_DAY.premium, 30);
  for (const f of ['app/project/index.tsx', 'src/components/ProLock.tsx', 'src/config/entitlements.ts']) assert.match(readFileSync(f, 'utf8'), new RegExp(`하루 ${COACH_PER_DAY.premium}[회번]`), f);
  // 서버 한도와 같은 값
  const q = readFileSync('functions/src/quota.ts', 'utf8');
  assert.match(q, new RegExp(`coach: \\{ limit: ${COACH_PER_DAY.premium},`));
  assert.match(q, new RegExp(`photo: \\{ limit: ${PHOTO_PER_DAY},`));
  assert.match(readFileSync('functions/src/entitlement.ts', 'utf8'), /MAX_FEATURES: readonly Feature\[\] = \[\];/);
});

test('안내는 MAX를 살 수 있는 사람에게만, 요금제 표보다 먼저', () => {
  assert.match(screen, /const guide = !choosing \|\| pick\.month\.max\.unavailable \? null/);
  const body = screen.slice(screen.indexOf('<TopBar title={PRO_NAME}'));
  const at = (x: string) => { const i = body.indexOf(x); assert.ok(i > 0, x); return i; };
  assert.ok(at('{guide ? (') < at("{toggle === 'both'") && at("{toggle === 'both'") < at('<PlanTable products'));
});

test('먼저 시작한 사람의 가격은 올리지 않는다 — 약관의 약속', () => {
  const [law, changes] = readFileSync('public/terms.html', 'utf8').split('버전 1.2에서 바뀌는 내용');
  assert.match(law, /출시 가격\(한국 기준 월 9,900원\)에 프리미엄 월 구독을 시작한 회원에게는 구독을 이어 가는 동안 그 가격을 올리지 않습니다\./);
  // 조건은 '안 끊기' 하나뿐 — 연간 · 맥스로 갔다 와도 같다
  assert.match(law, /그동안 다른 구독으로 바꿨다가 프리미엄 월 구독으로 돌아와도 같은 가격입니다\./);
  assert.match(law, /구독이 끝난 뒤 다시 시작하면 그때 스토어에 표시된 가격이 적용됩니다\./);
  assert.match(changes, /출시 가격에 프리미엄 월 구독을 시작한 회원은 구독을 이어 가는 동안 가격이 오르지 않는다고 적었습니다\. 다른 구독으로 바꿨다가 돌아와도 같습니다\./);
});
