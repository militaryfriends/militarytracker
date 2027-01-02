import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullDay, readDiet, type SigMeal } from '../../../functions/src/coach/diet';
import { computeSignals, pickFocus, statusFor, EAT_Q, type SignalInput } from '../../../functions/src/coach/signals';
import { finishCoach } from '../../../functions/src/coach/answer';
import { DIET_FROM, dietGate } from '../../../functions/src/coach/dietGate';
import { allowedNumbers, checkText } from '../../../functions/src/coach/validate';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T18:00:00+09:00');
const day = (ago: number) => new Date(NOW + 9 * 3_600_000 - ago * DAY).toISOString().slice(0, 10);
const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
const target = { kcal: 2200, protein: 150 };
const meal = (ago: number, t: string, kcal: number, p: number, na?: number): SigMeal => ({ date: day(ago), t, kcal, p, ...(na != null ? { na, naKcal: kcal } : {}) });
const full = (ago: number, kcal: number, p: number, na?: number) => ['아침', '점심', '저녁'].map((t) => meal(ago, t, kcal / 3, p / 3, na != null ? na / 3 : undefined));
const read = (meals: SigMeal[], phase: 'cut' | 'gain' | 'keep' = 'cut') => readDiet({ meals, target }, phase, dayNum(day(0)), dayNum);

test('덜 적은 날은 적게 먹은 날이 아니다 — 점심만 적은 날로 판정하지 않는다', () => {
  assert.equal(fullDay(new Set(['점심']), 700, 2200), false);
  assert.equal(fullDay(new Set(['점심', '저녁']), 1300, 2200), false); // 두 끼 · 목표의 59%
  assert.equal(fullDay(new Set(['점심', '저녁']), 1600, 2200), true);
  assert.equal(fullDay(new Set(['점심', '간식']), 2100, 2200), false); // 간식은 끼니로 세지 않는다
  assert.equal(fullDay(new Set(['아침', '점심', '저녁']), 900, 2200), true);
  const r = read([1, 2, 3, 4, 5].map((d) => meal(d, '점심', 700, 30)))!;
  assert.equal(r.avg, null);
  assert.match(r.week!, /0일뿐 .* 판정하기엔 기록이 모자람/);
  assert.equal(read([]), null);
});

test('오늘 줄 — 남은 양은 목표 − 합계 그대로, 넘기면 넘겼다고', () => {
  assert.equal(read([meal(0, '점심', 1240, 52)])!.today, '오늘 먹은 것 기록(지금까지): 1,240kcal · 단백질 52g — 하루 목표에서 960kcal 남음 · 단백질 98g 남음');
  assert.match(read([meal(0, '점심', 2500, 160)])!.today!, /300kcal 넘김 · 단백질 목표는 채움/);
  assert.equal(read([meal(1, '점심', 700, 30)])!.today, null);
});

test('지난 7일 — 거의 다 적은 날만 평균, 오늘 · 8일 전 · 깨진 값은 뺀다', () => {
  const r = read([...full(1, 2600, 90), ...full(2, 2600, 90), ...full(3, 2600, 90), meal(4, '점심', 500, 10), ...full(0, 9000, 1), ...full(8, 9000, 1), meal(2, '간식', -5, 3), meal(2, '간식', NaN, 3)])!;
  assert.equal(r.avg!.days, 3);
  assert.equal(r.avg!.kcalPct, 118);
  assert.equal(r.avg!.pPct, 60);
  assert.deepEqual(r.verdict, { kcal: 'high', p: 'low' });
  assert.match(r.week!, /거의 다 적은 3일 평균\): 하루 2,600kcal, 목표의 118% — 목표보다 많음 · 단백질 90g, 목표의 60% — 모자람/);
});

test('단계마다 범위가 다르다 — 85%는 감량이면 범위 안, 증량이면 적음', () => {
  const m = [1, 2, 3].flatMap((d) => full(d, 1870, 150));
  assert.equal(read(m, 'cut')!.verdict!.kcal, 'ok');
  assert.equal(read(m, 'gain')!.verdict!.kcal, 'low');
});

test('나트륨 — 값이 있는 음식이 하루의 70%를 넘을 때만', () => {
  assert.match(read([1, 2, 3].flatMap((d) => full(d, 2200, 150, 3450)))!.sodium!, /하루 3,450mg, 하루 기준 2,300mg 의 150% — 기준보다 많음/);
  assert.equal(read([1, 2, 3].flatMap((d) => [...full(d, 1100, 75, 3450), meal(d, '간식', 1100, 75)]))!.sodium, null);
});

const base = (o: Partial<SignalInput> = {}): SignalInput => ({
  now: NOW, targetDays: 3, fallbackPhase: 'cut', logs: [], weights: [], project: null, lastCheckinAt: null, exNames: {}, ...o,
});
const dietOf = (meals: SigMeal[]) => ({ diet: { meals, target } });
const weights = (from: number, to: number) => [21, 17, 14, 10, 7, 3, 0].map((d) => ({ date: day(d), kg: from + ((to - from) * (21 - d)) / 21, createdAt: new Date(NOW - d * DAY).toISOString() }));

test('기록을 안 넘기면(끔) 식단 현황 · 신호가 하나도 없다', () => {
  const r = computeSignals(base());
  assert.equal(r.status.some((s) => ['diet_today', 'diet_week', 'sodium'].includes(s.g)), false);
  assert.equal(r.signals.some((s) => ['under_kcal', 'over_kcal', 'low_protein', 'diet_ok'].includes(s.key)), false);
});

test('정체인데 목표를 넘겨 먹었으면 — 짐작 대신 기록을 원인으로, 같은 말을 두 번 하지 않는다', () => {
  const high = [1, 2, 3, 4].flatMap((d) => full(d, 2600, 150));
  const r = computeSignals(base({ weights: weights(80, 80), ...dietOf(high) }));
  const pl = r.signals.find((s) => s.key === 'plateau')!;
  assert.match(pl.text, /지난 4일 먹은 것 기록이 하루 목표의 평균 118% — 목표보다 많음/);
  assert.match(pl.say, /118%/);
  assert.equal(r.signals.some((s) => s.key === 'over_kcal'), false);
  // 기록이 없으면 예전 문장 그대로
  const old = computeSignals(base({ weights: weights(80, 80) })).signals.find((s) => s.key === 'plateau')!;
  assert.match(old.action, /음료 · 소스 · 간식/);
  assert.doesNotMatch(old.text, /먹은 것/);
});

test('무엇을 언제 말하나 — 평균은 물을 때만, 오늘 이야기에는 들이밀지 않는다', () => {
  const m = [...[1, 2, 3, 4].flatMap((d) => full(d, 2100, 90)), meal(0, '점심', 800, 30)];
  const r = computeSignals(base(dietOf(m)));
  assert.deepEqual(r.signals.map((s) => s.key), ['low_protein']);
  const st = (q: string, intent = 'diet') => statusFor(intent, r, pickFocus(intent, r, {}, NOW, q).focus, q).join('\n');
  assert.match(st('오늘 저녁 뭐 먹지?'), /오늘 먹은 것 기록/);
  assert.doesNotMatch(st('오늘 저녁 뭐 먹지?'), /지난 7일/);
  assert.match(st('이번 주 식단 어땠어?'), /지난 7일 먹은 것 기록/);
  assert.match(st('요즘 잘하고 있어?', 'progress'), /지난 7일 먹은 것 기록/);
  // 운동 질문에도 일주일 평균은 준다(1/3 — 먹는 것이 모자라면 무게가 안 느는 까닭이 된다). 오늘 먹은 것은 들이밀지 않는다
  assert.match(st('벤치 몇 kg 들어요?', 'workout'), /지난 7일 먹은 것 기록/);
  assert.doesNotMatch(st('벤치 몇 kg 들어요?', 'workout'), /오늘 먹은 것/);
  // 직접 물으면 답의 중심, 다른 식단 질문이면 서버가 끝 문장으로
  assert.equal(pickFocus('diet', r, {}, NOW, '요즘 단백질 잘 챙기고 있어?').focus?.mode, 'main');
  assert.equal(pickFocus('diet', r, {}, NOW, '두유 마셔도 돼요?').focus?.mode, 'mention');
  assert.notEqual(pickFocus('diet', r, {}, NOW, '오늘 많이 먹었는데 어떡하지?').focus?.mode, 'main');
  // 3일 안에 이미 말했으면 다시 꺼내지 않는다
  assert.equal(pickFocus('diet', r, { low_protein: new Date(NOW - DAY).toISOString() }, NOW, '두유 마셔도 돼요?').focus, null);
  assert.equal(EAT_Q.test('단백질 얼마나 먹어야 해?'), false); // 목표를 묻는 말
  assert.equal(EAT_Q.test('라면 먹어도 돼?'), false);
});

test('성과 — 칼로리 · 단백질을 맞춘 것은 진행 질문에서만 꺼낸다(운동 답에 붙이지 않는다)', () => {
  const r = computeSignals(base(dietOf([1, 2, 3, 4, 5].flatMap((d) => full(d, 2150, 148)))));
  assert.equal(pickFocus('progress', r, {}, NOW, '요즘 잘하고 있어?').win?.key, 'diet_ok');
  assert.equal(pickFocus('workout', r, {}, NOW, '오늘 운동 뭐 하지?').win, null);
});

test('안전 — 너무 빨리 빠지는데 적게 먹고 있으면 빠른 감량이 먼저다', () => {
  const r = computeSignals(base({ weights: weights(84, 78), ...dietOf([1, 2, 3].flatMap((d) => full(d, 1300, 80))) }));
  assert.equal(r.signals[0].key, 'fast_loss');
  assert.equal(pickFocus('progress', r, {}, NOW, '요즘 어때요').focus?.key, 'fast_loss');
  assert.ok(r.signals.some((s) => s.key === 'under_kcal'));
});

test('서버가 붙이는 문장 — 숫자 검증을 통과하고, 모델이 이미 말했으면 붙이지 않는다', () => {
  const r = computeSignals(base(dietOf([1, 2, 3, 4].flatMap((d) => full(d, 2100, 90)))));
  const focus = pickFocus('diet', r, {}, NOW, '두유 마셔도 돼요?').focus!;
  const allow = allowedNumbers(r.status.map((s) => s.t).join('\n'), r.signals.map((s) => `${s.text} ${s.say}`).join('\n'));
  for (const s of r.signals) for (const t of [s.say, s.sayEn!, s.sayJa!, s.sayZh!]) {
    assert.ok(t, `${s.key} 네 언어`);
    assert.equal(checkText(t, allow).ok, true, t);
  }
  const out = (reply: string) => finishCoach({ reply, meal: null, warning: null, cheer: null, next: null } as never, { intent: 'diet', focus, win: null } as never).reply;
  assert.match(out('마셔도 됩니다.'), /마셔도 됩니다\. 참고로 지난 4일 기록에서 단백질이 하루 목표의 평균 60%였습니다\./);
  assert.equal(out('기록으로는 단백질이 목표의 60%로 모자랍니다.'), '기록으로는 단백질이 목표의 60%로 모자랍니다.');
});

test('합계를 AI 로 보내는 때 — 2027년 1월 1일 0시(한국)부터, 스위치로 끌 수 있고 앞당길 수는 없다', () => {
  const on = Date.parse('2026-12-31T15:00:00Z');
  assert.equal(DIET_FROM, on);
  for (const v of [undefined, true]) { assert.equal(dietGate(v, on - 1), false); assert.equal(dietGate(v, on), true); }
  for (const v of [false, null, 'true', 1, 0, {}]) for (const n of [on - 1, on, on + 365 * DAY]) assert.equal(dietGate(v, n), false);
});
