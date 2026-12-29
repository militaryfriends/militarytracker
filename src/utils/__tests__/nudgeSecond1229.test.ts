/** 구독 넛지 2차(12/29) : 일주일째 물음 · 해지 앞 한 장 · 단계 응원 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mainIndex } from '../alertLayout';
import { lastKnownWeight } from '../body';
import { HELPS, leaveHelps, WEEK_HELPS } from '../../data/helps';
import { TALKS, type Facts } from '../../data/coachTalk';
import { NO_TALK, oldPct, pctToldOf } from '../coachDaily';
import { goHelp } from '../goHelp';
import { weekNote } from '../onceNote';
import { monthsToday, pctSay, RUN_WEEKS, weekRun } from '../stageCheer';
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
  const f = (pct: number, pctTold: Facts['pctTold'] = null, pctDays = 30) => ({ pct, pctTold, pctDays, joined: 30, hour: 12 }) as Facts;
  const hit = (...a: Parameters<typeof f>) => TALKS.filter((x) => /^pct/.test(x.id) && x.when(f(...a))).map((x) => x.id).join();
  // 10%마다 하나씩, 아홉 번 다 다른 말
  assert.deepEqual([10, 25, 34, 40, 59, 60, 75, 89, 90, 99].map((n) => hit(n)), ['pct10', 'pct20', 'pct30', 'pct40', 'pct50', 'pct60', 'pct70', 'pct80', 'pct90', 'pct90']);
  const lines = TALKS.filter((x) => /^pct/.test(x.id)).flatMap((x) => [...x.lines]);
  assert.equal(new Set(lines).size, lines.length);
  assert.deepEqual(TALKS.filter((x) => x.big).map((x) => x.id), ['pct50why', 'pct50', 'pct90']);
  // 그 사이에는 두 주가 지났고 2% 넘게 올랐을 때만
  assert.deepEqual([hit(34, { n: 31, days: 14 }), hit(34, { n: 31, days: 13 }), hit(32, { n: 31, days: 40 }), hit(31, { n: 31, days: 40 })], ['pctUp', '', '', '']);
  // 내려갔으면 아무 말도 없고, 다시 올라와도 같은 고비를 또 축하하지 않는다
  assert.deepEqual([hit(38, { n: 41, days: 30 }), hit(42, { n: 41, days: 30 }), hit(50, { n: 41, days: 1 })], ['', '', 'pct50']);
  // 첫 10% 전에는 시작한 날부터 센다. 시작한 지 두 주가 안 됐으면 말하지 않는다. 다 왔으면 여기서 말하지 않는다
  assert.deepEqual([hit(4), hit(1), hit(4, null, 10), hit(100)], ['pctFirst', '', '', '']);
  for (const x of TALKS.filter((y) => /^pct/.test(y.id) || ['doneRun', 'months'].includes(y.id))) assert.ok(x.cheer, x.id);
  const up = TALKS.find((x) => x.id === 'pctUp')!.vars!(f(34, { n: 31, days: 14 }));
  assert.deepEqual([up.u, up.n, up.m], [3, 34, 40]);
  // 무료 기간의 회원에게 같은 것을 두 번 묻지 않는다
  const week = TALKS.find((x) => x.id === 'newWeek')!;
  assert.deepEqual([week.when({ joined: 7, hour: 12 } as Facts), week.when({ joined: 7, hour: 12, trial: true } as Facts)], [true, false]);
});
test('안 맞는 까닭 : 있는 화면으로만 잇고, 붙잡는 말 · 깎아 준다는 말 · 지키지 못할 말이 없다', () => {
  assert.equal(WEEK_HELPS.length, 3);
  for (const k of [...WEEK_HELPS, ...leaveHelps(true, true)]) {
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
    ...TALKS.filter((x) => /^pct/.test(x.id) || ['doneRun', 'months'].includes(x.id)).flatMap((x) => [...x.lines]), '지난주보다 {n}% 올랐어요',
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

test('다른 눈 검수(12/30)에서 고친 것', () => {
  // 갈 곳이 없는 답은 내놓지 않는다 : 35%인 사람에게 '목표를 이뤘어요', 프로젝트가 없는 사람에게 '나란히 보기'
  assert.deepEqual(leaveHelps(true, false), ['time', 'effect', 'price', 'pain']);
  assert.deepEqual(leaveHelps(false, false), ['time', 'price', 'pain']);
  assert.ok(leaveHelps(true, true).includes('done'));
  // 시작 · 지금 · 예상이 나란히 있는 화면으로
  assert.equal(HELPS.effect.go?.to, '/project/checkin');
  assert.match(readFileSync('app/project/checkin.tsx', 'utf8'), /badge: '시작'/);
  // 지난주보다 내려갔거나 너무 빨리 빠지는 중이면 진행률 칭찬 없음
  const f = (pctHush: boolean) => ({ pct: 52, pctTold: null, pctDays: 30, pctHush, joined: 30, hour: 12 }) as Facts;
  const hit = (x: Facts) => TALKS.filter((k) => /^pct/.test(k.id) && k.when(x)).length;
  assert.deepEqual([hit(f(false)), hit(f(true))], [1, 0]);
  assert.match(readFileSync('src/services/coachTalkNow.ts', 'utf8'), /pctHush: !!run && \(weekMove\(run, s\.checkins, s\.weights, at\) < 0 \|\| \(moveOf\(weights, date\) \?\? 0\) < -FAST\)/);
  // 취소를 되묻는 창의 두 버튼은 같은 모양
  assert.equal(mainIndex([{ text: '계속 쓰기', style: 'cancel', even: true }, { text: '취소하러 가기' }]), -1);
  // 답하지 않으면 끝나는 나라에서 '안 쓰실 거면 취소하세요'라고 하지 않는다
  assert.match(readFileSync('src/components/OnceNote.tsx', 'utf8'), /source === 'android' \? '답하신 뒤에 마음이 바뀌시면 \{by\}까지 취소하시면 돼요\.'/);
});

test('옛 판에서 25%를 축하받은 회원에게 업데이트 직후 20%를 다시 축하하지 않는다', () => {
  const old = { ...NO_TALK, last: { pct25: '2027-01-02' } };
  const now = (raw: typeof NO_TALK, pct: number, from = '2026-12-01') => { const l = oldPct(raw, 'p', pct, from, '2027-01-10'); return pctSay(pct, pctToldOf(l, 'p', '2027-01-10'), 40); };
  assert.equal(now(old, 27), null);
  assert.equal(now(old, 46), null);
  // 업데이트한 날 잠깐 내려가 있어도 이미 축하한 50%를 다시 축하하지 않는다
  assert.equal(pctSay(50, pctToldOf(oldPct({ ...NO_TALK, last: { pct50: '2027-01-02' } }, 'p', 47, '2026-12-01', '2027-01-10'), 'p', '2027-01-13'), 45), null);
  // 그 뒤로는 새 10%대에서
  const base = oldPct(old, 'p', 27, '2026-12-01', '2027-01-10');
  assert.deepEqual(pctSay(31, pctToldOf(base, 'p', '2027-01-15'), 45), { at: 30 });
  assert.equal(oldPct(base, 'p', 60, '2026-12-01', '2027-01-20'), base);
  // 축하받은 적이 없거나 지난 프로젝트의 것이면 가장 높은 것 하나
  assert.deepEqual(now(NO_TALK, 46), { at: 40 });
  assert.deepEqual(now(old, 12, '2027-01-05'), { at: 10 });
  const src = readFileSync('src/services/coachTalkNow.ts', 'utf8');
  assert.match(src, /export function talkNow\([^)]*\)[^{]*\{\s*startPct\(at\);/);
});

test('지난주의 추세는 지난주에서 본 2주로 센다 : 오늘 기준이면 오른 주와 내린 주가 뒤바뀐다', () => {
  const now = Date.parse('2027-01-28T19:00:00+09:00');
  const w = (list: [number, number][]) => list.map(([ago, kg]) => { const at = new Date(now - ago * DAY); return { id: String(ago), userId: 'u', kg, date: at.toISOString().slice(0, 10), createdAt: at.toISOString() }; }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as never[];
  const before = (l: never[], t: number) => l.filter((x: { createdAt: string }) => Date.parse(x.createdAt) < t);
  const move = (l: never[]) => Math.sign(lastKnownWeight(l, now)! - lastKnownWeight(before(l, now - 7 * DAY), now - 7 * DAY)!);
  assert.equal(move(w([[16, 79], [15, 79], [8, 78], [2, 78.5], [1, 78.6]])), -1);
  assert.equal(move(w([[16, 78], [15, 78], [8, 79], [2, 78.5], [1, 78.5]])), 1);
  assert.match(readFileSync('src/components/body/progress.ts', 'utf8'), /lastKnownWeight\(after as WeightRecord\[\], now\)/);
});
test('구독이 끝나 멈췄거나 기간이 끝난 프로젝트에는 진행률 응원이 없다', () => {
  const src = readFileSync('src/services/coachTalkNow.ts', 'utf8');
  assert.match(src, /const prog = run && pro \? projectNow/);
  assert.match(src, /const going = prog && !prog\.ended \? prog : null;/);
  assert.match(src, /pct: going\?\.pct \?\? null,/);
});
