import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chevrons, planNote } from '../planMark';
import { readFileSync } from 'node:fs';
import { normalizeSub } from '../subscription';

const T0 = Date.parse('2027-01-01T00:00:00Z');
const sub = (o: object) => normalizeSub({ tier: 'pro', status: 'active', source: 'android', productId: 'x', expiresAt: '2027-01-11T00:00:00Z', ...o });

test('마크: 프리미엄 두 줄 · MAX 세 줄이고 24칸 안에 든다', () => {
  for (const n of [2, 3] as const) {
    const d = chevrons(n);
    assert.equal(d.split('M').length - 1, n);
    const nums = d.match(/[\d.]+/g)!.map(Number);
    assert.ok(Math.min(...nums) >= 0 && Math.max(...nums) <= 24);
  }
});

test('남은 날: 저절로 이어지는 구독에는 안 보이고, 체험 · 받은 이용권 · 해지 예약에는 보인다', () => {
  assert.equal(planNote(sub({}), T0), null);
  assert.equal(planNote(sub({ status: 'trial' }), T0), 10);
  assert.equal(planNote(sub({ source: 'promo' }), T0), 10);
  assert.equal(planNote(sub({ status: 'canceled' }), T0), 10);
  assert.equal(planNote(sub({ source: 'admin', expiresAt: null }), T0), null);
});

test('잠긴 기능 옆에는 늘 자물쇠와 요금제 이름이 붙는다 — MAX 에만 있는 기능은 MAX 전용(12/29)', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.match(read('src/components/PlanMark.tsx'), /max \? 'MAX 전용' : '프리미엄 · MAX 전용'/);
  assert.match(read('src/components/ProLock.tsx'), /<PlanLock max=\{isMaxFeature\(feature\)\} \/>/);
  assert.match(read('src/components/meal/MealLog.tsx'), /<PlanLock max short \/>/);
  for (const p of ['app/routine/index.tsx', 'app/tabs/diet.tsx', 'app/tabs/plan.tsx', 'src/components/onboard/basicSteps.tsx']) assert.match(read(p), /<PlanLock/, p);
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>;
    assert.ok(d['MAX 전용'] && d['프리미엄 · MAX 전용'], l);
  }
});

test('취소 버튼은 말한 대로 크다 — 대문짝만하다고 적어 두고 작으면 안 된다(12/29)', () => {
  const s = readFileSync('app/subscribe.tsx', 'utf8');
  assert.match(s, /대문짝만한 \[취소하기\] 버튼/);
  assert.ok(Number(/cancelBtn: \{[\s\S]*?minHeight: (\d+)/.exec(s)?.[1]) >= 60);
});
