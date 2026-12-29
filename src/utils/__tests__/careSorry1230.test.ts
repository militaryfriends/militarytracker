import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIET_FAIL, DIET_KEPT, LOG_HOLD, LOG_REFUSED, LOG_STILL, PLAN_FAIL, SORRY, type Sorry } from '../../data/sorry';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';

const all = Object.entries(SORRY) as [string, Sorry][];
const lines = [...all.map(([, x]) => x.body), DIET_FAIL, DIET_KEPT, LOG_HOLD, LOG_REFUSED, LOG_STILL, PLAN_FAIL];

test('남아 있다는 말은 정말 남는 길에서만', () => {
  for (const [k, x] of all) {
    assert.equal(/폰에|올려 둘게요/.test(x.body), x.at === 'hold', k);
    assert.equal(/칸에 그대로|화면에 그대로|이 답은 그대로/.test(x.body), x.at === 'screen', k);
    assert.equal(/돌아가요/.test(x.body), x.at === 'back', k);
  }
});
test('폰에 남는다는 말은 못 올린 것(queued)을 폰에 적는 자리에서만 부른다', () => {
  for (const [file, key] of [['app/tabs/my.tsx', 'weightHold'], ['app/eat.tsx', 'mealHold'], ['app/meal.tsx', 'mealHold'], ['app/barcode.tsx', 'mealHold'], ['src/components/meal/MealLog.tsx', 'mealHold']] as const) {
    const src = readFileSync(file, 'utf8');
    const i = src.indexOf(`saySorry('${key}')`);
    assert.ok(i > 0, file);
    assert.equal(src.split(`saySorry('${key}')`).length, 2, file);
    const near = src.slice(Math.max(0, i - 260), i);
    assert.match(near, /if \(queued\)/, file);
    if (key === 'mealHold') assert.match(near, /queueMealSave\(/, file); else assert.match(near, /addWeight\(record\)/, file);
  }
});
test('기록이 걸린 곳에 기계 말투의 오류 글이 남지 않았다', () => {
  for (const f of ['app/tabs/my.tsx', 'app/tabs/diet.tsx', 'app/tabs/plan.tsx', 'app/eat.tsx', 'app/meal.tsx', 'app/barcode.tsx', 'src/components/meal/MealLog.tsx', 'src/components/AddToPlan.tsx', 'src/components/FocusActions.tsx', 'src/services/coachMoves.ts']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /showAlert\('(오류|오프라인|연결 실패)', '|체중 저장에 실패|서버가 이 (변경|플랜|루틴)을 받지/, f);
  }
});
test('지어낸 감정 · 줄표 없음, 세 언어에 다 있다', () => {
  for (const x of [...lines, ...all.map(([, y]) => y.title)]) {
    assert.doesNotMatch(x, /걱정|보고 싶|기뻐|—|–/, x);
    for (const d of [EN, JA, ZH]) assert.ok(d[x]?.trim(), x);
  }
});
