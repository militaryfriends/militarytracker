/** 구독 넛지 2차(12/29) : 일주일째 물음 · 해지 앞 한 장 · 단계 응원 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { HELPS, LEAVE_HELPS, WEEK_HELPS } from '../../data/helps';
import { TALKS, type Facts } from '../../data/coachTalk';
import { goHelp } from '../goHelp';
import { weekNote } from '../onceNote';
import { monthsToday, RUN_WEEKS, weekRun } from '../stageCheer';
import { normalizeSub } from '../subscription';

const read = (p: string) => readFileSync(p, 'utf8');
const DAY = 86_400_000;
const NOW = new Date('2027-01-08T19:00:00').getTime();

test('일주일째 물음 : 무료 7일째부터 9일째까지 한 번, 결제 안내가 갈 때는 묻지 않는다', () => {
  const at = (day: number, len = 14, x: object = {}, saved = {}) => weekNote({
    now: NOW, start: NOW - day * DAY, saved,
    sub: normalizeSub({ tier: 'pro', status: 'trial', source: 'ios', productId: 'mt_pro_monthly', expiresAt: new Date(NOW + (len - day) * DAY).toISOString(), ...x }),
  });
  assert.deepEqual([6.9, 7, 9.9, 10].map((d) => !!at(d)), [false, true, true, false]);
  assert.ok(at(7, 90));
  assert.equal(at(7, 10), null);
  assert.equal(at(7, 14, { status: 'canceled' }), null);
  assert.equal(at(7, 14, { status: 'active' }), null);
  assert.equal(at(7, 14, {}, { week: at(7) }), null);
});
test('몇 주 연속 : 한 주라도 거르면 끊기고, 다 알지 못하는 긴 기록은 말하지 않는다', () => {
  const weeks = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse('2027-01-06T00:00:00Z') - i * 7 * DAY).toISOString().slice(0, 10));
  assert.equal(weekRun(weeks(4), '2027-01-08', true), 4);
  assert.equal(weekRun([...weeks(2), '2026-12-15'], '2027-01-08', true), 2);
  assert.equal(weekRun(weeks(4), '2027-01-12', true), 0);
  assert.equal(weekRun(weeks(8), '2027-01-08', false), 0);
  assert.equal(weekRun([...weeks(4), '2026-12-01'], '2027-01-08', false), 4);
  // 월요일에 시작하는 한 주
  assert.equal(weekRun(['2027-01-04', '2027-01-03'], '2027-01-04', true), 2);
  assert.deepEqual(RUN_WEEKS, [2, 4, 8, 12]);
});
test('만난 지 몇 달 : 그날에만, 짧은 달은 마지막 날에', () => {
  assert.equal(monthsToday('2026-10-08', '2027-01-08'), 3);
  assert.equal(monthsToday('2026-10-08', '2027-01-09'), 0);
  assert.equal(monthsToday('2027-01-31', '2027-02-28'), 1);
  assert.equal(monthsToday('2027-01-08', '2027-01-08'), 0);
});
test('10% · 90% 응원이 25 · 75와 겹치지 않고, 새 응원은 모두 하루 하나 규칙을 지난다', () => {
  const f = (pct: number) => ({ pct, joined: 30, hour: 12 }) as Facts;
  const hit = (pct: number) => TALKS.filter((x) => /^pct/.test(x.id) && x.when(f(pct))).map((x) => x.id);
  assert.deepEqual([5, 10, 24, 25, 74, 75, 89, 90, 99, 100].map((n) => hit(n).join()), ['', 'pct10', 'pct10', 'pct25', 'pct50', 'pct75', 'pct75', 'pct90', 'pct90', '']);
  for (const id of ['pct10', 'pct90', 'doneRun', 'months']) assert.ok(TALKS.find((x) => x.id === id)?.cheer, id);
  // 무료 기간의 회원에게 같은 것을 두 번 묻지 않는다
  const week = TALKS.find((x) => x.id === 'newWeek')!;
  assert.deepEqual([week.when({ joined: 7, hour: 12 } as Facts), week.when({ joined: 7, hour: 12, trial: true } as Facts)], [true, false]);
});
test('안 맞는 까닭 : 있는 화면으로만 잇고, 붙잡는 말 · 깎아 준다는 말 · 지키지 못할 말이 없다', () => {
  assert.equal(WEEK_HELPS.length, 3);
  for (const k of [...WEEK_HELPS, ...LEAVE_HELPS]) {
    const h = HELPS[k];
    assert.doesNotMatch(h.label + h.line, /할인|정가|깎|아쉽|혜택|놓치|고칠게요|—/, k);
    if (h.go) assert.ok(existsSync(`app${h.go.to.split('?')[0]}.tsx`), h.go.to);
  }
  // 고른 것은 어디에도 남기지 않는다
  for (const p of ['src/components/LeaveSheet.tsx', 'src/data/helps.ts', 'src/utils/goHelp.ts']) assert.doesNotMatch(read(p), /AsyncStorage|setDoc|httpsCallable|fetch\(/, p);
  assert.match(read('app/tabs/plan.tsx'), /tune: tuneQ/);
  assert.match(read('app/profile/edit.tsx'), /at === 'food'/);
});
test('안 썼다는 말을 먼저 꺼내지 않는다', () => {
  for (const p of ['src/components/CoachMoment.tsx', 'src/components/OnceNote.tsx', 'src/components/LeaveSheet.tsx']) {
    assert.doesNotMatch(read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), /못 써 보|안 쓰셨|안 하셨|한 번도/, p);
  }
});
test('새 글은 네 언어에 다 있다', () => {
  const lines = [...Object.values(HELPS).flatMap((h) => [h.label, h.line, ...(h.go ? [h.go.label] : [])]),
    ...['pct10', 'pct90', 'doneRun', 'months'].flatMap((id) => [...TALKS.find((x) => x.id === id)!.lines]),
    '해지 전에 알려 드릴게요', '직접 하신 것', '어떤 점이 안 맞으셨어요?', '안 고르셔도 돼요.', '다른 이유', '계속 쓰기', '해지하러 가기', '해지해도 {date}까지는 그대로 쓰세요.'];
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>;
    for (const k of lines) assert.ok(d[k], `${l}: ${k}`);
  }
});
test('도와주는 화면으로 : 탭 안에서는 탭을 옮기고, 위에 쌓인 화면에서는 걷고 간다', () => {
  const run = (to: string, path: string) => {
    const hit: string[] = [];
    const r = { dismissTo: () => hit.push('dismissTo'), navigate: () => hit.push('navigate'), push: () => hit.push('push') };
    goHelp(r as never, to, path);
    return hit.join();
  };
  assert.equal(run('/tabs/plan?tune=1', '/tabs/home'), 'navigate');
  assert.equal(run('/tabs/plan?tune=1', '/subscribe'), 'dismissTo');
  assert.equal(run('/project/keep', '/subscribe'), 'push');
});
