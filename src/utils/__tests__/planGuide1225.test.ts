/** 요금제 고르는 곳(12/25 대표) — 권하는 것은 프리미엄, 맥스는 꼭 필요한 사람만. 가격은 판 적 없는 값에 줄을 긋는 대신 오를 날을 말한다 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { COACH_PER_DAY, PRODUCTS, YEARLY_PRODUCTS, isMaxProduct } from '../../config/entitlements';

const src = readFileSync('app/subscribe.tsx', 'utf8');
const table = src.slice(src.indexOf('function PlanTable'), src.indexOf('export default function SubscribeScreen'));
const screen = src.slice(src.indexOf('export default function SubscribeScreen'), src.indexOf('function UnverifiedHint'));

test("'강력 추천'은 프리미엄에만 붙는다", () => {
  for (const p of [...PRODUCTS, ...YEARLY_PRODUCTS]) assert.equal(!!p.best, !isMaxProduct(p.id), p.id);
  assert.match(table, /recommend && hasMax \? \(c\.key === 'premium' && !!prem\.best \? '강력 추천' : '\\u00a0'\) : null/);
  // 이미 쓰는 사람 · 사진 때문에 온 사람(프리미엄에는 사진이 없다) · 고를 것이 없는 사람에게는 붙이지 않는다
  assert.match(screen, /recommend=\{choosing && !pro && f !== 'photo_meal'\}/);
  // 눈으로 보는 것은 귀로도 들린다
  assert.match(table, /accessibilityLabel=\{\[bestOf\(c\)\?\.trim\(\) \? t\('강력 추천'\) : ''/);
});

test("'맥스는 코치 횟수 · 사진 칼로리만 더 있다'가 표와 같다 — 표에 맥스만의 줄이 늘면 안내 글도 고친다", () => {
  const rows = [...src.slice(src.indexOf('const ROWS'), src.indexOf('function PlanTable')).matchAll(/^ {2}\['([^']+)', \[(.+)\]\],$/gm)];
  assert.equal(rows.length, 8);
  const differ = rows.filter(([, , cells]) => {
    const c = cells.split(/, (?=true|false|t\()/);
    assert.equal(c.length, 3, cells);
    return c[1] !== c[2];
  }).map(([, name]) => name);
  assert.deepEqual(differ, ['AI 코치', '사진으로 칼로리 추정']);
  assert.ok(COACH_PER_DAY.max > COACH_PER_DAY.premium);
  assert.match(screen, /맥스는 코치에게 하루 \{n\}번 넘게 묻거나, 사진으로 칼로리를 보고 싶은 분만 고르시면 돼요\.', \{ n: COACH_PER_DAY\.premium \}/);
});

test('안내는 맥스를 살 수 있는 사람에게만, 요금제 표보다 먼저', () => {
  assert.match(screen, /const guide = !choosing \|\| !list\.some\(\(p\) => isMaxProduct\(p\.id\) && !p\.unavailable\) \? null/);
  const body = screen.slice(screen.indexOf('<TopBar title={PRO_NAME}'));
  const at = (x: string) => { const i = body.indexOf(x); assert.ok(i > 0, x); return i; };
  assert.ok(at('{guide ? (') < at('s.periodRow}') && at('s.periodRow}') < at('<PlanTable products'));
});

test('출시가 안내는 월간 프리미엄을 고른 때만, 표 바로 아래 결제 버튼 가까이. 줄은 긋지 않는다', () => {
  assert.match(screen, /const rise = choosing \? priceRiseOf\(pickedProduct, localDate\(\)\) : null;/);
  assert.equal(src.split('priceRiseOf(').length - 1, 1);
  const body = screen.slice(screen.indexOf('<TopBar title={PRO_NAME}'));
  const i = body.indexOf('{rise ? (');
  assert.ok(i > body.indexOf('<PlanTable products') && i < body.indexOf('<PrimaryBtn\n              label={upgrade'));
  assert.doesNotMatch(src, /line-through/);
});

test('먼저 시작한 사람의 가격은 올리지 않는다 — 앱과 약관이 같은 약속', () => {
  const [law, changes] = readFileSync('public/terms.html', 'utf8').split('버전 1.2에서 바뀌는 내용');
  assert.match(screen, /그 전에 시작하시면 구독하는 동안 계속 월 \{price\}원이에요\./);
  assert.match(law, /출시 가격\(한국 기준 월 9,900원\)에 프리미엄 월 구독을 시작한 회원에게는 구독을 이어 가는 동안 그 가격을 올리지 않습니다\./);
  // 조건은 '안 끊기' 하나뿐 — 연간 · 맥스로 갔다 와도 같다
  assert.match(law, /그동안 다른 구독으로 바꿨다가 프리미엄 월 구독으로 돌아와도 같은 가격입니다\./);
  assert.match(law, /구독이 끝난 뒤 다시 시작하면 그때 스토어에 표시된 가격이 적용됩니다\./);
  assert.match(changes, /출시 가격에 프리미엄 월 구독을 시작한 회원은 구독을 이어 가는 동안 가격이 오르지 않는다고 적었습니다\. 다른 구독으로 바꿨다가 돌아와도 같습니다\./);
});
