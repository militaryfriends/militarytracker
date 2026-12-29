/** 까닭 꼬리표(12/30 케어 ①) — 까닭이 사실과 맞나 · 되돌리면 처음과 같나 · 모르는 변화에는 안 붙나 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as TALK from '../../data/careTalk';
import { rowLine, todayLine } from '../careLine';
import { NO_LOG, careKey, normLog, swapNow, whyNow, whyOf } from '../careLog';
import { baseItems, fitToday, todayOf, withCare, type Care, type FitCtx } from '../todayFit';

const D = '2026-12-30';
const ctx: FitCtx = { level: 2, place: 'gym', kit: new Set(['bb', 'db', 'cb', 'mc', 'bw', 'sm', 'plate', 'kb', 'band']) };
const LEGS = ['backsquat', 'legpress', 'legext', 'legcurl'];
const fitOf = (care: Care, ids = LEGS) => { const x = todayOf(care, D); return { x, r: fitToday(baseItems(ids, 2), ctx, { pain: x.pain, light: x.light, leftSec: x.mins != null ? x.mins * 60 : null }) }; };

test('아픈 곳 — 바뀐 종목 줄에 어디가 아프다고 했는지, 무엇 대신인지 적는다', () => {
  const was: Care = { pain: [] };
  const next = withCare(was, { pain: ['knee'] }, D);
  const w = whyOf(null, was, next, D)!;
  assert.deepEqual(w.pain, ['knee']);
  const { r } = fitOf(next);
  const sw = r.items.find((x) => x.from);
  if (sw) assert.match(rowLine(w, sw.from!)!, /^무릎이 아프다고 하셔서 .+ 대신 넣었어요$/);
  assert.equal(todayLine(w, r, null), sw ? '말씀하신 대로 오늘 운동을 바꿨어요' : '무릎이 아프다고 하셔서 오늘 운동을 바꿨어요');
  // 이번에 말한 곳이 아니면 까닭을 붙이지 않는다
  assert.equal(rowLine({ ...w, pain: ['wrist'] }, 'backsquat'), null);
  assert.equal(rowLine(null, 'backsquat'), null);
});

test('가볍게 — 고른 답이 까닭이 되고, 정말 줄었을 때만 말한다', () => {
  const was: Care = { pain: [] };
  const next = withCare(was, { light: true }, D);
  const w = whyOf(null, was, next, D, { cut: 'badSleep' })!;
  const { r } = fitOf(next);
  assert.ok(r.items.reduce((a, x) => a + x.sets, 0) < baseItems(LEGS, 2).reduce((a, x) => a + x.sets, 0));
  assert.equal(todayLine(w, r, null), '잠을 설쳤다고 하셔서 오늘만 가볍게 줄였어요');
  assert.equal(todayLine(w, { ...r, sec: r.beforeSec }, null), null);
  assert.equal(todayLine(whyOf(null, was, next, D, { cut: 'back', days: 9 })!, r, null), '9일 쉬고 오셔서 오늘만 가볍게 줄였어요');
  assert.equal(whyOf(null, was, next, D)!.light, 'said');
});

test('시간 — 말한 분이 그대로 나온다', () => {
  const next = withCare({ pain: [] }, { mins: 20 }, D);
  const w = whyOf(null, { pain: [] }, next, D, { cut: 'busy' })!;
  const { x, r } = fitOf(next);
  assert.equal(todayLine(w, r, x.mins), '바쁘다고 하셔서 오늘은 20분에 맞췄어요');
});

test('되돌리면 처음과 같다 — 이어서 두 번 바꿨어도, 전부터 있던 것은 그대로', () => {
  const first: Care = { pain: ['wrist'], always: 40, lightDays: ['2026-12-20'] };
  const one = withCare(first, { pain: ['wrist', 'knee'] }, D);
  const w1 = whyOf(null, first, one, D)!;
  const two = withCare(one, { light: true }, D);
  const w2 = whyOf(w1, one, two, D, { cut: 'tired' })!;
  assert.deepEqual(w2.pain, ['knee']);
  assert.equal(w2.light, 'tired');
  assert.equal(careKey(w2.was), careKey(first));
  // 저장했다 읽어도 같다
  const back = normLog(JSON.parse(JSON.stringify({ ...NO_LOG, why: w2 })));
  assert.deepEqual(back.why, w2);
  assert.ok(whyNow(back, JSON.parse(JSON.stringify(two)), D));
});

test('그날만, 그 뒤 손대면 사라진다. 끄기만 한 것에는 까닭이 없다', () => {
  const next = withCare({ pain: [] }, { pain: ['knee'] }, D);
  const why = whyOf(null, { pain: [] }, next, D);
  assert.equal(whyNow({ ...NO_LOG, why }, next, '2026-12-31'), null);
  assert.equal(whyNow({ ...NO_LOG, why }, withCare(next, { light: true }, D), D), null);
  assert.equal(whyOf(why, next, withCare(next, { pain: [] }, D), D), null);
  assert.equal(whyOf(null, { pain: ['knee'] }, { pain: [] }, D), null);
});

test('바뀐 루틴 — 그 날에 그 종목이 그대로 있을 때만', () => {
  const swap = { on: D, kind: 'skip' as const, pairs: [[1, 'squat', 'legpress']] as [number, string, string][], ids: 'legpress', was: { id: 'x', name: '하체', focus: '', desc: '', ids: ['squat'] } };
  const log = normLog({ swap: JSON.parse(JSON.stringify(swap)) });
  assert.deepEqual(swapNow(log, D, 1, ['legpress'])?.from, { legpress: 'squat' });
  assert.equal(swapNow(log, D, 0, ['legpress']), null);
  assert.equal(swapNow(log, D, 1, ['squat']), null);
  assert.equal(swapNow(log, '2026-12-31', 1, ['legpress']), null);
});

test('깨진 저장본이면 그 칸만 버린다', () => {
  for (const x of [null, 3, [], { why: 1, swap: { on: D, kind: 'skip', pairs: 'x' }, food: { on: D } }]) assert.deepEqual(normLog(x), NO_LOG);
});

test('글 — 지어낸 감정 · 줄표 없음, 네 언어에 다 있다', () => {
  // 글만 — 열쇠(id · tabs · a)는 한글이 아니다
  const deep = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(deep) : []);
  const say = [...new Set(deep(Object.values(TALK)))].filter((x) => /[가-힣]/.test(x));
  assert.ok(say.length >= 12);
  for (const lang of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(`src/i18n/${lang}/ui.json`, 'utf8')) as Record<string, string>;
    for (const x of say) assert.ok(d[x], `${lang} ${x}`);
  }
  for (const x of say) assert.doesNotMatch(x, /걱정|보고 싶|기뻐|속상|—|–/, x);
});
